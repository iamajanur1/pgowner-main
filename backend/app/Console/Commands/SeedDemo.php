<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Services\Billing;
use App\Services\ResidentOperations;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class SeedDemo extends Command
{
    protected $signature = 'pg:demo';
    protected $description = 'Create a fictional PG with 29 residents in an empty, isolated demo database';

    public function handle(Billing $billing): int
    {
        if (!config('pg.demo_enabled') || DB::table('users')->exists() || DB::table('buildings')->exists()) {
            $this->error('Enable PG_DEMO_ENABLED on a separate, freshly migrated empty demo database only. Existing data will never be overwritten.');
            return self::FAILURE;
        }
        if (!$this->confirm('This database is for fictional demonstration data only. Continue?')) return self::FAILURE;
        $password = $this->secret('Choose a demo owner password (12+ characters)');
        if (!is_string($password) || strlen($password) < 12 || strlen($password) > 72 || $password !== $this->secret('Confirm demo owner password')) {
            $this->error('Invalid or mismatched password.');
            return self::FAILURE;
        }
        $residentPin = (string) random_int(1000, 9999);
        $stamp = ['created_at' => now(), 'updated_at' => now()];
        $month = now()->startOfMonth()->toDateString();
        DB::transaction(function () use ($billing, $password, $residentPin, $stamp, $month) {
            $settings = $billing->lock();
            if (DB::table('users')->exists() || DB::table('buildings')->exists()) throw new \RuntimeException('Demo database is no longer empty.');
            $owner = User::create(['name' => 'Demo Owner', 'email' => 'owner@example.test', 'role' => 'owner', 'password' => Hash::make($password)]);
            DB::table('business_settings')->where('id', 1)->update(['name' => 'Oak House PG · Demo', 'tagline' => 'Fictional demo property', 'upi_id' => null, 'accent' => '#0f766e', 'updated_at' => now()]);
            $building = DB::table('buildings')->insertGetId(['name' => 'Oak House', 'address' => 'Sample address · not a real property'] + $stamp);
            $bedIds = [];
            foreach (['Ground Floor', 'First Floor', 'Second Floor'] as $floorIndex => $floorName) {
                $floor = DB::table('floors')->insertGetId(['building_id' => $building, 'name' => $floorName] + $stamp);
                for ($roomNumber = 1; $roomNumber <= 4; $roomNumber++) {
                    $room = DB::table('rooms')->insertGetId(['floor_id' => $floor, 'name' => sprintf('%d%02d', $floorIndex, $roomNumber)] + $stamp);
                    for ($bed = 1; $bed <= 3; $bed++) {
                        $bedIds[] = DB::table('beds')->insertGetId(['room_id' => $room, 'name' => 'Bed '.$bed, 'monthly_rent' => 4500 + $floorIndex * 500] + $stamp);
                    }
                }
            }
            $ids = [];
            for ($index = 1; $index <= 29; $index++) {
                $bed = DB::table('beds')->where('id', $bedIds[$index - 1])->first();
                $resident = User::create(['name' => sprintf('Demo Resident %02d', $index), 'phone' => sprintf('000000%04d', $index), 'role' => 'tenant', 'password' => Hash::make($index === 1 ? $residentPin : (string) random_int(1000, 9999)), 'must_change_pin' => false]);
                $tenant = DB::table('tenants')->insertGetId(['user_id' => $resident->id, 'billing_starts_on' => $month, 'billing_due_day' => 10, 'profile_due_on' => now()->addDays(7)->toDateString()] + $stamp);
                $ids[] = $tenant;
                $stay = DB::table('tenancies')->insertGetId(['tenant_id' => $tenant, 'bed_id' => $bed->id, 'started_on' => $month, 'monthly_rent' => $bed->monthly_rent, 'agreed_deposit' => 3000] + $stamp);
                DB::table('occupancies')->insert(['tenant_id' => $tenant, 'bed_id' => $bed->id, 'tenancy_id' => $stay] + $stamp);
                DB::table('deposit_transactions')->insert(['tenant_id' => $tenant, 'recorded_by' => $owner->id, 'kind' => 'received', 'amount_paise' => 300000, 'note' => 'Fictional deposit', 'request_key' => (string) Str::uuid()] + $stamp);
                $invoice = $billing->syncRent($tenant, $month, $settings);
                if ($invoice && $index % 5 !== 0) {
                    $amount = $billing->totals($invoice)['total_paise'];
                    if ($index % 4 === 0) $amount = intdiv($amount, 2);
                    DB::table('payments')->insert(['invoice_id' => $invoice, 'recorded_by' => $owner->id, 'amount_paise' => $amount, 'method' => 'cash', 'status' => 'confirmed', 'confirmed_at' => now(), 'request_key' => (string) Str::uuid(), 'note' => 'Fictional payment', 'receipt_snapshot' => app(ResidentOperations::class)->receiptSnapshot($invoice, $amount)] + $stamp);
                }
            }
            foreach ([['water', 'urgent', 'Water supply interrupted'], ['electricity', 'high', 'Room light not working'], ['maintenance', 'normal', 'Door latch needs adjustment']] as $index => [$category, $priority, $title]) {
                $location = DB::table('occupancies as o')->join('beds as b', 'b.id', '=', 'o.bed_id')->join('rooms as r', 'r.id', '=', 'b.room_id')->join('floors as f', 'f.id', '=', 'r.floor_id')->where('o.tenant_id', $ids[$index])->select('b.name as bed', 'r.name as room', 'f.name as floor')->first();
                DB::table('complaints')->insert(['tenant_id' => $ids[$index], 'building_id' => $building, 'location' => "Oak House / {$location->floor} / {$location->room} / {$location->bed}", 'category' => $category, 'priority' => $priority, 'status' => 'open', 'title' => $title, 'description' => 'Fictional demonstration request.'] + $stamp);
            }
            DB::table('notices')->insert(['building_id' => $building, 'title' => 'Weekly housekeeping', 'body' => 'Demo notice: housekeeping on Saturday.'] + $stamp);
            DB::table('expenses')->insert(['building_id' => $building, 'spent_on' => now()->toDateString(), 'category' => 'Maintenance', 'description' => 'Fictional supplies', 'amount_paise' => 125000, 'request_key' => (string) Str::uuid()] + $stamp);
        });
        $this->info('Created 29 fictional residents and 36 beds. No real UPI ID or real phone numbers configured.');
        $this->line('Owner email: owner@example.test (use the password you chose).');
        $this->line('Resident login: 0000000001 / PIN '.$residentPin.' (private demo only).');
        return self::SUCCESS;
    }
}
