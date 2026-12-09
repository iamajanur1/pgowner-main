<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Tests\TestCase;

class OperationsTest extends TestCase
{
    use RefreshDatabase;

    private function owner(): User
    {
        return User::create([
            'name' => 'Test Owner', 'email' => 'owner@example.test',
            'role' => 'owner', 'password' => Hash::make('test-password'),
        ])->fresh();
    }

    private function bed(string $buildingName): int
    {
        $building = DB::table('buildings')->insertGetId(['name' => $buildingName]);
        $floor = DB::table('floors')->insertGetId(['building_id' => $building, 'name' => 'Ground']);
        $room = DB::table('rooms')->insertGetId(['floor_id' => $floor, 'name' => '001']);
        return DB::table('beds')->insertGetId(['room_id' => $room, 'name' => 'A', 'monthly_rent' => 2000]);
    }

    private function admit(int $bed, string $phone, array $override = []): int
    {
        return (int) $this->postJson('/api/tenants', array_replace([
            'name' => 'Test Resident', 'phone' => $phone, 'pin' => '5278',
            'bed_id' => $bed, 'started_on' => '2026-12-08', 'monthly_rent' => 2000,
            'agreed_deposit' => 1500, 'deposit_held' => 1500,
        ], $override))->assertCreated()->json('id');
    }

    public function test_existing_resident_does_not_rebill_settled_months_and_future_charge_is_applied_once(): void
    {
        $this->travelTo(\Carbon\Carbon::parse('2026-12-08 12:00:00'));
        $owner = $this->owner();
        $this->actingAs($owner);
        $tenant = $this->admit($this->bed('Existing'), '9000000001', [
            'admission_type' => 'existing', 'started_on' => '2026-08-01',
            'next_due_on' => '2027-01-15', 'opening_balance' => 300,
        ]);
        $this->postJson('/api/finance/generate', ['month' => '2026-12'])->assertOk();
        $this->assertDatabaseCount('invoices', 0);
        $this->assertDatabaseHas('deposit_transactions', ['tenant_id' => $tenant, 'amount_paise' => 150000]);
        $charge = ['tenant_id' => $tenant, 'month' => '2027-01', 'description' => 'Additional meals', 'amount' => 250, 'request_key' => (string) Str::uuid()];
        $this->postJson('/api/operations/charges', $charge)->assertOk();
        $this->postJson('/api/operations/charges', $charge)->assertOk();
        $this->assertDatabaseCount('scheduled_charges', 1);
        $this->travelTo(\Carbon\Carbon::parse('2027-01-01 12:00:00'));
        $this->postJson('/api/finance/generate', ['month' => '2027-01'])->assertOk();
        $this->postJson('/api/finance/generate', ['month' => '2027-01'])->assertOk();
        $this->assertDatabaseCount('invoices', 1);
        $this->assertDatabaseHas('invoices', ['tenant_id' => $tenant, 'due_on' => '2027-01-15']);
        $this->assertSame(255000, (int) DB::table('invoice_items')->sum('amount_paise'));
        $this->assertDatabaseCount('invoice_items', 3);
    }

    public function test_complaints_are_private_to_resident_and_assigned_manager(): void
    {
        $this->travelTo(\Carbon\Carbon::parse('2026-12-08 12:00:00'));
        $owner = $this->owner();
        $this->actingAs($owner);
        $this->admit($this->bed('Building A'), '9000000001');
        $this->admit($this->bed('Building B'), '9000000002');
        User::whereIn('phone', ['9000000001', '9000000002'])->update(['must_change_pin' => false]);
        $resident = User::where('phone', '9000000001')->first();
        $other = User::where('phone', '9000000002')->first();
        $this->actingAs($resident);
        $issue = $this->postJson('/api/operations/complaints', [
            'category' => 'water', 'priority' => 'urgent', 'title' => 'No water', 'description' => 'No supply in room.',
        ])->assertOk()->json('id');
        $this->assertDatabaseHas('complaints', ['id' => $issue, 'location' => 'Building A / Ground / Room 001 / A']);
        $this->actingAs($other);
        $this->getJson('/api/operations/complaints')->assertOk()->assertJsonCount(0, 'complaints');
        $this->getJson("/api/operations/complaints/$issue/history")->assertNotFound();
        $manager = User::create(['name' => 'Warden', 'email' => 'manager@example.test', 'role' => 'manager', 'building_id' => DB::table('buildings')->where('name', 'Building B')->value('id'), 'password' => Hash::make('password12345')])->fresh();
        $this->actingAs($manager);
        $this->getJson('/api/operations/complaints')->assertOk()->assertJsonCount(0, 'complaints');
        $this->patchJson("/api/operations/complaints/$issue", ['status' => 'resolved', 'priority' => 'normal', 'message' => 'Fixed'])->assertNotFound();
        $this->actingAs($owner);
        $this->patchJson("/api/operations/complaints/$issue", ['status' => 'resolved', 'priority' => 'urgent', 'message' => 'Supply restored'])->assertOk();
        $this->actingAs($resident);
        $this->getJson("/api/operations/complaints/$issue/history")->assertOk()->assertJsonCount(1, 'updates');
    }

    public function test_payment_snapshot_survives_later_invoice_adjustment(): void
    {
        $this->travelTo(\Carbon\Carbon::parse('2026-12-08 12:00:00'));
        $this->actingAs($this->owner());
        $tenant = $this->admit($this->bed('New'), '9000000003');
        $invoice = DB::table('invoices')->where('tenant_id', $tenant)->value('id');
        $this->postJson("/api/finance/invoices/$invoice/payments", ['amount' => 500, 'method' => 'cash', 'request_key' => (string) Str::uuid()])->assertOk();
        $snapshot = json_decode(DB::table('payments')->value('receipt_snapshot'), true);
        $this->assertSame(154839, $snapshot['total_paise']);
        $this->assertSame(104839, $snapshot['remaining_paise']);
        $this->postJson("/api/finance/invoices/$invoice/extra", ['description' => 'Additional meals', 'amount' => 250, 'request_key' => (string) Str::uuid()])->assertOk();
        $this->assertSame($snapshot, json_decode(DB::table('payments')->value('receipt_snapshot'), true));
    }
}
