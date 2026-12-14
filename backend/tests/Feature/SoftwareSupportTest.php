<?php
namespace Tests\Feature;
use App\Models\User;
use App\Services\SoftwareSupport;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;
final class SoftwareSupportTest extends TestCase {
    use RefreshDatabase;
    protected function setUp(): void {parent::setUp();config(['software_support.mode'=>'client','software_support.client_code'=>'PG-TEST123','software_support.api_url'=>'http://localhost:8002/api/central/installations','software_support.token'=>str_repeat('a',64),'pg.demo_enabled'=>false,'pg.public_demo'=>false]);Http::preventStrayRequests();}
    private function user(string $role): User {return User::create(['name'=>'Test user','email'=>$role.'@example.com','password'=>Hash::make('123456'),'role'=>$role,'active'=>true]);}
    private function payload(): array {return ['request_uuid'=>(string)Str::uuid(),'subject'=>'App error','category'=>'technical','priority'=>'normal','body'=>'Cannot open page','consent'=>true];}
    public function test_only_owner_can_queue_and_demo_is_disabled(): void {
        $this->actingAs($this->user('tenant'))->postJson('/api/support/tickets',$this->payload())->assertForbidden();
        $this->actingAs($this->user('manager'))->postJson('/api/support/tickets',$this->payload())->assertForbidden();
        $this->actingAs($this->user('owner'));config(['software_support.mode'=>'demo']);
        $this->getJson('/api/support/summary')->assertOk()->assertJsonPath('enabled',false);$this->postJson('/api/support/tickets',$this->payload())->assertStatus(503);
        Http::assertNothingSent();
    }
    public function test_outage_retry_ack_and_reply(): void {
        $this->actingAs($this->user('owner'));$p=$this->payload();$uuid=$this->postJson('/api/support/tickets',$p)->assertOk()->json('uuid');
        $this->postJson('/api/support/tickets',$p)->assertOk()->assertJsonPath('uuid',$uuid);$this->assertDatabaseCount('software_support_messages',1);
        $this->getJson('/api/support/summary')->assertJsonPath('pending',1);Http::assertNothingSent();
        Http::fake(['*'=>Http::response([],503)]);$this->postJson('/api/support/sync')->assertOk()->assertJsonPath('ok',false);$this->getJson('/api/support/summary')->assertJsonPath('pending',1);
        $m=DB::table('software_support_messages')->first();$ticket=DB::table('software_support_tickets')->first();$snapshot=['uuid'=>$uuid,'subject'=>$ticket->subject,'category'=>$ticket->category,'priority'=>$ticket->priority,'status'=>'resolved','created_at'=>$ticket->created_at,'updated_at'=>$ticket->updated_at];
        // A fresh HTTP fake factory avoids the previous response pattern.
        Http::swap(new \Illuminate\Http\Client\Factory());Http::preventStrayRequests();
        Http::fake(['*'=>Http::response(['client_code'=>'PG-TEST123','ack'=>$m->uuid,'events'=>[['id'=>1,'kind'=>'message','uuid'=>(string)Str::uuid(),'ticket'=>$snapshot,'message'=>['uuid'=>(string)Str::uuid(),'sender'=>'admin','body'=>'Resolved','image'=>null,'image_mime'=>null,'created_at'=>now()->toDateTimeString()]]],'announcements'=>[]],200)]);
        $this->postJson('/api/support/sync')->assertOk()->assertJsonPath('ok',true)->assertJsonPath('changed',true)->assertJsonPath('more',false)->assertJsonPath('cursor',1);$this->getJson('/api/support/summary')->assertJsonPath('pending',0)->assertJsonPath('unread',1);
        $this->getJson('/api/support/tickets/'.$uuid)->assertJsonPath('ticket.status','resolved');
        $this->postJson('/api/support/tickets/'.$uuid.'/read',['through'=>1])->assertOk();$this->getJson('/api/support/summary')->assertJsonPath('unread',0);
        Http::assertSent(fn($r)=>$r->hasHeader('X-PG-Client','PG-TEST123')&&$r->data()['event']['uuid']===$m->uuid&&!array_key_exists('tenant_records',$r->data()));
    }
    public function test_idle_sync_has_no_changes_and_reports_local_cursors(): void {
        $this->actingAs($this->user('owner'));
        Http::fake(['*'=>Http::response(['client_code'=>'PG-TEST123','ack'=>null,'events'=>[],'announcements'=>[]],200)]);
        $this->postJson('/api/support/sync')->assertOk()->assertJsonPath('ok',true)->assertJsonPath('changed',false)->assertJsonPath('more',false)->assertJsonPath('cursor',0)->assertJsonPath('announcement_cursor',0)->assertJsonPath('pending',0);
        $this->getJson('/api/support/summary')->assertJsonPath('cursor',0)->assertJsonPath('announcement_cursor',0);
        Http::assertSentCount(1);
    }
    public function test_bad_transport_or_identity_is_not_enabled(): void {config(['software_support.api_url'=>'http://example.com/api/central/installations']);$this->assertFalse(SoftwareSupport::enabled());config(['software_support.api_url'=>'https://user@example.com/api/central/installations']);$this->assertFalse(SoftwareSupport::enabled());}
}
