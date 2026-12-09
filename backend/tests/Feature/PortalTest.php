<?php
namespace Tests\Feature;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\{DB,Hash};
use Tests\TestCase;
class PortalTest extends TestCase {
 use RefreshDatabase;
 private function owner(): User {return User::create(['name'=>'Test Owner','email'=>'owner@example.test','password'=>Hash::make('test-password-123'),'role'=>'owner']);}
 private function property(string $name): array {
  $b=DB::table('buildings')->insertGetId(['name'=>$name]);$f=DB::table('floors')->insertGetId(['name'=>'Ground','building_id'=>$b]);$r=DB::table('rooms')->insertGetId(['name'=>'101','floor_id'=>$f]);$bed=DB::table('beds')->insertGetId(['name'=>'A','room_id'=>$r,'monthly_rent'=>6500]);return [$b,$bed];
 }
 private function admission(int $bed,string $phone='9000000001'): array {return ['name'=>'Fictional Tenant','phone'=>$phone,'pin'=>'5729','bed_id'=>$bed,'started_on'=>now()->toDateString(),'monthly_rent'=>6500,'agreed_deposit'=>5000];}
 public function test_unauthenticated_workspace_is_denied():void {$this->getJson('/api/workspace')->assertUnauthorized();}
 public function test_owner_admission_and_duplicate_bed_protection():void {[, $bed]=$this->property('Building A');$this->actingAs($this->owner())->postJson('/api/tenants',$this->admission($bed))->assertCreated();$this->assertDatabaseCount('occupancies',1);$this->postJson('/api/tenants',$this->admission($bed,'9000000002'))->assertUnprocessable();$this->assertDatabaseCount('tenants',1);}
 public function test_manager_is_scoped_to_assigned_building():void {[$a,$bedA]=$this->property('A');[$b,$bedB]=$this->property('B');$m=User::create(['name'=>'Manager','email'=>'manager@example.test','password'=>Hash::make('test-password-123'),'role'=>'manager','building_id'=>$a]);$this->actingAs($m)->getJson('/api/workspace')->assertOk()->assertJsonCount(1,'buildings')->assertJsonPath('beds.0.id',$bedA);$this->postJson('/api/tenants',$this->admission($bedB))->assertForbidden();$this->postJson('/api/properties/buildings',['name'=>'Unauthorized'])->assertForbidden();}
 public function test_tenant_must_change_pin_and_cannot_access_staff():void {[, $bed]=$this->property('A');$this->actingAs($this->owner())->postJson('/api/tenants',$this->admission($bed))->assertCreated();$t=User::where('role','tenant')->first();$this->actingAs($t)->getJson('/api/tenant/home')->assertForbidden();$this->getJson('/api/workspace')->assertForbidden();$this->postJson('/api/pin',['current_pin'=>'5729','pin'=>'8462','pin_confirmation'=>'8462'])->assertOk()->assertJsonPath('user.must_change_pin',false);$this->assertTrue(Hash::check('8462',$t->fresh()->password));}
 public function test_transfer_preserves_history():void {[, $a]=$this->property('A');[, $b]=$this->property('B');$this->actingAs($this->owner());$id=$this->postJson('/api/tenants',$this->admission($a))->assertCreated()->json('id');$this->postJson("/api/tenants/$id/transfer",['bed_id'=>$b,'monthly_rent'=>7000])->assertOk();$this->assertDatabaseCount('tenancies',2);$this->assertDatabaseHas('occupancies',['bed_id'=>$b,'tenant_id'=>$id]);}
 public function test_pin_login_rate_limit():void {for($i=0;$i<5;$i++)$this->postJson('/api/login',['mode'=>'tenant','identifier'=>'9000000001','secret'=>'1234'])->assertUnprocessable();$this->postJson('/api/login',['mode'=>'tenant','identifier'=>'9000000001','secret'=>'1234'])->assertStatus(429);}
}
