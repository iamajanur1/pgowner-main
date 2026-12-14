<?php
namespace App\Http\Controllers;
use App\Services\InstallationSupport as Support;
use App\Services\SupportPayload;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
final class InstallationController {
    public function sync(Request $r): array {
        abort_unless($r->isSecure() || (app()->environment('local','testing') && in_array($r->getHost(),['localhost','127.0.0.1'],true)),403,'HTTPS required.');
        $code=$r->header('X-PG-Client'); $token=$r->bearerToken();
        abort_unless(is_string($code)&&strlen($code)<=24&&is_string($token)&&preg_match('/^[a-f0-9]{64}$/D',$token),401);
        $client=DB::table('central_clients')->where('code',$code)->first(); abort_unless($client,401);
        $hash=hash('sha256',$token);
        $valid=DB::table('central_installations')->where('client_id',$client->id)->value('token_hash');
        abort_unless(is_string($valid)&&hash_equals($valid,$hash)&&$client->status!=='archived',401);
        $d=$r->validate(['cursor'=>'required|integer|min:0','announcement_cursor'=>'required|integer|min:0','version'=>'required|string|max:40','backup_status'=>['required',Rule::in(['disabled','not_reported','available','stale'])],'backup_at'=>'nullable|date_format:Y-m-d H:i:s','event'=>'nullable|array','event.uuid'=>'required_with:event|uuid','event.ticket_uuid'=>'required_with:event|uuid','event.kind'=>['required_with:event',Rule::in(['create','reply'])],'event.subject'=>'required_if:event.kind,create|string|max:150','event.category'=>['required_if:event.kind,create',Rule::in(SupportPayload::CATEGORIES)],'event.priority'=>['required_if:event.kind,create',Rule::in(SupportPayload::PRIORITIES)],'event.body'=>'required_with:event|string|max:4000','event.image'=>'nullable|string|max:1398104']);
        return DB::transaction(function() use($client,$hash,$d) {
            $c=Support::client($client->id); $installation=DB::table('central_installations')->where('client_id',$c->id)->first();
            abort_unless($installation && is_string($installation->token_hash) && hash_equals($installation->token_hash,$hash) && $c->status!=='archived',401);
            if (!empty($d['event'])) Support::accept($c->id,$d['event']);
            // Interactive checks need not rewrite identical heartbeat metadata every few seconds.
            $backupAt=$d['backup_at']??null;
            if (!$installation->last_seen_at || \Illuminate\Support\Carbon::parse($installation->last_seen_at)->lte(now()->subMinutes(5))
                || $installation->reported_version!==$d['version'] || $installation->backup_status!==$d['backup_status']
                || $installation->backup_at!==$backupAt) {
                DB::table('central_installations')->where('client_id',$c->id)->update(['last_seen_at'=>now(),'reported_version'=>$d['version'],'backup_status'=>$d['backup_status'],'backup_at'=>$backupAt,'updated_at'=>now()]);
            }
            $events=DB::table('central_support_events')->where('client_id',$c->id)->where('id','>',$d['cursor'])->orderBy('id')->limit(5)->get()->map(fn($e)=>Support::event($e))->values();
            $ann=DB::table('central_support_announcements')->where('id','>',$d['announcement_cursor'])->where(fn($q)=>$q->whereNull('client_id')->orWhere('client_id',$c->id))->orderBy('id')->limit(20)->get(['id','title','body','created_at']);
            return ['client_code'=>$c->code,'ack'=>$d['event']['uuid']??null,'events'=>$events,'announcements'=>$ann,'current_version'=>config('central.support_version')];
        });
    }
}
