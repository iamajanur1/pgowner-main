<?php
namespace App\Services;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
final class SoftwareSupport {
    public static function enabled(): bool {
        if (config('software_support.mode')!=='client' || config('pg.public_demo') || config('pg.demo_enabled')) return false;
        $url=parse_url((string)config('software_support.api_url'));
        return preg_match('/^PG-[A-Z0-9-]{1,21}$/D',(string)config('software_support.client_code')) && preg_match('/^[a-f0-9]{64}$/D',(string)config('software_support.token')) && $url && !isset($url['user']) && !isset($url['pass']) && !isset($url['query']) && !isset($url['fragment']) && ($url['path']??'')==='/api/central/installations' && !empty($url['host']) && (($url['scheme']??'')==='https'||(app()->environment('local','testing')&&($url['scheme']??'')==='http'&&in_array($url['host'],['localhost','127.0.0.1'],true)));
    }
    public static function state(): object {
        $s=DB::table('software_support_state')->where('id',1)->first();
        if(!$s){
            DB::table('software_support_state')->insertOrIgnore(['id'=>1,'client_code'=>config('software_support.client_code')]);
            $s=DB::table('software_support_state')->where('id',1)->first();
        }
        abort_unless($s && $s->client_code===config('software_support.client_code'),409,'Installation code changed. Contact support before reconnecting.');return $s;
    }
    public static function backup(): array {
        if (!config('pg.backup_enabled')) return ['backup_status'=>'disabled','backup_at'=>null];
        $last=null; foreach (glob(storage_path('backups').'/*',GLOB_ONLYDIR)?:[] as $dir) {
            if (preg_match('/^\d{4}-\d{2}-\d{2}_\d{6}-[a-f0-9]{6}$/D',basename($dir)) && is_file($dir.'/database.sql') && is_file($dir.'/files.tar.gz') && is_file($dir.'/SHA256SUMS')) { $time=filemtime($dir.'/SHA256SUMS'); if ($time!==false) $last=max($last??0,$time); }
        }
        return ['backup_status'=>$last===null?'not_reported':($last<now()->subHours(36)->timestamp?'stale':'available'),'backup_at'=>$last===null?null:now()->setTimestamp($last)->toDateTimeString()];
    }
    public static function enqueue(?string $ticket,array $data): string {
        return DB::transaction(function()use($ticket,$data){ self::state(); DB::table('software_support_state')->where('id',1)->lockForUpdate()->first();
            $existing=DB::table('software_support_messages')->where('uuid',$data['request_uuid'])->lockForUpdate()->first();
            if($existing){abort_if($existing->sender!=='owner'||($ticket!==null&&$existing->ticket_uuid!==$ticket),409,'Request ID already in use.');return $existing->ticket_uuid;}
            $create=$ticket===null;$ticket=$ticket??(string)Str::uuid();
            if($create)DB::table('software_support_tickets')->insert(['uuid'=>$ticket,'subject'=>$data['subject'],'category'=>$data['category'],'priority'=>$data['priority'],'status'=>'open','created_at'=>now(),'updated_at'=>now()]);
            else {abort_unless(DB::table('software_support_tickets')->where('uuid',$ticket)->exists(),404);DB::table('software_support_tickets')->where('uuid',$ticket)->update(['updated_at'=>now()]);}
            DB::table('software_support_messages')->insert(['uuid'=>$data['request_uuid'],'ticket_uuid'=>$ticket,'kind'=>$create?'create':'reply','sender'=>'owner','body'=>$data['body'],'created_at'=>now()]+SupportPayload::image($data['image']??null));return $ticket;
        });
    }
    public function sync(int $limit=5): array {
        if (!self::enabled())return ['ok'=>false,'message'=>'Support is not configured for this installation.'];
        self::state();
        // One runner per installation; no support network calls on core business requests.
        $lock=Cache::lock('pg-software-support-sync',120);
        if(!$lock->get())return ['ok'=>false,'message'=>'Synchronization is already running.'];
        try {
            $changed=false; $more=false; $lastSync=null;
            for($i=0;$i<$limit;$i++) {
                $s=self::state();$m=DB::table('software_support_messages')->whereNull('delivered_at')->where('sender','owner')->orderBy('id')->first();$event=null;
                if($m){$t=DB::table('software_support_tickets')->where('uuid',$m->ticket_uuid)->first();$event=['uuid'=>$m->uuid,'ticket_uuid'=>$m->ticket_uuid,'kind'=>$m->kind,'body'=>$m->body,'image'=>$m->image];if($m->kind==='create')$event+=['subject'=>$t->subject,'category'=>$t->category,'priority'=>$t->priority];}
                $response=Http::acceptJson()->asJson()->withToken((string)config('software_support.token'))->withHeaders(['X-PG-Client'=>config('software_support.client_code')])->connectTimeout(3)->timeout(8)->withOptions(['allow_redirects'=>false])->post(rtrim(config('software_support.api_url'),'/').'/sync',['cursor'=>$s->cursor,'announcement_cursor'=>$s->announcement_cursor,'version'=>(string)config('software_support.version'),'event'=>$event]+self::backup());
                if(!$response->successful()) throw new \RuntimeException('Central API returned HTTP '.$response->status().'.');
                $d=$response->json();if(!is_array($d)||($d['client_code']??null)!==$s->client_code||($d['ack']??null)!==($m->uuid??null)||!is_array($d['events']??null)||!is_array($d['announcements']??null))throw new \RuntimeException('Invalid synchronization response.');
                $lastSync=now()->toDateTimeString();
                DB::transaction(function()use($d,$s,$m,$lastSync){DB::table('software_support_state')->where('id',1)->lockForUpdate()->first();$cursor=(int)$s->cursor;$ann=(int)$s->announcement_cursor;
                    foreach($d['events'] as $e){if((int)$e['id']<=$cursor)throw new \RuntimeException('Invalid event order.');$t=$e['ticket'];$uuid=$t['uuid'];$local=DB::table('software_support_tickets')->where('uuid',$uuid)->first();
                        $fields=['subject'=>$t['subject'],'category'=>$t['category'],'priority'=>$t['priority'],'status'=>$t['status'],'updated_at'=>$t['updated_at']];
                        if(!$local)DB::table('software_support_tickets')->insert(['uuid'=>$uuid,'created_at'=>$t['created_at']]+$fields);else DB::table('software_support_tickets')->where('uuid',$uuid)->update($fields);
                        if($e['message']){$msg=$e['message'];DB::table('software_support_messages')->insertOrIgnore(['uuid'=>$msg['uuid'],'ticket_uuid'=>$uuid,'kind'=>'reply','sender'=>$msg['sender'],'body'=>$msg['body'],'image'=>$msg['image'],'image_mime'=>$msg['image_mime'],'created_at'=>$msg['created_at'],'delivered_at'=>now()]);DB::table('software_support_messages')->where('uuid',$msg['uuid'])->update(['delivered_at'=>now()]);}
                        if($e['kind']==='status'||($e['message']['sender']??null)==='admin')DB::table('software_support_tickets')->where('uuid',$uuid)->update(['last_admin_event'=>$e['id']]);$cursor=(int)$e['id'];
                    }
                    foreach($d['announcements'] as $a){if((int)$a['id']<=$ann)throw new \RuntimeException('Invalid announcement order.');DB::table('software_support_announcements')->insertOrIgnore(['id'=>$a['id'],'title'=>$a['title'],'body'=>$a['body'],'created_at'=>$a['created_at']]);$ann=(int)$a['id'];}
                    if($m)DB::table('software_support_messages')->where('uuid',$m->uuid)->update(['delivered_at'=>now()]);
                    DB::table('software_support_state')->where('id',1)->update(['cursor'=>$cursor,'announcement_cursor'=>$ann,'last_sync_at'=>$lastSync,'last_error'=>null]);
                });
                // Only ask the browser to reload conversations when data actually changed.
                $changed=$changed || $m!==null || count($d['events'])>0 || count($d['announcements'])>0;
                $pending=DB::table('software_support_messages')->whereNull('delivered_at')->where('sender','owner')->count();
                $more=count($d['events'])>=5 || count($d['announcements'])>=20 || $pending>0;
                if(!$more)break;
            }
            $state=self::state();
            return ['ok'=>true,'message'=>'Support synchronized.','changed'=>$changed,'more'=>$more,'last_sync_at'=>$lastSync,'cursor'=>(int)$state->cursor,'announcement_cursor'=>(int)$state->announcement_cursor,'pending'=>$pending??0];
        } catch(\Throwable $e) {
            // Never record network payloads, credentials or personal details in error logs.
            $message= $e instanceof \RuntimeException && preg_match('/^Central API returned HTTP [0-9]{3}\.$/D',$e->getMessage()) ? $e->getMessage() : 'Central support unavailable or synchronization failed. Queued messages retained.';
            DB::table('software_support_state')->where('id',1)->update(['last_error'=>$message]);return ['ok'=>false,'message'=>$message];
        } finally {$lock->release();}
    }
}
