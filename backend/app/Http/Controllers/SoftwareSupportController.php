<?php
namespace App\Http\Controllers;
use App\Services\SoftwareSupport as Support;
use App\Services\SupportPayload;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
final class SoftwareSupportController {
    private function owner(Request $r,bool $configured=true): void {abort_unless($r->user()?->role==='owner',403);if($configured){abort_unless(Support::enabled(),503,'Support is not configured.');Support::state();}}
    public function summary(Request $r): array {
        $this->owner($r,false);if(!Support::enabled())return ['enabled'=>false,'unread'=>0,'pending'=>0,'code'=>null,'version'=>config('software_support.version'),'last_sync_at'=>null,'last_error'=>null];
        $s=Support::state();return ['enabled'=>true,'unread'=>DB::table('software_support_tickets')->whereColumn('last_admin_event','>','owner_read_event')->count()+DB::table('software_support_announcements')->whereNull('read_at')->count(),'pending'=>DB::table('software_support_messages')->whereNull('delivered_at')->where('sender','owner')->count(),'code'=>$s->client_code,'version'=>config('software_support.version'),'last_sync_at'=>$s->last_sync_at,'last_error'=>$s->last_error,'cursor'=>(int)$s->cursor,'announcement_cursor'=>(int)$s->announcement_cursor];
    }
    public function tickets(Request $r){$this->owner($r);$r->validate(['page'=>'sometimes|integer|min:1|max:10000']);return DB::table('software_support_tickets')->orderByDesc('updated_at')->orderByDesc('id')->paginate(20);}
    public function detail(Request $r,string $uuid): array {$this->owner($r);$t=DB::table('software_support_tickets')->where('uuid',$uuid)->first();abort_unless($t,404);$before=$r->validate(['before'=>'nullable|integer|min:1'])['before']??null;$q=DB::table('software_support_messages')->where('ticket_uuid',$uuid);if($before)$q->where('id','<',$before);$m=$q->orderByDesc('id')->limit(11)->get();$more=$m->count()>10;$m=$m->take(10);return ['ticket'=>$t,'messages'=>$m->reverse()->values(),'before'=>$more?$m->last()->id:null];}
    public function create(Request $r): array {$this->owner($r);$d=$r->validate(['request_uuid'=>'required|uuid','subject'=>'required|string|max:150','category'=>['required',Rule::in(SupportPayload::CATEGORIES)],'priority'=>['required',Rule::in(SupportPayload::PRIORITIES)],'body'=>'required|string|max:4000','image'=>'nullable|string|max:1398104','consent'=>'accepted']);return ['uuid'=>Support::enqueue(null,$d)];}
    public function reply(Request $r,string $uuid): array {$this->owner($r);$d=$r->validate(['request_uuid'=>'required|uuid','body'=>'required|string|max:4000','image'=>'nullable|string|max:1398104','consent'=>'accepted']);return ['uuid'=>Support::enqueue($uuid,$d)];}
    public function read(Request $r,string $uuid): array {$this->owner($r);$seen=$r->validate(['through'=>'required|integer|min:0'])['through'];return DB::transaction(function()use($uuid,$seen){$t=DB::table('software_support_tickets')->where('uuid',$uuid)->lockForUpdate()->first();abort_unless($t,404);DB::table('software_support_tickets')->where('id',$t->id)->update(['owner_read_event'=>max($t->owner_read_event,min($seen,$t->last_admin_event))]);return ['ok'=>true];});}
    public function announcements(Request $r){$this->owner($r);$r->validate(['page'=>'sometimes|integer|min:1|max:10000']);return DB::table('software_support_announcements')->orderByDesc('id')->paginate(20);}
    public function readAnnouncement(Request $r,int $id): array {$this->owner($r);DB::table('software_support_announcements')->where('id',$id)->update(['read_at'=>now()]);return ['ok'=>true];}
    public function sync(Request $r,Support $support): array {$this->owner($r);return $support->sync(1);}
}
