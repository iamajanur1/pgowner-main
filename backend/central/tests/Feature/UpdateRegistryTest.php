<?php
namespace Tests\Feature;
use App\Models\CentralAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;
final class UpdateRegistryTest extends TestCase {
 use RefreshDatabase;
 private function register(string $slug):array {
  $c=$this->postJson('/api/central/admin/clients',['name'=>$slug,'slug'=>$slug,'owner_name'=>'Test owner','status'=>'active','directory_enabled'=>true])->assertOk()->json();
  $c['token']=$this->postJson('/api/central/admin/support/installations/'.$c['id'].'/token')->assertOk()->json('token');return $c;
 }
 private function admin():void {$this->actingAs(CentralAdmin::create(['name'=>'Test admin','email'=>'update@example.test','password'=>Hash::make('test-password-123')]));}
 private function check(array $c,?string $token=null){return $this->postJson('/api/central/installations/updates/check',['version'=>'1.0.0','status'=>'idle'],['X-PG-Client'=>$c['code'],'Authorization'=>'Bearer '.($token??$c['token'])]);}
 public function test_targeted_visibility_and_lifecycle():void {
  $this->admin();$a=$this->register('pilot-a');$b=$this->register('pilot-b');
  $id=DB::table('central_releases')->insertGetId(['version'=>'1.0.1','from_version'=>'1.0.0','title'=>'Test','notes'=>'Test release','category'=>'bugfix','status'=>'published','audience'=>json_encode([$a['code']]),'sha256'=>str_repeat('a',64),'bytes'=>20,'created_at'=>now(),'updated_at'=>now()]);
  $this->check($a)->assertOk()->assertJsonCount(1,'available');$this->check($b)->assertOk()->assertJsonCount(0,'available');$this->check($a,$b['token'])->assertUnauthorized();
  $this->postJson('/api/central/installations/updates/download/'.$id,['version'=>'1.0.0'],['X-PG-Client'=>$b['code'],'Authorization'=>'Bearer '.$b['token']])->assertNotFound();
  $path='/api/central/admin/updates/business/'.$a['id'].'/lifecycle';
  $this->postJson($path,['status'=>'paused','reason'=>'Temporary pause'])->assertOk();$this->check($a)->assertForbidden();
  $this->postJson('/api/central/public/find',['code'=>$a['code']])->assertNotFound();
  $this->postJson($path,['status'=>'active','reason'=>'Returned'])->assertOk();$this->check($a)->assertOk();
  $this->postJson($path,['status'=>'archived','reason'=>'Offboarding'])->assertOk();$this->postJson($path,['status'=>'pending_deletion','reason'=>'Requested','retention_days'=>30])->assertOk();
  $this->postJson($path,['status'=>'deleted','reason'=>'Requested','confirmation'=>$a['code']])->assertStatus(409);
  $this->travel(31)->days();$this->postJson($path,['status'=>'deleted','reason'=>'Requested','confirmation'=>$a['code']])->assertOk();
  $this->assertDatabaseHas('central_clients',['id'=>$a['id'],'status'=>'deleted','owner_name'=>'Removed']);$this->assertDatabaseHas('central_installations',['client_id'=>$a['id'],'token_hash'=>null]);$this->check($a)->assertUnauthorized();$this->check($b)->assertOk();
 }
 public function test_admin_auth_required():void {$this->getJson('/api/central/admin/updates')->assertUnauthorized();$this->postJson('/api/central/installations/updates/check',[])->assertUnprocessable();}
}
