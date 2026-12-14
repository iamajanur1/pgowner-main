<?php
namespace Tests\Feature;
use App\Models\CentralAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Tests\TestCase;
final class InstallationSupportTest extends TestCase {
    use RefreshDatabase;
    private function setupClients(): array {
        $this->actingAs(CentralAdmin::create(['name'=>'Test admin','email'=>'test@example.com','password'=>Hash::make('test-password-123')]));
        $a=$this->postJson('/api/central/admin/clients',['name'=>'ABC PG','slug'=>'abc-pg','owner_name'=>'Owner','status'=>'active','directory_enabled'=>false])->assertOk()->json();
        $b=$this->postJson('/api/central/admin/clients',['name'=>'XYZ PG','slug'=>'xyz-pg','owner_name'=>'Owner','status'=>'active','directory_enabled'=>false])->assertOk()->json();
        foreach ([$a,$b] as $c) $tokens[]=$this->postJson('/api/central/admin/support/installations/'.$c['id'].'/token')->assertOk()->json('token');
        return [$a,$b,$tokens[0],$tokens[1]];
    }
    private function send(array $client,string $token,?array $event=null,int $cursor=0,int $announcement=0) {
        return $this->postJson('/api/central/installations/sync',['cursor'=>$cursor,'announcement_cursor'=>$announcement,'version'=>'0.5.0','backup_status'=>'disabled','event'=>$event],['X-PG-Client'=>$client['code'],'Authorization'=>'Bearer '.$token]);
    }
    private function createEvent(): array {return ['uuid'=>(string)Str::uuid(),'ticket_uuid'=>(string)Str::uuid(),'kind'=>'create','subject'=>'Login error','category'=>'login','priority'=>'high','body'=>'Cannot open workspace'];}
    public function test_pairing_hash_rotation_and_isolation(): void {
        [$a,$b,$ta,$tb]=$this->setupClients();
        $this->assertDatabaseHas('central_installations',['client_id'=>$a['id'],'token_hash'=>hash('sha256',$ta)]);
        $this->send($a,$tb)->assertUnauthorized();
        $e=$this->createEvent(); $res=$this->send($a,$ta,$e)->assertOk()->assertJsonPath('ack',$e['uuid'])->assertJsonCount(1,'events');
        $this->send($a,$ta,$e)->assertOk()->assertJsonCount(1,'events');$this->assertDatabaseCount('central_support_tickets',1);$this->assertDatabaseCount('central_support_events',1);
        $this->send($b,$tb)->assertOk()->assertJsonCount(0,'events');
        $this->send($b,$tb,['uuid'=>(string)Str::uuid(),'ticket_uuid'=>$e['ticket_uuid'],'kind'=>'reply','body'=>'wrong client'])->assertStatus(409);
        $new=$this->postJson('/api/central/admin/support/installations/'.$a['id'].'/token')->assertOk()->json('token');
        $this->send($a,$ta)->assertUnauthorized();$this->send($a,$new,null,$res->json('events.0.id'))->assertOk()->assertJsonCount(0,'events');
        $this->postJson('/api/central/admin/support/installations/'.$a['id'].'/revoke')->assertOk();$this->send($a,$new)->assertUnauthorized();
        $this->assertStringNotContainsString($ta,$this->getJson('/api/central/admin/clients')->getContent());
        $this->assertStringNotContainsString(hash('sha256',$ta),$this->getJson('/api/central/admin/support/installations')->getContent());
    }
    public function test_reply_read_status_announcements_and_invalid_image(): void {
        [$a,$b,$ta,$tb]=$this->setupClients();$e=$this->createEvent();$e['image']=base64_encode('<svg onload="alert(1)"></svg>');$this->send($a,$ta,$e)->assertUnprocessable();$this->assertDatabaseCount('central_support_tickets',0);unset($e['image']);
        $cursor=$this->send($a,$ta,$e)->assertOk()->json('events.0.id');$id=DB::table('central_support_tickets')->value('id');
        $this->getJson('/api/central/admin/support/summary')->assertJsonPath('unread',1);
        $this->postJson('/api/central/admin/support/tickets/'.$id.'/read',['through'=>$cursor])->assertOk();$this->getJson('/api/central/admin/support/summary')->assertJsonPath('unread',0);
        $update=['status'=>'resolved','priority'=>'normal','body'=>'Please try again.','event_uuid'=>(string)Str::uuid()];
        $this->postJson('/api/central/admin/support/tickets/'.$id,$update)->assertOk();$this->postJson('/api/central/admin/support/tickets/'.$id,$update)->assertOk();
        $this->postJson('/api/central/admin/support/announcements',['client_id'=>$a['id'],'title'=>'Maintenance','body'=>'Test notice'])->assertOk();
        $this->send($a,$ta,null,$cursor)->assertOk()->assertJsonCount(1,'events')->assertJsonPath('events.0.ticket.status','resolved')->assertJsonPath('events.0.message.body','Please try again.')->assertJsonCount(1,'announcements');
        $this->send($b,$tb)->assertOk()->assertJsonCount(0,'announcements');
    }
    public function test_revision_skips_unchanged_thread_and_heartbeat_writes(): void {
        [$a,$b,$ta,$tb]=$this->setupClients();
        $e=$this->createEvent();
        $cursor=$this->send($a,$ta,$e)->assertOk()->json('events.0.id');
        $id=DB::table('central_support_tickets')->value('id');
        $path='/api/central/admin/support/tickets/'.$id;
        $rev=$this->getJson($path)->assertOk()->json('revision');
        $this->getJson($path.'?revision='.$rev)->assertExactJson(['unchanged'=>true,'revision'=>$rev]);
        $seen=DB::table('central_installations')->where('client_id',$a['id'])->value('last_seen_at');
        $this->travel(1)->minutes();
        $this->send($a,$ta,null,$cursor)->assertOk();
        $this->assertSame($seen,DB::table('central_installations')->where('client_id',$a['id'])->value('last_seen_at'));
        $this->travel(5)->minutes();
        $this->send($a,$ta,null,$cursor)->assertOk();
        $this->assertNotSame($seen,DB::table('central_installations')->where('client_id',$a['id'])->value('last_seen_at'));
        $this->postJson($path,['status'=>'resolved','priority'=>'normal','body'=>'Done.','event_uuid'=>(string)Str::uuid()])->assertOk();
        $this->getJson($path.'?revision='.$rev)->assertOk()->assertJsonPath('ticket.status','resolved')->assertJsonCount(2,'events');
    }
    public function test_admin_routes_and_wrong_host_are_blocked(): void {
        $this->getJson('/api/central/admin/support/installations')->assertUnauthorized();
        $this->postJson('/api/central/installations/sync',[])->assertUnauthorized();
        config(['central.public_host'=>'pgowner.in','central.admin_host'=>'admin.pgowner.in']);
        $this->postJson('https://pgowner.in/api/central/installations/sync',[])->assertNotFound();
    }
}
