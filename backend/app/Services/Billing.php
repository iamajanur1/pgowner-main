<?php

namespace App\Services;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class Billing
{
    public function lock(): object
    {
        return DB::table('business_settings')->where('id', 1)->lockForUpdate()->first();
    }

    public function fail(string $field, string $message): never
    {
        throw ValidationException::withMessages([$field => $message]);
    }

    public function audit(?int $actor, string $action, string $entity, int $id): void
    {
        DB::table('audit_logs')->insert([
            'user_id' => $actor,
            'action' => $action,
            'entity' => $entity,
            'entity_id' => $id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function invoice(int $tenant, string $month, object $settings): int
    {
        $first = CarbonImmutable::parse($month)->startOfMonth();
        $month = $first->toDateString();
        $existing = DB::table('invoices')->where('tenant_id', $tenant)->where('month', $month)->first();
        if ($existing) {
            return (int) $existing->id;
        }
        $firstStay = DB::table('tenancies')->where('tenant_id', $tenant)
            ->where('started_on', '<', $first->addMonth()->toDateString())
            ->where(fn ($query) => $query->whereNull('ended_on')->orWhere('ended_on', '>', $month))
            ->min('started_on');
        $resident = DB::table('tenants')->where('id', $tenant)->first();
        $dueDay = $resident->billing_due_day ?? $settings->rent_due_day;
        $due = $first->day(min((int) $dueDay, $first->daysInMonth))->toDateString();

        return DB::table('invoices')->insertGetId([
            'tenant_id' => $tenant,
            'month' => $month,
            'due_on' => max($due, $firstStay ?? $due),
            'late_daily_paise' => $settings->late_daily_paise,
            'late_cap_paise' => $settings->late_cap_paise,
            'late_grace_days' => $settings->late_grace_days,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function item(int $invoice, string $kind, string $key, string $description, int $amount): void
    {
        DB::table('invoice_items')->updateOrInsert(
            ['invoice_id' => $invoice, 'source_key' => $key],
            ['kind' => $kind, 'description' => $description, 'amount_paise' => $amount,
                'updated_at' => now(), 'created_at' => now()]
        );
    }

    public function syncRent(int $tenant, string $month, object $settings): ?int
    {
        $first = CarbonImmutable::parse($month)->startOfMonth();
        $month = $first->toDateString();
        $resident = DB::table('tenants')->where('id', $tenant)->first();
        if ($resident?->billing_starts_on && $month < $resident->billing_starts_on) {
            return null;
        }
        $stays = DB::table('tenancies')->where('tenant_id', $tenant)
            ->where('started_on', '<', $first->addMonth()->toDateString())
            ->where(fn ($query) => $query->whereNull('ended_on')->orWhere('ended_on', '>', $month))->get();
        $existing = DB::table('invoices')->where('tenant_id', $tenant)->where('month', $month)->first();
        $hasOpeningBalance = $resident?->billing_starts_on === $month && $resident->opening_balance_paise > 0;
        $hasScheduledCharges = DB::table('scheduled_charges')->where('tenant_id', $tenant)
            ->where('month', $month)->whereNull('invoice_id')->exists();
        if ($stays->isEmpty() && !$existing && !$hasOpeningBalance && !$hasScheduledCharges) {
            return null;
        }
        $invoice = $existing ? (int) $existing->id : $this->invoice($tenant, $month, $settings);
        $weightedRent = 0;
        $days = 0;
        foreach ($stays as $stay) {
            $count = BillingMath::days($stay->started_on, $stay->ended_on, $month);
            $days += $count;
            $weightedRent += BillingMath::paise($stay->monthly_rent) * $count;
        }
        $amount = BillingMath::prorate($weightedRent, 1, $first->daysInMonth);
        $this->item($invoice, 'rent', 'rent', "Rent ($days / {$first->daysInMonth} days)", $amount);
        if ($hasOpeningBalance) {
            $this->item($invoice, 'opening', 'opening-balance', 'Opening outstanding rent', (int) $resident->opening_balance_paise);
        }
        $charges = DB::table('scheduled_charges')->where('tenant_id', $tenant)
            ->where('month', $month)->whereNull('invoice_id')->get();
        foreach ($charges as $charge) {
            $this->item($invoice, 'extra', 'scheduled:'.$charge->id, $charge->description, (int) $charge->amount_paise);
            DB::table('scheduled_charges')->where('id', $charge->id)->update([
                'invoice_id' => $invoice, 'updated_at' => now(),
            ]);
        }

        return $invoice;
    }

    public function generate(string $month): int
    {
        return DB::transaction(function () use ($month) {
            $settings = $this->lock();
            $first = CarbonImmutable::parse($month)->startOfMonth();
            $tenants = DB::table('tenancies')->where('started_on', '<', $first->addMonth()->toDateString())
                ->where(fn ($query) => $query->whereNull('ended_on')->orWhere('ended_on', '>', $first->toDateString()))
                ->distinct()->pluck('tenant_id');
            $scheduled = DB::table('scheduled_charges')->where('month', $first->toDateString())
                ->whereNull('invoice_id')->pluck('tenant_id');
            $count = 0;
            $opening = DB::table('tenants')->where('billing_starts_on', $first->toDateString())
                ->where('opening_balance_paise', '>', 0)->pluck('id');
            foreach ($tenants->merge($scheduled)->merge($opening)->unique() as $tenant) {
                if ($this->syncRent((int) $tenant, $first->toDateString(), $settings) !== null) {
                    $count++;
                }
            }
            return $count;
        }, 3);
    }

    public function totals(int $invoice): array
    {
        $total = (int) DB::table('invoice_items')->where('invoice_id', $invoice)->sum('amount_paise');
        $paid = (int) DB::table('payments')->where('invoice_id', $invoice)->where('status', 'confirmed')->sum('amount_paise');

        return ['total_paise' => $total, 'paid_paise' => $paid,
            'balance_paise' => max(0, $total - $paid), 'credit_paise' => max(0, $paid - $total)];
    }

    public function assessLateFees(): void
    {
        DB::transaction(function () {
            $this->lock();
            $today = CarbonImmutable::today();
            $invoices = DB::table('invoices')->where('due_on', '<', $today->toDateString())
                ->where('late_daily_paise', '>', 0)->where('late_cap_paise', '>', 0)->get();
            foreach ($invoices as $invoice) {
                $this->assessInvoice($invoice, $today);
            }
        }, 3);
    }

    public function assessInvoice(object $invoice, CarbonImmutable $today): void
    {
        $firstLate = CarbonImmutable::parse($invoice->due_on)->addDays($invoice->late_grace_days + 1);
        $previous = $invoice->late_checked_on ? CarbonImmutable::parse($invoice->late_checked_on)->addDay() : $firstLate;
        $start = max($firstLate, $previous);
        if ($start > $today) {
            return;
        }
        // Charge only on days with unpaid principal. Confirmed payment timestamps are retained.
        $principal = (int) DB::table('invoice_items')->where('invoice_id', $invoice->id)->where('kind', '!=', 'late')->sum('amount_paise');
        $existing = (int) DB::table('invoice_items')->where('invoice_id', $invoice->id)->where('kind', 'late')->sum('amount_paise');
        for ($day = $start; $day <= $today && $existing < $invoice->late_cap_paise; $day = $day->addDay()) {
            $paid = (int) DB::table('payments')->where('invoice_id', $invoice->id)->where('status', 'confirmed')
                ->where('confirmed_at', '<', $day->toDateTimeString())->sum('amount_paise');
            if ($paid >= $principal) {
                break;
            }
            $fee = min($invoice->late_daily_paise, $invoice->late_cap_paise - $existing);
            $this->item((int) $invoice->id, 'late', 'late:'.$day->toDateString(), 'Late fee · '.$day->toDateString(), $fee);
            $existing += $fee;
        }
        DB::table('invoices')->where('id', $invoice->id)->update(['late_checked_on' => $today->toDateString(), 'updated_at' => now()]);
    }

    public function depositBalance(int $tenant): int
    {
        $rows = DB::table('deposit_transactions')->where('tenant_id', $tenant)->get();
        return (int) $rows->sum(fn ($row) => $row->kind === 'received' ? $row->amount_paise : -$row->amount_paise);
    }
}
