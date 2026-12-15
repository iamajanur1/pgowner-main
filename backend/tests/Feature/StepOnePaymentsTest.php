<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Tests\TestCase;

class StepOnePaymentsTest extends TestCase
{
    use RefreshDatabase;

    private function key(): string { return (string) Str::uuid(); }

    private function setupResident(int $deposit = 3000): array
    {
        $this->travelTo(\Carbon\Carbon::parse('2026-12-20 10:00:00'));
        $owner = User::create(['name'=>'Owner','email'=>'owner@example.test','role'=>'owner','password'=>Hash::make('test-password-123')]);
        $this->actingAs($owner);
        $building = DB::table('buildings')->insertGetId(['name'=>'Oak House']);
        $floor = DB::table('floors')->insertGetId(['building_id'=>$building,'name'=>'Ground']);
        $room = DB::table('rooms')->insertGetId(['floor_id'=>$floor,'name'=>'101']);
        $bed = DB::table('beds')->insertGetId(['room_id'=>$room,'name'=>'A','monthly_rent'=>4500]);
        $id = $this->postJson('/api/tenants', ['name'=>'Resident','phone'=>'9000000001','pin'=>'5729','bed_id'=>$bed,'started_on'=>'2026-12-01','monthly_rent'=>4500,'agreed_deposit'=>$deposit])->assertCreated()->json('id');
        $resident = User::where('phone','9000000001')->first();
        $resident->update(['must_change_pin'=>false]);
        $this->postJson('/api/finance/generate', ['month'=>'2026-12'])->assertOk();
        $invoice = DB::table('invoices')->where('tenant_id',$id)->value('id');
        return [$owner,$resident->fresh(),$id,$invoice];
    }

    public function test_pending_rent_claim_cannot_be_double_collected_and_queue_is_cross_month(): void
    {
        [$owner,$resident,$tenant,$invoice] = $this->setupResident();
        $this->actingAs($resident);
        $body = ['amount'=>4500,'method'=>'cash','request_key'=>$this->key()];
        $id = $this->postJson("/api/finance/invoices/$invoice/submit",$body)->assertOk()->json('id');
        $this->postJson("/api/finance/invoices/$invoice/submit",$body)->assertOk()->assertJsonPath('id',$id);
        $this->postJson("/api/finance/invoices/$invoice/submit",array_replace($body,['request_key'=>$this->key()]))->assertUnprocessable();
        $this->getJson('/api/finance/invoices?pending=1')->assertForbidden();
        $this->getJson('/api/finance/my-invoices')->assertOk()->assertJsonPath('invoices.0.balance_paise',450000);
        $this->actingAs($owner);
        $this->getJson('/api/finance/invoices?pending=1')->assertOk()->assertJsonPath('pending_count',1)->assertJsonPath('invoices.0.id',$invoice);
        $this->postJson("/api/finance/invoices/$invoice/payments",array_replace($body,['request_key'=>$this->key()]))->assertUnprocessable();
        $this->postJson("/api/finance/payments/$id/review",['decision'=>'confirmed'])->assertOk();
        $this->postJson("/api/finance/payments/$id/review",['decision'=>'confirmed'])->assertStatus(409);
        $this->assertNotNull(DB::table('payments')->where('id',$id)->value('receipt_snapshot'));
        $this->getJson('/api/finance/invoices?pending=1')->assertOk()->assertJsonPath('pending_count',0);
    }

    public function test_optional_deposit_claim_and_refund_preserve_rent_and_cap_collection(): void
    {
        [$owner,$resident,$tenant,$invoice] = $this->setupResident();
        $this->actingAs($resident);
        $body = ['amount'=>3000,'method'=>'cash','request_key'=>$this->key()];
        $claim = $this->postJson('/api/finance/deposit-submit',$body)->assertOk()->json('id');
        $this->postJson('/api/finance/deposit-submit',$body)->assertOk()->assertJsonPath('id',$claim);
        $this->getJson('/api/finance/my-invoices')->assertOk()->assertJsonPath('deposit.balance_paise',0);
        $this->postJson("/api/finance/deposit-payments/$claim/review",['decision'=>'confirmed'])->assertForbidden();
        $this->actingAs($owner);
        $this->getJson('/api/finance/invoices?pending=1')->assertOk()->assertJsonPath('deposit_claims.0.id',$claim);
        $this->postJson("/api/finance/tenants/$tenant/deposits",['kind'=>'received','amount'=>3000,'note'=>'Cash','request_key'=>$this->key()])->assertUnprocessable();
        $this->postJson("/api/finance/deposit-payments/$claim/review",['decision'=>'confirmed'])->assertOk();
        $this->getJson("/api/finance/tenants/$tenant/deposits")->assertOk()->assertJsonPath('balance_paise',300000)->assertJsonPath('pending_paise',0);
        $this->postJson("/api/finance/tenants/$tenant/deposits",['kind'=>'received','amount'=>1,'note'=>'Duplicate','request_key'=>$this->key()])->assertUnprocessable();
        $this->postJson("/api/finance/tenants/$tenant/deposits",['kind'=>'refunded','amount'=>500,'note'=>'Actual refund','request_key'=>$this->key()])->assertOk();
        $this->getJson("/api/finance/tenants/$tenant/deposits")->assertOk()->assertJsonPath('balance_paise',250000)->assertJsonPath('pending_paise',0);
        $this->assertDatabaseCount('payments',0);
    }

    public function test_zero_agreed_deposit_needs_explicit_revision_before_collection(): void
    {
        [$owner,$resident,$tenant] = $this->setupResident(0);
        $this->postJson("/api/finance/tenants/$tenant/deposits",['kind'=>'received','amount'=>500,'note'=>'Cash','request_key'=>$this->key()])->assertUnprocessable();
        $this->postJson("/api/finance/tenants/$tenant/deposits",['kind'=>'revise','amount'=>500,'note'=>'Agreed deposit changed','request_key'=>$this->key()])->assertOk();
        $this->getJson("/api/finance/tenants/$tenant/deposits")->assertOk()->assertJsonPath('balance_paise',0)->assertJsonPath('pending_paise',50000);
    }
    public function test_same_upi_reference_cannot_be_used_for_rent_and_deposit(): void
    {
        [$owner,$resident,$tenant,$invoice] = $this->setupResident();
        $this->actingAs($resident);
        $claim = $this->postJson('/api/finance/deposit-submit',['amount'=>1000,'method'=>'upi','utr'=>'123456789012','request_key'=>$this->key()])->assertOk()->json('id');
        $this->postJson("/api/finance/invoices/$invoice/submit",['amount'=>1000,'method'=>'upi','utr'=>'123456789012','request_key'=>$this->key()])->assertUnprocessable();
        $this->actingAs($owner);
        $this->postJson("/api/finance/deposit-payments/$claim/review",['decision'=>'confirmed'])->assertOk();
        $this->assertDatabaseHas('deposit_transactions',['tenant_id'=>$tenant,'utr'=>'123456789012','amount_paise'=>100000]);
    }

}
