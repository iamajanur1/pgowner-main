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

    private function data(?int $tenant, ?string $month = null, bool $pendingOnly = false): array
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
        if ($pendingOnly) {
            $query->whereExists(fn ($q) => $q->selectRaw('1')->from('payments as p')->whereColumn('p.invoice_id', 'i.id')->where('p.status', 'pending'));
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
        return ['invoices' => $rows, 'payment_demo' => config('software_support.mode') === 'demo' || (bool) config('pg.public_demo'),
            'pending_count' => $tenant === null ? DB::table('payments')->where('status', 'pending')->count() + DB::table('deposit_payment_claims')->where('status', 'pending')->count() : $payments->flatten(1)->where('status', 'pending')->count(),
            'deposit_claims' => $tenant === null && $pendingOnly ? DB::table('deposit_payment_claims as c')->join('tenants as t', 't.id', '=', 'c.tenant_id')->join('users as u', 'u.id', '=', 't.user_id')->where('c.status', 'pending')->orderBy('c.id')->get(['c.id','c.tenant_id','c.amount_paise','c.method','c.utr','c.status','u.name as tenant_name']) : [],
            'upi_id' => $settings->upi_id, 'business_name' => $settings->name,
            'late_daily_paise' => $settings->late_daily_paise, 'late_cap_paise' => $settings->late_cap_paise,
            'late_grace_days' => $settings->late_grace_days];
    }

    public function index(Request $request): array
    {
        $this->owner($request);
        $input = $request->validate(['pending' => 'sometimes|boolean', 'month' => ($request->boolean('pending') ? 'nullable' : 'required').'|date_format:Y-m']);
        return $request->boolean('pending') ? $this->data(null, null, true) : $this->data(null, $this->month($input['month']));
    }

    public function tenantIndex(Request $request): array
    {
        $tenant = $this->tenant($request);
        abort_unless($tenant, 404);
        return $this->data($tenant) + ['deposit' => $this->depositSummary($tenant)];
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
            'method' => $pending ? 'required|in:upi,cash' : 'required|in:cash,upi,bank',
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
            if ($amount <= 0) $this->billing->fail('amount', 'Enter a positive amount.');
            $totals = $this->billing->totals($id);
            if ($amount > $totals['balance_paise']) {
                $this->billing->fail('amount', 'Payment exceeds the current balance. Refresh the invoice.');
            }
            // Resolve a claimed payment before recording another against the same bill.
            if (DB::table('payments')->where('invoice_id', $id)->where('status', 'pending')->exists()) {
                $this->billing->fail('amount', 'A payment is awaiting verification. Review it before recording another.');
            }
            $utr = $input['method'] === 'cash' || empty($input['utr']) ? null : strtoupper($input['utr']);
            if ($utr && (DB::table('payments')->where('utr', $utr)->exists() || DB::table('deposit_payment_claims')->where('utr', $utr)->exists() || DB::table('deposit_transactions')->where('utr', $utr)->exists())) {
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
        $input = $request->validate(['decision' => 'required|in:confirmed,rejected', 'note' => 'nullable|required_if:decision,rejected|string|max:250']);
        DB::transaction(function () use ($request, $id, $input) {
            $this->billing->lock();
            $payment = DB::table('payments')->where('id', $id)->first();
            abort_unless($payment && $payment->status === 'pending', 409, 'Payment cannot be reviewed in its current state.');
            if ($input['decision'] === 'confirmed') {
                $invoice = DB::table('invoices')->where('id', $payment->invoice_id)->first();
                $this->billing->assessInvoice($invoice, CarbonImmutable::today());
                if ($payment->amount_paise > $this->billing->totals($payment->invoice_id)['balance_paise']) {
                    $this->billing->fail('decision', 'Amount exceeds outstanding balance. Reconcile this transfer before confirmation.');
                }
            }
            DB::table('payments')->where('id', $id)->update(['status' => $input['decision'], 'note' => $input['note'] ?? 'Verified by owner against actual receipt of funds',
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

    private function depositSummary(int $id): array
    {
        $stay = DB::table('tenancies')->where('tenant_id', $id)->latest('id')->first();
        $transactions = DB::table('deposit_transactions')->where('tenant_id', $id)->latest('id')->get();
        $agreed = BillingMath::paise($stay->agreed_deposit ?? 0);
        $received = (int) $transactions->where('kind', 'received')->sum('amount_paise');
        $held = $this->billing->depositBalance($id);
        $active = DB::table('occupancies')->where('tenant_id', $id)->exists();
        return [
            'tenant_id' => $id, 'resident_name' => DB::table('tenants as t')->join('users as u', 'u.id', '=', 't.user_id')->where('t.id', $id)->value('u.name'), 'agreed_paise' => $agreed, 'received_paise' => $received,
            'business_name' => DB::table('business_settings')->where('id', 1)->value('name'),
            'payment_demo' => config('software_support.mode') === 'demo' || (bool) config('pg.public_demo'),
            'pending_paise' => $active ? max(0, $agreed - $received) : 0,
            'balance_paise' => $held, 'active' => $active,
            'refunded_paise' => (int) $transactions->where('kind', 'refunded')->sum('amount_paise'),
            'deducted_paise' => (int) $transactions->where('kind', 'deduction')->sum('amount_paise'),
            'claims' => DB::table('deposit_payment_claims')->where('tenant_id', $id)->latest('id')->get(['id','amount_paise','method','status','utr','review_note']),
            'upi_id' => DB::table('business_settings')->where('id', 1)->value('upi_id'),
            'transactions' => $transactions->map(fn ($row) => [
                'id' => $row->id, 'kind' => $row->kind, 'amount_paise' => $row->amount_paise,
                'note' => $row->note, 'created_at' => $row->created_at, 'method' => $row->method, 'utr' => $row->utr,
            ])->values(),
        ];
    }

    public function deposits(Request $request, int $id): array
    {
        $this->owner($request);
        abort_unless(DB::table('tenants')->where('id', $id)->exists(), 404);
        return $this->depositSummary($id);
    }

    public function deposit(Request $request, int $id): array
    {
        $this->owner($request);
        $input = $request->validate(['kind' => 'required|in:received,refunded,deduction,revise', 'amount' => 'required|numeric|min:0|max:10000000', 'note' => 'required|string|max:250', 'request_key' => 'required|uuid', 'method' => 'nullable|in:upi,cash,bank', 'utr' => 'nullable|required_if:method,upi,bank|string|regex:/^[A-Za-z0-9-]{6,80}$/']);
        DB::transaction(function () use ($request, $id, $input) {
            $this->billing->lock();
            abort_unless(DB::table('tenants')->where('id', $id)->exists(), 404);
            $existing = DB::table('deposit_transactions')->where('request_key', $input['request_key'])->first();
            if ($existing) {
                abort_unless((int) $existing->tenant_id === $id, 409);
                return;
            }
            $amount = BillingMath::paise($input['amount']);
            if (DB::table('deposit_payment_claims')->where('request_key', $input['request_key'])->exists()) abort(409, 'Request already recorded.');
            $summary = $this->depositSummary($id);
            if (in_array($input['kind'], ['received','revise'], true) && $summary['claims']->contains('status', 'pending')) {
                $this->billing->fail('amount', 'Review the pending deposit claim first.');
            }
            if ($input['kind'] === 'revise') {
                abort_unless($summary['active'], 409, 'Only an active stay can be revised.');
                $stay = DB::table('tenancies')->where('tenant_id', $id)->latest('id')->first();
                // A revision changes the obligation, never the actual money held.
                DB::table('tenancies')->where('id', $stay->id)->update(['agreed_deposit' => number_format($amount / 100, 2, '.', ''), 'updated_at' => now()]);
                $this->billing->audit($request->user()->id, 'deposit_agreement_revised', 'tenant', $id);
                // Record the agreement change separately from cash flows; zero-valued entry preserves the reason and idempotency.
                DB::table('deposit_transactions')->insert([
                    'tenant_id' => $id, 'recorded_by' => $request->user()->id, 'kind' => 'revision', 'amount_paise' => 0,
                    'note' => substr('Agreed: '.number_format($summary['agreed_paise']/100, 2, '.', '').' → '.number_format($amount/100, 2, '.', '').' · '.$input['note'], 0, 250),
                    'request_key' => $input['request_key'], 'created_at' => now(), 'updated_at' => now(),
                ]);
                return;
            }
            if ($amount <= 0) $this->billing->fail('amount', 'Enter a positive amount.');
            if ($input['kind'] === 'received' && (!$summary['active'] || $amount > $summary['pending_paise'])) {
                $this->billing->fail('amount', 'Deposit exceeds the agreed amount remaining. Revise the agreement explicitly if necessary.');
            }
            if ($input['kind'] !== 'received' && $amount > $summary['balance_paise']) {
                $this->billing->fail('amount', 'Amount exceeds the deposit actually held.');
            }
            $method = $input['kind'] === 'received' ? ($input['method'] ?? null) : null;
            $utr = in_array($method, ['upi','bank'], true) ? strtoupper($input['utr']) : null;
            if ($utr && (DB::table('payments')->where('utr', $utr)->exists() || DB::table('deposit_payment_claims')->where('utr', $utr)->exists() || DB::table('deposit_transactions')->where('utr', $utr)->exists())) $this->billing->fail('utr', 'This reference has already been recorded.');
            $entry = DB::table('deposit_transactions')->insertGetId([
                'method' => $method, 'utr' => $utr,
                'tenant_id' => $id, 'recorded_by' => $request->user()->id, 'kind' => $input['kind'],
                'amount_paise' => $amount, 'note' => $input['note'], 'request_key' => $input['request_key'],
                'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->billing->audit($request->user()->id, 'deposit_'.$input['kind'], 'deposit', $entry);
        });
        return ['ok' => true];
    }

    public function submitDeposit(Request $request): array
    {
        $tenant = $this->tenant($request);
        abort_unless($tenant, 404);
        $input = $request->validate(['amount' => 'required|numeric|min:0.01|max:10000000', 'method' => 'required|in:upi,cash', 'utr' => 'nullable|required_if:method,upi|string|regex:/^[A-Za-z0-9-]{6,80}$/', 'request_key' => 'required|uuid']);
        return DB::transaction(function () use ($tenant, $input, $request) {
            $this->billing->lock();
            $existing = DB::table('deposit_payment_claims')->where('request_key', $input['request_key'])->first();
            if ($existing) {
                abort_unless((int) $existing->tenant_id === $tenant, 409);
                return ['id' => $existing->id];
            }
            if (DB::table('deposit_transactions')->where('request_key', $input['request_key'])->exists()) abort(409, 'Request already recorded.');
            $summary = $this->depositSummary($tenant);
            $amount = BillingMath::paise($input['amount']);
            if (!$summary['active'] || $amount <= 0 || $amount > $summary['pending_paise']) $this->billing->fail('amount', 'Deposit exceeds the remaining agreed amount.');
            if ($summary['claims']->contains('status', 'pending')) $this->billing->fail('amount', 'A deposit payment is already awaiting verification.');
            $utr = $input['method'] === 'upi' ? strtoupper($input['utr']) : null;
            if ($utr && (DB::table('payments')->where('utr', $utr)->exists() || DB::table('deposit_payment_claims')->where('utr', $utr)->exists() || DB::table('deposit_transactions')->where('utr', $utr)->exists())) $this->billing->fail('utr', 'This transaction reference has already been recorded.');
            $id = DB::table('deposit_payment_claims')->insertGetId([
                'tenant_id' => $tenant, 'recorded_by' => $request->user()->id, 'amount_paise' => $amount,
                'method' => $input['method'], 'utr' => $utr, 'status' => 'pending', 'request_key' => $input['request_key'],
                'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->billing->audit($request->user()->id, 'deposit_claim_submitted', 'deposit_claim', $id);
            return ['id' => $id];
        }, 3);
    }

    public function reviewDeposit(Request $request, int $id): array
    {
        $this->owner($request);
        $input = $request->validate(['decision' => 'required|in:confirmed,rejected', 'note' => 'nullable|required_if:decision,rejected|string|max:200']);
        return DB::transaction(function () use ($request, $id, $input) {
            $this->billing->lock();
            $claim = DB::table('deposit_payment_claims')->where('id', $id)->first();
            abort_unless($claim && $claim->status === 'pending', 409, 'Claim already reviewed.');
            $entry = null;
            if ($input['decision'] === 'confirmed') {
                $summary = $this->depositSummary((int) $claim->tenant_id);
                // A former resident can have paid before checkout; reconcile manually rather than accepting a stale claim.
                if (!$summary['active'] || $claim->amount_paise > $summary['pending_paise']) $this->billing->fail('decision', 'The deposit obligation changed. Reconcile before confirmation.');
                $entry = DB::table('deposit_transactions')->insertGetId([
                    'tenant_id' => $claim->tenant_id, 'recorded_by' => $request->user()->id, 'kind' => 'received',
                    'method' => $claim->method, 'utr' => $claim->utr,
                    'amount_paise' => $claim->amount_paise, 'note' => strtoupper($claim->method).($claim->utr ? ' · '.$claim->utr : '').' · Verified by owner',
                    'request_key' => $claim->request_key, 'created_at' => now(), 'updated_at' => now(),
                ]);
            }
            DB::table('deposit_payment_claims')->where('id', $id)->update(['status' => $input['decision'], 'review_note' => $input['note'] ?? null, 'deposit_transaction_id' => $entry, 'updated_at' => now()]);
            $this->billing->audit($request->user()->id, 'deposit_claim_'.$input['decision'], 'deposit_claim', $id);
            return ['ok' => true];
        }, 3);
    }

    public function checkout(Request $request, int $id): array
    {
        $this->owner($request);
        $input = $request->validate(['vacant_from' => 'required|date_format:Y-m-d|before_or_equal:today']);
        DB::transaction(function () use ($request, $id, $input) {
            $settings = $this->billing->lock();
            abort_if(DB::table('deposit_payment_claims')->where('tenant_id', $id)->where('status', 'pending')->exists(), 409, 'Review the pending deposit payment before checkout.');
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
