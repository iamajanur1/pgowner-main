<?php

namespace App\Http\Controllers;

use App\Services\Billing;
use App\Services\BillingMath;
use App\Services\ResidentOperations;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class FinanceController
{
    public function __construct(private readonly Billing $billing) {}

    private function owner(Request $request): void
    {
        abort_unless($request->user()?->active && $request->user()->role === 'owner', 403);
    }

    private function tenant(Request $request): int
    {
        $user = $request->user();
        abort_unless($user?->active && $user->role === 'tenant' && !$user->must_change_pin, 403);
        return (int) DB::table('tenants')->where('user_id', $user->id)->value('id');
    }

    private function month(string $value): string
    {
        return $value.'-01';
    }

    private function data(?int $tenant, ?string $month = null): array
    {
        $query = DB::table('invoices as i')->join('tenants as t', 't.id', '=', 'i.tenant_id')
            ->join('users as u', 'u.id', '=', 't.user_id')
            ->select('i.*', 'u.name as tenant_name', 'u.phone as tenant_phone');
        if ($tenant !== null) {
            $query->where('i.tenant_id', $tenant);
        }
        if ($month !== null) {
            $query->where('i.month', $month);
        }
        $invoices = $query->orderByDesc('i.month')->orderBy('u.name')->get();
        $ids = $invoices->pluck('id');
        $items = DB::table('invoice_items')->whereIn('invoice_id', $ids)->orderBy('id')->get()->groupBy('invoice_id');
        $payments = DB::table('payments')->whereIn('invoice_id', $ids)->orderByDesc('id')->get()->groupBy('invoice_id');
        $today = now()->toDateString();
        $rows = $invoices->map(function ($invoice) use ($items, $payments, $today) {
            $lines = $items->get($invoice->id, collect());
            $receipts = $payments->get($invoice->id, collect());
            $total = (int) $lines->sum('amount_paise');
            $paid = (int) $receipts->where('status', 'confirmed')->sum('amount_paise');
            $balance = max(0, $total - $paid);
            return (array) $invoice + [
                'items' => $lines->values(), 'payments' => $receipts->map(function ($payment) {
                    $payment->receipt_snapshot = $payment->receipt_snapshot ? json_decode($payment->receipt_snapshot, true) : null;
                    return $payment;
                })->values(),
                'total_paise' => $total, 'paid_paise' => $paid, 'balance_paise' => $balance,
                'credit_paise' => max(0, $paid - $total),
                'status' => $balance === 0 ? 'paid' : ($invoice->due_on < $today ? 'late' : 'due'),
            ];
        });
        $settings = DB::table('business_settings')->where('id', 1)->first();
        return ['invoices' => $rows, 'upi_id' => $settings->upi_id, 'business_name' => $settings->name,
            'late_daily_paise' => $settings->late_daily_paise, 'late_cap_paise' => $settings->late_cap_paise,
            'late_grace_days' => $settings->late_grace_days];
    }

    public function index(Request $request): array
    {
        $this->owner($request);
        $input = $request->validate(['month' => 'required|date_format:Y-m']);
        return $this->data(null, $this->month($input['month']));
    }

    public function tenantIndex(Request $request): array
    {
        return $this->data($this->tenant($request));
    }

    public function generate(Request $request): array
    {
        $this->owner($request);
        $input = $request->validate(['month' => 'required|date_format:Y-m']);
        abort_if($input['month'] > now()->format('Y-m'), 422, 'Choose the current month or a past month.');
        $count = $this->billing->generate($this->month($input['month']));
        $this->billing->assessLateFees();
        return ['count' => $count];
    }

    public function settings(Request $request): array
    {
        $this->owner($request);
        $input = $request->validate([
            'upi_id' => ['nullable', 'string', 'max:120', 'regex:/^[a-zA-Z0-9.\-_]+@[a-zA-Z0-9.\-_]+$/'],
            'late_daily' => 'required|numeric|min:0|max:10000',
            'late_cap' => 'required|numeric|min:0|max:100000',
            'late_grace_days' => 'required|integer|min:0|max:60',
        ]);
        DB::transaction(function () use ($input, $request) {
            $this->billing->lock();
            DB::table('business_settings')->where('id', 1)->update([
                'upi_id' => $input['upi_id'] ?? null,
                'late_daily_paise' => BillingMath::paise($input['late_daily']),
                'late_cap_paise' => BillingMath::paise($input['late_cap']),
                'late_grace_days' => $input['late_grace_days'], 'updated_at' => now(),
            ]);
            $this->billing->audit($request->user()->id, 'billing_settings_updated', 'settings', 1);
        });
        return ['ok' => true];
    }

    public function extra(Request $request, int $id): array
    {
        $this->owner($request);
        $input = $request->validate(['description' => 'required|string|max:160', 'amount' => 'required|numeric|min:0.01|max:10000000', 'request_key' => 'required|uuid']);
        DB::transaction(function () use ($request, $id, $input) {
            $this->billing->lock();
            abort_unless(DB::table('invoices')->where('id', $id)->exists(), 404);
            $key = 'extra:'.$input['request_key'];
            if (DB::table('invoice_items')->where('invoice_id', $id)->where('source_key', $key)->exists()) {
                return;
            }
            $this->billing->item($id, 'extra', $key, $input['description'], BillingMath::paise($input['amount']));
            $this->billing->audit($request->user()->id, 'charge_added', 'invoice', $id);
        });
        return ['ok' => true];
    }

    public function record(Request $request, int $id): array
    {
        $this->owner($request);
        return $this->payment($request, $id, false);
    }

    public function submit(Request $request, int $id): array
    {
        $tenant = $this->tenant($request);
        abort_unless(DB::table('invoices')->where('id', $id)->where('tenant_id', $tenant)->exists(), 404);
        return $this->payment($request, $id, true);
    }

    private function payment(Request $request, int $id, bool $pending): array
    {
        $input = $request->validate([
            'amount' => 'required|numeric|min:0.01|max:10000000',
            'method' => $pending ? 'required|in:upi' : 'required|in:cash,upi,bank',
            'utr' => 'nullable|required_if:method,upi,bank|string|regex:/^[A-Za-z0-9-]{6,80}$/',
            'note' => 'nullable|string|max:250', 'request_key' => 'required|uuid',
        ]);
        return DB::transaction(function () use ($request, $id, $input, $pending) {
            $this->billing->lock();
            $invoice = DB::table('invoices')->where('id', $id)->first();
            abort_unless($invoice, 404);
            $existing = DB::table('payments')->where('request_key', $input['request_key'])->first();
            if ($existing) {
                abort_unless((int) $existing->recorded_by === $request->user()->id && (int) $existing->invoice_id === $id, 409);
                return ['id' => $existing->id];
            }
            $this->billing->assessInvoice($invoice, CarbonImmutable::today());
            $amount = BillingMath::paise($input['amount']);
            $totals = $this->billing->totals($id);
            if ($amount > $totals['balance_paise']) {
                $this->billing->fail('amount', 'Payment exceeds the current balance. Refresh the invoice.');
            }
            $utr = empty($input['utr']) ? null : strtoupper($input['utr']);
            if ($utr && DB::table('payments')->where('utr', $utr)->exists()) {
                $this->billing->fail('utr', 'This reference has already been recorded. Contact the owner if needed.');
            }
            $payment = DB::table('payments')->insertGetId([
                'invoice_id' => $id, 'recorded_by' => $request->user()->id, 'amount_paise' => $amount,
                'method' => $input['method'], 'status' => $pending ? 'pending' : 'confirmed',
                'utr' => $utr, 'request_key' => $input['request_key'], 'note' => $input['note'] ?? null,
                'receipt_snapshot' => $pending ? null : app(ResidentOperations::class)->receiptSnapshot($id, $amount),
                'confirmed_at' => $pending ? null : now(), 'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->billing->audit($request->user()->id, $pending ? 'payment_submitted' : 'payment_recorded', 'payment', $payment);
            return ['id' => $payment];
        }, 3);
    }

    public function review(Request $request, int $id): array
    {
        $this->owner($request);
        $input = $request->validate(['decision' => 'required|in:confirmed,rejected', 'note' => 'required|string|max:250']);
        DB::transaction(function () use ($request, $id, $input) {
            $this->billing->lock();
            $payment = DB::table('payments')->where('id', $id)->first();
            abort_unless($payment && in_array($payment->status, ['pending', 'rejected'], true), 409, 'Payment cannot be reviewed in its current state.');
            if ($input['decision'] === 'confirmed') {
                $invoice = DB::table('invoices')->where('id', $payment->invoice_id)->first();
                $this->billing->assessInvoice($invoice, CarbonImmutable::today());
                if ($payment->amount_paise > $this->billing->totals($payment->invoice_id)['balance_paise']) {
                    $this->billing->fail('decision', 'Amount exceeds outstanding balance. Reconcile this transfer before confirmation.');
                }
            }
            DB::table('payments')->where('id', $id)->update(['status' => $input['decision'], 'note' => $input['note'],
                'receipt_snapshot' => $input['decision'] === 'confirmed' ? app(ResidentOperations::class)->receiptSnapshot((int) $payment->invoice_id, (int) $payment->amount_paise) : null,
                'confirmed_at' => $input['decision'] === 'confirmed' ? now() : null, 'updated_at' => now()]);
            $this->billing->audit($request->user()->id, 'payment_'.$input['decision'], 'payment', $id);
        });
        return ['ok' => true];
    }

    public function reverse(Request $request, int $id): array
    {
        $this->owner($request);
        $input = $request->validate(['note' => 'required|string|max:250']);
        DB::transaction(function () use ($request, $id, $input) {
            $this->billing->lock();
            $payment = DB::table('payments')->where('id', $id)->first();
            abort_unless($payment && $payment->status === 'confirmed', 409, 'Only confirmed payments can be reversed.');
            DB::table('payments')->where('id', $id)->update([
                'status' => 'reversed', 'note' => $input['note'], 'updated_at' => now(),
            ]);
            // Do not retroactively rewrite late charges already assessed.
            $this->billing->audit($request->user()->id, 'payment_reversed', 'payment', $id);
        });
        return ['ok' => true];
    }

    public function deposits(Request $request, int $id): array
    {
        $this->owner($request);
        abort_unless(DB::table('tenants')->where('id', $id)->exists(), 404);
        return ['balance_paise' => $this->billing->depositBalance($id),
            'transactions' => DB::table('deposit_transactions')->where('tenant_id', $id)->latest('id')->get()];
    }

    public function deposit(Request $request, int $id): array
    {
        $this->owner($request);
        $input = $request->validate(['kind' => 'required|in:received,refunded,deduction', 'amount' => 'required|numeric|min:0.01|max:10000000', 'note' => 'required|string|max:250', 'request_key' => 'required|uuid']);
        DB::transaction(function () use ($request, $id, $input) {
            $this->billing->lock();
            abort_unless(DB::table('tenants')->where('id', $id)->exists(), 404);
            $existing = DB::table('deposit_transactions')->where('request_key', $input['request_key'])->first();
            if ($existing) {
                abort_unless((int) $existing->tenant_id === $id, 409);
                return;
            }
            $amount = BillingMath::paise($input['amount']);
            if ($input['kind'] !== 'received' && $amount > $this->billing->depositBalance($id)) {
                $this->billing->fail('amount', 'Amount exceeds the deposit actually held.');
            }
            $entry = DB::table('deposit_transactions')->insertGetId([
                'tenant_id' => $id, 'recorded_by' => $request->user()->id, 'kind' => $input['kind'],
                'amount_paise' => $amount, 'note' => $input['note'], 'request_key' => $input['request_key'],
                'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->billing->audit($request->user()->id, 'deposit_'.$input['kind'], 'deposit', $entry);
        });
        return ['ok' => true];
    }

    public function checkout(Request $request, int $id): array
    {
        $this->owner($request);
        $input = $request->validate(['vacant_from' => 'required|date_format:Y-m-d|before_or_equal:today']);
        DB::transaction(function () use ($request, $id, $input) {
            $settings = $this->billing->lock();
            $occupancy = DB::table('occupancies')->where('tenant_id', $id)->lockForUpdate()->first();
            abort_unless($occupancy, 409, 'Resident has already moved out.');
            $stay = DB::table('tenancies')->where('id', $occupancy->tenancy_id)->first();
            if ($input['vacant_from'] < $stay->started_on) {
                $this->billing->fail('vacant_from', 'Choose a date on or after the current check-in date.');
            }
            // Do not silently revise electricity allocations that were already finalized.
            $building = DB::table('beds as b')->join('rooms as r', 'r.id', '=', 'b.room_id')->join('floors as f', 'f.id', '=', 'r.floor_id')->where('b.id', $occupancy->bed_id)->value('f.building_id');
            if (DB::table('electricity_readings')->where('building_id', $building)->where('month', '>=', substr($input['vacant_from'], 0, 7).'-01')->exists()) {
                $this->billing->fail('vacant_from', 'A finalized electricity period overlaps this date. Use a later date.');
            }
            DB::table('tenancies')->where('id', $stay->id)->update(['ended_on' => $input['vacant_from'], 'updated_at' => now()]);
            DB::table('occupancies')->where('id', $occupancy->id)->delete();
            $first = CarbonImmutable::parse($input['vacant_from'])->startOfMonth();
            while ($first <= CarbonImmutable::today()->startOfMonth()) {
                $this->billing->syncRent($id, $first->toDateString(), $settings);
                $first = $first->addMonth();
            }
            $this->billing->audit($request->user()->id, 'moved_out', 'tenant', $id);
        }, 3);
        return ['ok' => true];
    }

    public function electricity(Request $request): array
    {
        $this->owner($request);
        $input = $request->validate(['building_id' => 'required|integer|exists:buildings,id', 'month' => 'required|date_format:Y-m',
            'previous_reading' => 'required|numeric|min:0|max:10000000', 'current_reading' => 'required|numeric|gte:previous_reading|max:10000000',
            'rate' => 'required|numeric|min:0.01|max:1000']);
        abort_if($input['month'] >= now()->format('Y-m'), 422, 'Finalize electricity after the month has ended.');
        return DB::transaction(function () use ($request, $input) {
            $settings = $this->billing->lock();
            $month = $this->month($input['month']);
            $building = (int) $input['building_id'];
            if (DB::table('electricity_readings')->where('building_id', $building)->where('month', $month)->exists()) {
                $this->billing->fail('month', 'Electricity has already been finalized for this building and month.');
            }
            if (DB::table('electricity_readings')->where('building_id', $building)->where('month', '>', $month)->exists()) {
                $this->billing->fail('month', 'Finalize readings in chronological order. A later reading already exists.');
            }
            $previous = DB::table('electricity_readings')->where('building_id', $building)->where('month', '<', $month)->latest('month')->first();
            if ($previous && (float) $previous->current_reading !== (float) $input['previous_reading']) {
                $this->billing->fail('previous_reading', 'Previous reading must match the latest recorded reading.');
            }
            $end = CarbonImmutable::parse($month)->addMonth()->toDateString();
            $stays = DB::table('tenancies as n')->join('beds as b', 'b.id', '=', 'n.bed_id')->join('rooms as r', 'r.id', '=', 'b.room_id')
                ->join('floors as f', 'f.id', '=', 'r.floor_id')->where('f.building_id', $building)
                ->where('n.started_on', '<', $end)->where(fn ($q) => $q->whereNull('n.ended_on')->orWhere('n.ended_on', '>', $month))
                ->select('n.*')->get();
            $weights = [];
            foreach ($stays as $stay) {
                if (DB::table('tenants')->where('id', $stay->tenant_id)->where('billing_starts_on', '>', $month)->exists()) {
                    $this->billing->fail('month', 'This month overlaps a migrated resident’s settled billing history. Add applicable charges separately.');
                }
                $weights[$stay->tenant_id] = ($weights[$stay->tenant_id] ?? 0) + BillingMath::days($stay->started_on, $stay->ended_on, $month);
            }
            $rate = BillingMath::paise($input['rate']);
            $total = (int) round(((float) $input['current_reading'] - (float) $input['previous_reading']) * $rate);
            $shares = BillingMath::split($total, $weights);
            if (!$shares) {
                $this->billing->fail('month', 'No occupied bed-days for this building and month.');
            }
            $reading = DB::table('electricity_readings')->insertGetId([
                'building_id' => $building, 'month' => $month, 'previous_reading' => $input['previous_reading'],
                'current_reading' => $input['current_reading'], 'rate_paise' => $rate, 'total_paise' => $total,
                'created_at' => now(), 'updated_at' => now(),
            ]);
            foreach ($shares as $tenant => $amount) {
                $invoice = $this->billing->syncRent((int) $tenant, $month, $settings);
                $this->billing->item($invoice, 'electricity', 'electricity:'.$reading, 'Electricity · '.$weights[$tenant].' occupied days', $amount);
            }
            $this->billing->audit($request->user()->id, 'electricity_finalized', 'electricity', $reading);
            return ['total_paise' => $total, 'residents' => count($shares)];
        }, 3);
    }
}
