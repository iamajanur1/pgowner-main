<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ResidentProfileTest extends TestCase
{
    use RefreshDatabase;

    public function test_optional_profile_deadline_and_private_documents(): void
    {
        Storage::fake('local');
        $owner = User::create(['name' => 'Owner', 'email' => 'owner@example.test', 'role' => 'owner', 'password' => Hash::make('example-password')])->fresh();
        $resident = User::create(['name' => 'Resident A', 'phone' => '0000000001', 'role' => 'tenant', 'password' => Hash::make('4567'), 'must_change_pin' => false])->fresh();
        $other = User::create(['name' => 'Resident B', 'phone' => '0000000002', 'role' => 'tenant', 'password' => Hash::make('7890'), 'must_change_pin' => false])->fresh();
        $id = DB::table('tenants')->insertGetId(['user_id' => $resident->id, 'created_at' => now()->subDays(9), 'updated_at' => now()]);
        $otherId = DB::table('tenants')->insertGetId(['user_id' => $other->id, 'created_at' => now(), 'updated_at' => now()]);

        $this->actingAs($resident)->getJson('/api/tenant/profile')->assertOk()->assertJson(['overdue' => true])->assertJsonCount(4, 'missing');
        $this->getJson('/api/tenant/home')->assertOk(); // No profile-completion gate.
        $this->getJson('/api/finance/my-invoices')->assertOk();
        $this->getJson("/api/tenants/$otherId/profile")->assertForbidden();
        $this->putJson('/api/tenant/profile', ['address' => 'Fictional address'])->assertOk()->assertJsonCount(3, 'missing');
        $file = UploadedFile::fake()->create('identity.pdf', 10, 'application/pdf');
        $this->post('/api/tenant/profile/document', ['kind' => 'identity', 'consent' => '1', 'document' => $file], ['Accept' => 'application/json'])->assertOk()->assertJsonPath('documents.0.status', 'submitted');
        $path = DB::table('resident_documents')->where('tenant_id', $id)->value('path');
        Storage::disk('local')->assertExists($path);
        $this->actingAs($other)->get('/api/tenant/profile/document/identity')->assertNotFound();
        $this->getJson("/api/tenants/$id/profile")->assertForbidden();
        $this->actingAs($owner)->get("/api/tenants/$id/profile/document/identity")->assertOk();
        $this->patchJson("/api/tenants/$id/profile/document/identity", ['status' => 'verified'])->assertOk()->assertJsonPath('documents.0.status', 'verified');
        $this->patchJson("/api/tenants/$otherId/profile/document/identity", ['status' => 'external_received', 'note' => 'Received in person'])->assertOk()->assertJsonPath('documents.0.status', 'external_received');
        $this->get("/api/tenants/$otherId/profile/document/identity")->assertNotFound();
    }

    public function test_bulk_beds_is_atomic_and_owner_only(): void
    {
        $owner = User::create(['name' => 'Owner', 'email' => 'owner@example.test', 'role' => 'owner', 'password' => Hash::make('example-password')])->fresh();
        $building = DB::table('buildings')->insertGetId(['name' => 'Demo']);
        $floor = DB::table('floors')->insertGetId(['building_id' => $building, 'name' => 'Ground']);
        $room = DB::table('rooms')->insertGetId(['floor_id' => $floor, 'name' => '001']);
        $manager = User::create(['name' => 'Manager', 'email' => 'manager@example.test', 'role' => 'manager', 'building_id' => $building, 'password' => Hash::make('example-password')])->fresh();
        $body = ['room_id' => $room, 'prefix' => 'Bed', 'first_number' => 1, 'count' => 4, 'monthly_rent' => 2000];
        $this->actingAs($manager)->postJson('/api/properties/bulk-beds', $body)->assertForbidden();
        $this->actingAs($owner)->postJson('/api/properties/bulk-beds', $body)->assertOk()->assertJson(['created' => 4]);
        $this->postJson('/api/properties/bulk-beds', $body)->assertUnprocessable();
        $this->assertDatabaseCount('beds', 4);
    }
}
