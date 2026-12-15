<?php
namespace Tests\Feature;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;
final class ClientUpdatesTest extends TestCase {
 use RefreshDatabase;
 private function user(string $role):User {return User::create(['name'=>'Update user','email'=>$role.'@example.test','password'=>Hash::make('test-password-123'),'role'=>$role,'active'=>true]);}
 public function test_owner_only_and_unpaired_installation():void {
  config(['software_support.mode'=>'demo','pg.public_demo'=>false,'pg.demo_enabled'=>false,'pg_updates.pilot'=>false]);Http::preventStrayRequests();
  $this->actingAs($this->user('manager'))->getJson('/api/updates')->assertForbidden();
  $this->actingAs($this->user('owner'))->getJson('/api/updates')->assertOk()->assertJsonPath('configured',false)->assertJsonPath('version','1.0.0');
  $this->postJson('/api/updates/install/1')->assertStatus(409);$this->assertDatabaseCount('pg_update_jobs',0);Http::assertNothingSent();
 }
 public function test_unavailable_central_fails_closed():void {
  config(['software_support.mode'=>'client','software_support.client_code'=>'PG-TEST000001','software_support.api_url'=>'http://localhost:8002/api/central/installations','software_support.token'=>str_repeat('a',64),'pg.public_demo'=>false,'pg.demo_enabled'=>false]);
  Http::fake(['*'=>Http::response([],403)]);
  $this->actingAs($this->user('owner'))->postJson('/api/updates/check')->assertOk()->assertJsonCount(0,'available')->assertJsonCount(0,'features');
 }
}
