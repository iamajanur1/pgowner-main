<?php
namespace App\Services;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
final class InstallationSupport {
    public static function client(int $id): object {
        $c=DB::table('central_clients')->where('id',$id)->lockForUpdate()->first(); abort_unless($c,404); return $c;
    }
    public static function ticket(int $client, string $uuid): object {
        $t=DB::table('central_support_tickets')->where('client_id',$client)->where('uuid',$uuid)->first(); abort_unless($t,404); return $t;
    }
    public static function snapshot(object $t): array {
        return ['uuid'=>$t->uuid,'subject'=>$t->subject,'category'=>$t->category,'priority'=>$t->priority,'status'=>$t->status,'created_at'=>$t->created_at,'updated_at'=>$t->updated_at];
    }
    public static function emit(object $t, string $kind, string $uuid, ?array $msg=null): int {
        return DB::table('central_support_events')->insertGetId(['client_id'=>$t->client_id,'ticket_id'=>$t->id,'event_uuid'=>$uuid,'kind'=>$kind,'payload'=>json_encode(['ticket'=>self::snapshot($t),'message'=>$msg],JSON_THROW_ON_ERROR),'created_at'=>now()]);
    }
    public static function event(object $row): array { return ['id'=>$row->id,'kind'=>$row->kind,'uuid'=>$row->event_uuid,'created_at'=>$row->created_at]+json_decode($row->payload,true,512,JSON_THROW_ON_ERROR); }
    public static function accept(int $client, array $e): void {
        // Lock of central_clients is held by caller, serializing event IDs for this installation.
        if (DB::table('central_support_events')->where('client_id',$client)->where('event_uuid',$e['uuid'])->exists()) return;
        $existing=DB::table('central_support_tickets')->where('client_id',$client)->where('uuid',$e['ticket_uuid'])->first();
        if ($e['kind']==='create') {
            abort_if($existing,409,'Ticket already exists.');
            DB::table('central_support_tickets')->insert(['client_id'=>$client,'uuid'=>$e['ticket_uuid'],'subject'=>$e['subject'],'category'=>$e['category'],'priority'=>$e['priority'],'status'=>'open','created_at'=>now(),'updated_at'=>now()]);
        } else {
            abort_unless($existing,409,'Create the ticket before replying.');
            DB::table('central_support_tickets')->where('id',$existing->id)->update(['updated_at'=>now(),'status'=>in_array($existing->status,['resolved','closed','waiting_for_client'],true)?'open':$existing->status]);
        }
        $t=self::ticket($client,$e['ticket_uuid']);
        $id=self::emit($t,'message',$e['uuid'],['uuid'=>$e['uuid'],'sender'=>'owner','body'=>$e['body'],'created_at'=>now()->toDateTimeString()]+SupportPayload::image($e['image']??null));
        DB::table('central_support_tickets')->where('id',$t->id)->update(['last_client_event'=>$id]);
    }
}
