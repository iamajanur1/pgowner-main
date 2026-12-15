<?php

namespace App\Http\Controllers;

use App\Services\Billing;
use App\Services\BillingMath;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

final class BusinessController
{
    public function __construct(private readonly Billing $billing) {}

    private function owner(Request $request): void
    {
        abort_unless($request->user()?->active && $request->user()->role === 'owner', 403);
    }

    public function report(Request $request): array
    {
        $this->owner($request);
        $input = $request->validate(['month' => 'required|date_format:Y-m']);
        $from = $input['month'].'-01';
        $until = \Carbon\CarbonImmutable::parse($from)->addMonth()->toDateString();
        $invoices = DB::table('invoices')->where('month', $from)->pluck('id');
        $billed = (int) DB::table('invoice_items')->whereIn('invoice_id', $invoices)->sum('amount_paise');
        $paidAgainstBills = (int) DB::table('payments')->whereIn('invoice_id', $invoices)->where('status', 'confirmed')->sum('amount_paise');
        $received = (int) DB::table('payments')->where('status', 'confirmed')->where('confirmed_at', '>=', $from)->where('confirmed_at', '<', $until)->sum('amount_paise');
        $expenses = DB::table('expenses as e')->leftJoin('buildings as b', 'b.id', '=', 'e.building_id')->where('spent_on', '>=', $from)->where('spent_on', '<', $until)->select('e.*', 'b.name as building')->latest('spent_on')->get();
        $cost = (int) $expenses->sum('amount_paise');
        $depositRows = DB::table('deposit_transactions')->selectRaw('kind, SUM(amount_paise) AS amount')->groupBy('kind')->pluck('amount', 'kind');
        $deposit = (int) ($depositRows['received'] ?? 0) - (int) ($depositRows['refunded'] ?? 0) - (int) ($depositRows['deduction'] ?? 0);
        $totalBeds = DB::table('beds')->count();
        $occupied = DB::table('occupancies')->count();
        $pending = DB::table('payments')->where('status', 'pending')->count() + DB::table('deposit_payment_claims')->where('status', 'pending')->count();
        return [
            'billed_paise' => $billed, 'paid_against_bills_paise' => $paidAgainstBills,
            'received_paise' => $received, 'expenses_paise' => $cost, 'surplus_paise' => $received - $cost,
            'deposit_held_paise' => $deposit, 'total_beds' => $totalBeds, 'occupied_beds' => $occupied,
            'pending_payments' => $pending, 'expenses' => $expenses,
        ];
    }

    public function expense(Request $request): array
    {
        $this->owner($request);
        $input = $request->validate(['building_id' => 'nullable|integer|exists:buildings,id', 'spent_on' => 'required|date_format:Y-m-d|before_or_equal:today', 'category' => 'required|string|max:60', 'description' => 'required|string|max:200', 'amount' => 'required|numeric|min:0.01|max:10000000', 'request_key' => 'required|uuid']);
        return DB::transaction(function () use ($input, $request) {
            $this->billing->lock();
            $existing = DB::table('expenses')->where('request_key', $input['request_key'])->value('id');
            if ($existing) return ['id' => $existing];
            $id = DB::table('expenses')->insertGetId([
                'building_id' => $input['building_id'] ?? null, 'spent_on' => $input['spent_on'],
                'category' => $input['category'], 'description' => $input['description'], 'amount_paise' => BillingMath::paise($input['amount']),
                'request_key' => $input['request_key'], 'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->billing->audit($request->user()->id, 'expense_recorded', 'expense', $id);
            return ['id' => $id];
        });
    }

    public function listing(Request $request): array
    {
        $this->owner($request);
        return ['listing' => DB::table('property_listing')->where('id', 1)->first(), 'photos' => DB::table('listing_photos')->get(['id', 'path'])];
    }

    public function updateListing(Request $request): array
    {
        $this->owner($request);
        $input = $request->validate(['published' => 'required|boolean', 'headline' => 'required|string|max:140', 'description' => 'nullable|string|max:5000', 'contact' => 'nullable|string|max:100']);
        DB::table('property_listing')->where('id', 1)->update($input + ['updated_at' => now()]);
        return ['ok' => true];
    }

    public function addPhoto(Request $request): array
    {
        $this->owner($request);
        $request->validate(['photo' => 'required|image|mimes:jpeg,jpg,png,webp|max:4096']);
        $path = $request->file('photo')->store('listing', 'local');
        try {
            $id = DB::table('listing_photos')->insertGetId(['path' => $path, 'created_at' => now(), 'updated_at' => now()]);
        } catch (\Throwable $error) {
            Storage::disk('local')->delete($path);
            throw $error;
        }
        return ['id' => $id];
    }

    public function deletePhoto(Request $request, int $id): array
    {
        $this->owner($request);
        $path = DB::table('listing_photos')->where('id', $id)->value('path');
        abort_unless($path, 404);
        DB::table('listing_photos')->where('id', $id)->delete();
        Storage::disk('local')->delete($path);
        return ['ok' => true];
    }

    public function photo(Request $request, int $id)
    {
        abort_unless(($request->user()?->active && $request->user()->role === 'owner') || DB::table('property_listing')->where('id', 1)->value('published'), 404);
        $path = DB::table('listing_photos')->where('id', $id)->value('path');
        abort_unless($path && Storage::disk('local')->exists($path), 404);
        return Storage::disk('local')->response($path);
    }

    public function publicListing(): array
    {
        $listing = DB::table('property_listing')->where('id', 1)->where('published', true)->first(['headline', 'description', 'contact']);
        abort_unless($listing, 404, 'Property listing is not published.');
        $buildings = DB::table('buildings as p')->leftJoin('floors as f', 'f.building_id', '=', 'p.id')->leftJoin('rooms as r', 'r.floor_id', '=', 'f.id')->leftJoin('beds as b', 'b.room_id', '=', 'r.id')->leftJoin('occupancies as o', 'o.bed_id', '=', 'b.id')->groupBy('p.id', 'p.name', 'p.address')->select('p.name', 'p.address')->selectRaw('SUM(CASE WHEN b.id IS NOT NULL AND o.id IS NULL THEN 1 ELSE 0 END) AS available')->get();
        return ['listing' => $listing, 'photos' => DB::table('listing_photos')->pluck('id'), 'buildings' => $buildings, 'branding' => DB::table('business_settings')->where('id', 1)->first(['name', 'logo_path', 'accent'])];
    }

    public function enquiry(Request $request): array
    {
        abort_unless(DB::table('property_listing')->where('id', 1)->value('published'), 404);
        $input = $request->validate(['name' => 'required|string|max:120', 'phone' => 'required|regex:/^[6-9][0-9]{9}$/', 'message' => 'nullable|string|max:1000']);
        return ['id' => DB::table('enquiries')->insertGetId($input + ['status' => 'new', 'created_at' => now(), 'updated_at' => now()])];
    }

    public function enquiries(Request $request): array
    {
        $this->owner($request);
        return ['enquiries' => DB::table('enquiries')->latest('id')->limit(500)->get()];
    }

    public function updateEnquiry(Request $request, int $id): array
    {
        $this->owner($request);
        $input = $request->validate(['status' => 'required|in:new,contacted,visit_scheduled,joined,closed']);
        abort_unless(DB::table('enquiries')->where('id', $id)->exists(), 404);
        DB::table('enquiries')->where('id', $id)->update($input + ['updated_at' => now()]);
        return ['ok' => true];
    }

    public function attention(Request $request): array
    {
        $this->owner($request);
        $paid = DB::table('payments')->where('status', 'confirmed')->selectRaw('invoice_id, SUM(amount_paise) AS paid')->groupBy('invoice_id');
        $charges = DB::table('invoice_items')->selectRaw('invoice_id, SUM(amount_paise) AS billed')->groupBy('invoice_id');
        $overdue = DB::table('invoices as i')->joinSub($charges, 'c', 'c.invoice_id', '=', 'i.id')->leftJoinSub($paid, 'p', 'p.invoice_id', '=', 'i.id')->where('i.due_on', '<', now()->toDateString())->whereRaw('c.billed > COALESCE(p.paid, 0)')->count();
        return ['overdue' => $overdue, 'enquiries' => DB::table('enquiries')->where('status', 'new')->count(), 'payments' => DB::table('payments')->where('status', 'pending')->count() + DB::table('deposit_payment_claims')->where('status', 'pending')->count(), 'moveout' => DB::table('moveout_notices')->where('status', 'pending')->count()];
    }
}
