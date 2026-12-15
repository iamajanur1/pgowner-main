<?php
namespace App\Http\Controllers;
use App\Services\InstallationSupport as Support;
use App\Services\SupportPayload;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
final class SupportAdminController {
    private function audit(Request $r,string $action,int $id): void { DB::table('central_audit')->insert(['admin_id'=>$r->user()->id,'action'=>$action,'entity_id'=>$id,'created_at'=>now()]); }
    public function summary(): array {
        $counts=DB::table('central_support_tickets')->selectRaw("SUM(CASE WHEN last_client_event > admin_read_event THEN 1 ELSE 0 END) AS unread_count, SUM(CASE WHEN status NOT IN ('resolved','closed') THEN 1 ELSE 0 END) AS open_count, SUM(CASE WHEN priority = 'urgent' AND status NOT IN ('resolved','closed') THEN 1 ELSE 0 END) AS urgent_count")->first();
        return ['unread'=>(int)$counts->unread_count,'open'=>(int)$counts->open_count,'urgent'=>(int)$counts->urgent_count,'online'=>DB::table('central_installations as i')->join('central_clients as c','c.id','=','i.client_id')->where('c.status','active')->whereNotNull('i.token_hash')->where('i.last_seen_at','>=',now()->subMinutes(35))->count()];
    }
    public function installations(Request $r) {
        $d=$r->validate(['q'=>'nullable|string|max:100','page'=>'sometimes|integer|min:1|max:10000']);
        $q=DB::table('central_clients as c')->leftJoin('central_installations as i','i.client_id','=','c.id');
        if (!empty($d['q'])) $q->where(fn($x)=>$x->where('c.name','like','%'.$d['q'].'%')->orWhere('c.code','like','%'.$d['q'].'%'));
        $p=$q->orderByDesc('c.id')->paginate(20,['c.id','c.code','c.name','c.slug','c.status','i.last_seen_at','i.reported_version','i.backup_status','i.backup_at',DB::raw('CASE WHEN i.token_hash IS NULL THEN 0 ELSE 1 END as paired')]);
        $p->through(function($x){$x->health=$x->status==='archived'?'archived':(!$x->paired?'not_paired':(!$x->last_seen_at?'awaiting_connection':(\Illuminate\Support\Carbon::parse($x->last_seen_at)->gte(now()->subMinutes(35))?'reporting':'unreachable'))); $x->update_available=$x->reported_version && version_compare($x->reported_version,(string)config('central.support_version'),'<');return $x;});
        return $p;
    }
    public function token(Request $r,int $id): array {
        $url=(string)config('central.installation_api_url');
        $parts=parse_url($url); $local=app()->environment('local','testing');
        abort_unless($parts && !isset($parts['user']) && !isset($parts['pass']) && !isset($parts['query']) && !isset($parts['fragment']) && ($parts['path']??'')==='/api/central/installations' && strtolower($parts['host']??'')===strtolower((string)config('central.admin_host')) && (($parts['scheme']??'')==='https'||($local&&($parts['scheme']??'')==='http'&&in_array($parts['host']??'',['localhost','127.0.0.1'],true))),422,'Configure the central installation API URL first.');
        return DB::transaction(function() use($r,$id,$url){$c=Support::client($id);abort_if(!in_array($c->status,['planned','active'],true),409,'Only planned or active businesses can pair.');$token=bin2hex(random_bytes(32));
            DB::table('central_installations')->updateOrInsert(['client_id'=>$id],['token_hash'=>hash('sha256',$token),'last_seen_at'=>null,'reported_version'=>null,'backup_status'=>null,'backup_at'=>null,'created_at'=>now(),'updated_at'=>now()]);
            $this->audit($r,'installation.token_rotated',$id);
            return ['code'=>$c->code,'token'=>$token,'api_url'=>$url,'configuration'=>"PG_DEPLOYMENT_MODE=client\nPG_CLIENT_ID={$c->code}\nPG_CENTRAL_API_URL={$url}\nPG_INSTALLATION_TOKEN={$token}\nPG_SOFTWARE_VERSION=".config('central.support_version')];
        });
    }
    public function revoke(Request $r,int $id): array {return DB::transaction(function()use($r,$id){Support::client($id);DB::table('central_installations')->where('client_id',$id)->update(['token_hash'=>null,'updated_at'=>now()]);$this->audit($r,'installation.revoked',$id);return ['ok'=>true];});}
    public function tickets(Request $r) {
        $d=$r->validate(['q'=>'nullable|string|max:100','status'=>['nullable',Rule::in(SupportPayload::STATES)],'page'=>'sometimes|integer|min:1|max:10000']);
        $q=DB::table('central_support_tickets as t')->join('central_clients as c','c.id','=','t.client_id');
        if (!empty($d['q'])) $q->where(fn($x)=>$x->where('t.subject','like','%'.$d['q'].'%')->orWhere('c.name','like','%'.$d['q'].'%')->orWhere('c.code','like','%'.$d['q'].'%'));
        if (!empty($d['status'])) $q->where('t.status',$d['status']);
        return $q->orderByRaw('CASE WHEN t.last_client_event > t.admin_read_event THEN 0 ELSE 1 END')->orderByDesc('t.updated_at')->orderByDesc('t.id')->paginate(20,['t.*','c.name as client_name','c.code as client_code']);
    }
    public function detail(Request $r,int $id): array {
        $t=DB::table('central_support_tickets as t')->join('central_clients as c','c.id','=','t.client_id')->where('t.id',$id)->first(['t.*','c.name as client_name','c.code as client_code']);abort_unless($t,404);
        $d=$r->validate(['before'=>'nullable|integer|min:1','revision'=>'nullable|string|size:64']);
        $before=$d['before']??null;
        $q=DB::table('central_support_events')->where('ticket_id',$id);if($before)$q->where('id','<',$before);
        // The indexed event head and ticket metadata detect changes without reading image payloads.
        $head=(clone $q)->max('id');
        $revision=hash('sha256',json_encode([$id,$before,$head,$t->status,$t->priority,$t->subject,$t->last_client_event,$t->admin_read_event,$t->updated_at,$t->client_name,$t->client_code],JSON_THROW_ON_ERROR));
        if (isset($d['revision']) && hash_equals($revision,$d['revision'])) return ['unchanged'=>true,'revision'=>$revision];
        $events=$q->orderByDesc('id')->limit(11)->get();$more=$events->count()>10;$events=$events->take(10);
        return ['ticket'=>$t,'events'=>$events->reverse()->values()->map(fn($e)=>Support::event($e)),'before'=>$more?$events->last()->id:null,'revision'=>$revision];
    }
    public function read(Request $r,int $id): array {
        $seen=$r->validate(['through'=>'required|integer|min:0'])['through'];
        return DB::transaction(function()use($id,$seen){$t=DB::table('central_support_tickets')->where('id',$id)->lockForUpdate()->first();abort_unless($t,404);DB::table('central_support_tickets')->where('id',$id)->update(['admin_read_event'=>max($t->admin_read_event,min($seen,$t->last_client_event))]);return ['ok'=>true];});
    }
    public function update(Request $r,int $id): array {
        $d=$r->validate(['status'=>['required',Rule::in(SupportPayload::STATES)],'priority'=>['required',Rule::in(SupportPayload::PRIORITIES)],'body'=>'nullable|string|max:4000','image'=>'nullable|string|max:1398104','event_uuid'=>'required|uuid']);
        $t=DB::table('central_support_tickets')->where('id',$id)->first();abort_unless($t,404);
        return DB::transaction(function()use($r,$id,$t,$d){Support::client($t->client_id);$t=Support::ticket($t->client_id,$t->uuid);
            if(DB::table('central_support_events')->where('client_id',$t->client_id)->where('event_uuid',$d['event_uuid'])->exists()) return ['ok'=>true];
            abort_if(!empty($d['image'])&&empty($d['body']),422,'Add a message with the screenshot.');
            DB::table('central_support_tickets')->where('id',$id)->update(['status'=>$d['status'],'priority'=>$d['priority'],'updated_at'=>now()]);$t=Support::ticket($t->client_id,$t->uuid);
            $msg=empty($d['body'])?null:(['uuid'=>$d['event_uuid'],'sender'=>'admin','body'=>$d['body'],'created_at'=>now()->toDateTimeString()]+SupportPayload::image($d['image']??null));
            Support::emit($t,$msg?'message':'status',$d['event_uuid'],$msg);$this->audit($r,'support.updated',$id);return ['ok'=>true];
        });
    }
    public function announcements(Request $r) {$r->validate(['page'=>'sometimes|integer|min:1|max:10000']);return DB::table('central_support_announcements as a')->leftJoin('central_clients as c','c.id','=','a.client_id')->orderByDesc('a.id')->paginate(20,['a.*','c.name as client_name']);}
    public function publish(Request $r): array {
        $d=$r->validate(['client_id'=>'nullable|integer|exists:central_clients,id','title'=>'required|string|max:150','body'=>'required|string|max:4000']);
        return DB::transaction(function()use($r,$d){DB::table('central_admins')->orderBy('id')->lockForUpdate()->first();$id=DB::table('central_support_announcements')->insertGetId(['client_id'=>$d['client_id']??null,'title'=>$d['title'],'body'=>$d['body'],'created_at'=>now()]);$this->audit($r,'announcement.published',$id);return ['id'=>$id];});
    }
}
