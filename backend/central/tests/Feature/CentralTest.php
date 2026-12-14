<?php
namespace Tests\Feature;
use App\Models\CentralAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class CentralTest extends TestCase
{
    use RefreshDatabase;
    private function admin(): CentralAdmin {return CentralAdmin::create(['name'=>'Test admin','email'=>'test@example.com','password'=>Hash::make('test-password-123')]);}
    private function client(array $overrides=[]): array {return array_replace(['name'=>'Same PG','slug'=>'same-pg','owner_name'=>'Owner','status'=>'active','directory_enabled'=>true],$overrides);}
    public function test_admin_access_requires_authentication(): void { $this->getJson('/api/central/admin/dashboard')->assertUnauthorized(); $this->postJson('/api/central/admin/clients',$this->client())->assertUnauthorized(); }
    public function test_login_and_logout(): void { $this->admin(); $this->postJson('/api/central/admin/login',['email'=>'test@example.com','password'=>'wrong'])->assertUnprocessable(); $this->postJson('/api/central/admin/login',['email'=>'test@example.com','password'=>'test-password-123'])->assertOk(); $this->getJson('/api/central/admin/me')->assertJsonPath('email','test@example.com'); $this->postJson('/api/central/admin/logout')->assertOk(); $this->getJson('/api/central/admin/me')->assertUnauthorized(); }
    public function test_unique_subdomain_and_public_lookup_minimization(): void {
        $this->actingAs($this->admin());
        $a=$this->postJson('/api/central/admin/clients',$this->client())->assertOk()->json();
        $this->postJson('/api/central/admin/clients',$this->client())->assertUnprocessable();
        $this->postJson('/api/central/admin/clients',$this->client(['slug'=>'admin']))->assertUnprocessable();
        $this->postJson('/api/central/admin/clients',$this->client(['slug'=>'same-pg-dispur']))->assertOk();
        $this->postJson('/api/central/public/find',['code'=>$a['code']])->assertExactJson(['name'=>'Same PG','url'=>'https://same-pg.pgowner.in']);
        $this->putJson('/api/central/admin/clients/'.$a['id'],$this->client(['directory_enabled'=>false]))->assertOk();
        $this->postJson('/api/central/public/find',['code'=>$a['code']])->assertNotFound();
    }
    public function test_enquiry_flow_and_consent(): void {
        $data=['name'=>'Name','business'=>'PG','email'=>'owner@example.com','message'=>'Demo please'];
        $this->postJson('/api/central/public/enquiries',$data)->assertUnprocessable();
        $this->postJson('/api/central/public/enquiries',$data+['consent'=>true])->assertCreated();
        $this->actingAs($this->admin())->getJson('/api/central/admin/enquiries')->assertJsonPath('total',1);
        $id=DB::table('central_enquiries')->value('id');
        $this->patchJson('/api/central/admin/enquiries/'.$id,['status'=>'contacted','notes'=>'Called'])->assertOk();
        $this->getJson('/api/central/admin/dashboard')->assertJsonPath('enquiries',0);
    }
    public function test_receipts_are_exact_and_voids_excluded(): void {
        $this->actingAs($this->admin()); $id=$this->postJson('/api/central/admin/clients',$this->client())->json('id');
        $r=$this->postJson('/api/central/admin/receipts',['client_id'=>$id,'kind'=>'setup','amount'=>'1234.56','received_on'=>now()->toDateString()])->assertCreated()->json('id');
        $this->getJson('/api/central/admin/dashboard')->assertJsonPath('total_revenue_paise',123456);
        $this->postJson('/api/central/admin/receipts/'.$r.'/void')->assertOk();
        $this->postJson('/api/central/admin/receipts/'.$r.'/void')->assertStatus(409);
        $this->getJson('/api/central/admin/dashboard')->assertJsonPath('total_revenue_paise',0);
        $this->assertDatabaseHas('central_audit',['action'=>'receipt.voided','entity_id'=>$r]);
    }
    public function test_host_boundary(): void {
        config(['central.public_host'=>'pgowner.in','central.admin_host'=>'admin.pgowner.in']);
        $this->getJson('https://pgowner.in/api/central/admin/csrf')->assertNotFound();
        $this->getJson('https://admin.pgowner.in/api/central/public/settings')->assertNotFound();
        $this->getJson('https://unknown.pgowner.in/api/central/public/settings')->assertNotFound();
        $this->getJson('https://pgowner.in/api/central/public/settings')->assertOk();
        $this->getJson('https://admin.pgowner.in/api/central/admin/me')->assertUnauthorized();
    }
}
