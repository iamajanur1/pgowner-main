<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Tests\TestCase;

class FinanceTest extends TestCase
{
    use RefreshDatabase;

    private function createResident(string $phone): array
    {
        $building = DB::table('buildings')->insertGetId(['name' => 'Building '.$phone]);
        $floor = DB::table('floors')->insertGetId(['building_id' => $building, 'name' => 'Ground']);
        $room = DB::table('rooms')->insertGetId(['floor_id' => $floor, 'name' => '101']);
        $bed = DB::table('beds')->insertGetId(['room_id' => $room, 'name' => 'A', 'monthly_rent' => 3100]);
        $tenant = $this->postJson('/api/tenants', [
            'name' => 'Resident '.$phone, 'phone' => $phone, 'pin' => '5729', 'bed_id' => $bed,
            'started_on' => '2026-12-16', 'monthly_rent' => 3100, 'agreed_deposit' => 1000,
        ])->assertCreated()->json('id');
        return [$tenant, $bed, User::where('phone', $phone)->first()];
    }

    public function test_proration_duplicate_generation_and_payment_isolation(): void
    {
        $this->travelTo(\Carbon\Carbon::parse('2026-12-20 10:00:00'));
        $owner = User::create(['name' => 'Owner', 'email' => 'owner@example.test', 'role' => 'owner', 'password' => Hash::make('password-123')]);
        $this->actingAs($owner);
        [$tenant, $bed, $resident] = $this->createResident('9000000001');
        [$other, $otherBed, $otherResident] = $this->createResident('9000000002');
        $this->postJson('/api/finance/generate', ['month' => '2026-12'])->assertOk();
        $this->postJson('/api/finance/generate', ['month' => '2026-12'])->assertOk();
        $this->assertDatabaseCount('invoices', 2);
        $invoice = DB::table('invoices')->where('tenant_id', $tenant)->value('id');
        $this->assertDatabaseHas('invoice_items', ['invoice_id' => $invoice, 'amount_paise' => 160000]);
        $key = (string) Str::uuid();
        $body = ['amount' => 500, 'method' => 'cash', 'request_key' => $key];
        $this->postJson("/api/finance/invoices/$invoice/payments", $body)->assertOk();
        $this->postJson("/api/finance/invoices/$invoice/payments", $body)->assertOk();
        $this->assertDatabaseCount('payments', 1);
        $otherResident->update(['must_change_pin' => false]);
        $this->actingAs($otherResident->fresh());
        $this->getJson('/api/finance/my-invoices')->assertOk()->assertJsonCount(1, 'invoices');
        $this->postJson("/api/finance/invoices/$invoice/submit", ['amount' => 100, 'method' => 'upi', 'utr' => '123456789012', 'request_key' => (string) Str::uuid()])->assertNotFound();
        $this->postJson("/api/finance/invoices/$invoice/payments", $body)->assertForbidden();
        $this->actingAs($owner);
        $this->postJson("/api/finance/tenants/$tenant/checkout", ['vacant_from' => '2026-12-20'])->assertOk();
        $this->assertDatabaseMissing('occupancies', ['bed_id' => $bed]);
        $this->assertDatabaseHas('tenancies', ['tenant_id' => $tenant, 'ended_on' => '2026-12-20']);
        $this->assertDatabaseHas('invoice_items', ['invoice_id' => $invoice, 'amount_paise' => 40000]);
    }
}
