<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\Billing;
use App\Services\BillingMath;
use App\Services\ResidentOperations;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

final class OperationsController
{
    public function __construct(
        private readonly ResidentOperations $residents,
        private readonly Billing $billing,
    ) {}

    private function actor(Request $request): User
    {
        $user = $request->user();
        abort_unless($user && $user->active && !$user->must_change_pin, 403);
        return $user;
    }

    private function owner(Request $request): User
    {
        $user = $this->actor($request);
        abort_unless($user->role === 'owner', 403);
        return $user;
    }

    private function staff(Request $request): User
    {
        $user = $this->actor($request);
        abort_unless($user->role === 'owner' || ($user->role === 'manager' && $user->building_id), 403);
        return $user;
    }

    public function complaints(Request $request): array
    {
        $user = $this->actor($request);
        $rows = $this->residents->complaints($user)
            ->orderByRaw("CASE WHEN c.status IN ('open','in_progress') THEN 0 ELSE 1 END")
            ->orderByRaw("CASE c.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END")
            ->orderByDesc('c.id')->get();
        return ['complaints' => $rows];
    }

    public function raise(Request $request): array
    {
        $user = $this->actor($request);
        $tenant = $this->residents->tenantId($user);
        $input = $request->validate([
            'category' => 'required|in:water,electricity,internet,cleaning,food,security,maintenance,other',
            'priority' => 'required|in:low,normal,high,urgent',
            'title' => 'required|string|max:140', 'description' => 'required|string|max:2000',
            'photo' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:4096',
        ]);
        $path = $request->file('photo')?->store('complaints', 'local');
        try {
            $id = DB::transaction(function () use ($tenant, $input, $path, $user) {
                $this->billing->lock();
                $location = $this->residents->occupancy($tenant);
                abort_unless($location, 409, 'You do not have an active room assignment.');
                $id = DB::table('complaints')->insertGetId([
                    'tenant_id' => $tenant, 'building_id' => $location->building_id,
                    'location' => implode(' / ', [$location->building, $location->floor, 'Room '.$location->room, $location->bed]),
                    'category' => $input['category'], 'priority' => $input['priority'],
                    'title' => $input['title'], 'description' => $input['description'],
                    'photo_path' => $path, 'status' => 'open', 'created_at' => now(), 'updated_at' => now(),
                ]);
                $this->billing->audit($user->id, 'complaint_raised', 'complaint', $id);
                return $id;
            });
        } catch (\Throwable $error) {
            if ($path) Storage::disk('local')->delete($path);
            throw $error;
        }
        return ['id' => $id];
    }

    public function updateComplaint(Request $request, int $id): array
    {
        $user = $this->staff($request);
        $input = $request->validate([
            'status' => 'required|in:open,in_progress,resolved,closed',
            'priority' => 'required|in:low,normal,high,urgent',
            'message' => 'required|string|max:2000',
        ]);
        DB::transaction(function () use ($user, $input, $id) {
            $row = $this->residents->complaints($user)->where('c.id', $id)->first();
            abort_unless($row, 404);
            DB::table('complaints')->where('id', $id)->update([
                'status' => $input['status'], 'priority' => $input['priority'],
                'response' => $input['message'], 'updated_at' => now(),
            ]);
            DB::table('complaint_updates')->insert([
                'complaint_id' => $id, 'user_id' => $user->id, 'status' => $input['status'],
                'message' => $input['message'], 'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->billing->audit($user->id, 'complaint_updated', 'complaint', $id);
        });
        return ['ok' => true];
    }

    public function complaintHistory(Request $request, int $id): array
    {
        abort_unless($this->residents->complaints($this->actor($request))->where('c.id', $id)->exists(), 404);
        return ['updates' => DB::table('complaint_updates')->where('complaint_id', $id)->orderBy('id')->get(['status', 'message', 'created_at'])];
    }

    public function complaintPhoto(Request $request, int $id)
    {
        abort_unless($this->residents->complaints($this->actor($request))->where('c.id', $id)->exists(), 404);
        $path = DB::table('complaints')->where('id', $id)->value('photo_path');
        abort_unless($path && Storage::disk('local')->exists($path), 404);
        return Storage::disk('local')->response($path);
    }

    public function charges(Request $request): array
    {
        $user = $this->actor($request);
        $query = DB::table('scheduled_charges as c')->join('tenants as t', 't.id', '=', 'c.tenant_id')
            ->join('users as u', 'u.id', '=', 't.user_id')->select('c.*', 'u.name as tenant_name');
        if ($user->role === 'tenant') {
            $query->where('c.tenant_id', $this->residents->tenantId($user));
        } else {
            $this->owner($request);
        }
        return ['charges' => $query->whereNull('c.invoice_id')->orderBy('c.month')->get()];
    }

    public function scheduleCharge(Request $request): array
    {
        $user = $this->owner($request);
        $input = $request->validate([
            'tenant_id' => 'required|integer|exists:tenants,id', 'complaint_id' => 'nullable|integer|exists:complaints,id',
            'month' => 'required|date_format:Y-m', 'description' => 'required|string|max:160',
            'amount' => 'required|numeric|min:0.01|max:1000000', 'request_key' => 'required|uuid',
        ]);
        $month = $input['month'].'-01';
        abort_if($month <= now()->startOfMonth()->toDateString(), 422, 'Select a future billing month.');
        return DB::transaction(function () use ($user, $input, $month) {
            $this->billing->lock();
            $existing = DB::table('scheduled_charges')->where('request_key', $input['request_key'])->first();
            if ($existing) {
                abort_unless((int) $existing->tenant_id === (int) $input['tenant_id'], 409);
                return ['id' => $existing->id];
            }
            $tenant = DB::table('tenants')->where('id', $input['tenant_id'])->first();
            abort_if($tenant->billing_starts_on && $month < $tenant->billing_starts_on, 422, 'Charge cannot precede the resident billing start.');
            if (!empty($input['complaint_id'])) {
                abort_unless(DB::table('complaints')->where('id', $input['complaint_id'])->where('tenant_id', $tenant->id)->exists(), 422);
            }
            $id = DB::table('scheduled_charges')->insertGetId([
                'tenant_id' => $tenant->id, 'complaint_id' => $input['complaint_id'] ?? null,
                'created_by' => $user->id, 'month' => $month, 'description' => $input['description'],
                'amount_paise' => BillingMath::paise($input['amount']), 'request_key' => $input['request_key'],
                'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->billing->audit($user->id, 'charge_scheduled', 'scheduled_charge', $id);
            return ['id' => $id];
        });
    }

    public function cancelCharge(Request $request, int $id): array
    {
        $user = $this->owner($request);
        DB::transaction(function () use ($id, $user) {
            $this->billing->lock();
            abort_unless(DB::table('scheduled_charges')->where('id', $id)->whereNull('invoice_id')->delete(), 409, 'Only unbilled charges can be cancelled.');
            $this->billing->audit($user->id, 'scheduled_charge_cancelled', 'scheduled_charge', $id);
        });
        return ['ok' => true];
    }

    public function notices(Request $request): array
    {
        $user = $this->actor($request);
        $query = DB::table('notices');
        if ($user->role !== 'owner') {
            $building = $user->role === 'manager' ? $user->building_id : $this->residents->occupancy($this->residents->tenantId($user))?->building_id;
            $query->where(fn ($q) => $q->whereNull('building_id')->orWhere('building_id', $building));
        }
        return ['notices' => $query->latest('id')->limit(100)->get()];
    }

    public function publishNotice(Request $request): array
    {
        $user = $this->staff($request);
        $input = $request->validate(['building_id' => 'nullable|integer|exists:buildings,id', 'title' => 'required|string|max:140', 'body' => 'required|string|max:3000']);
        $building = $user->role === 'manager' ? $user->building_id : ($input['building_id'] ?? null);
        $id = DB::table('notices')->insertGetId(['building_id' => $building, 'title' => $input['title'], 'body' => $input['body'], 'created_at' => now(), 'updated_at' => now()]);
        return ['id' => $id];
    }

    public function meals(Request $request): array
    {
        $user = $this->actor($request);
        $input = $request->validate(['day' => 'nullable|date_format:Y-m-d']);
        $day = $input['day'] ?? now()->toDateString();
        $enabled = (bool) DB::table('business_settings')->where('id', 1)->value('food_enabled');
        $menu = DB::table('meal_menus')->orderBy('weekday')->get();
        $counts = [];
        $skips = [];
        if ($user->role === 'tenant') {
            $tenant = $this->residents->tenantId($user);
            $skips = DB::table('meal_skips')->where('tenant_id', $tenant)->where('day', $day)->pluck('meal');
        } else {
            $this->staff($request);
            $active = DB::table('tenancies as n')->join('beds as b', 'b.id', '=', 'n.bed_id')->join('rooms as r', 'r.id', '=', 'b.room_id')->join('floors as f', 'f.id', '=', 'r.floor_id')
                ->where('n.started_on', '<=', $day)->where(fn ($q) => $q->whereNull('n.ended_on')->orWhere('n.ended_on', '>', $day))
                ->when($user->role === 'manager', fn ($q) => $q->where('f.building_id', $user->building_id))->distinct()->pluck('n.tenant_id');
            foreach (['breakfast', 'lunch', 'dinner'] as $meal) {
                $count = DB::table('meal_skips')->where('day', $day)->where('meal', $meal)->whereIn('tenant_id', $active)->count();
                $counts[$meal] = max(0, $active->count() - $count);
            }
        }
        return compact('enabled', 'menu', 'day', 'counts', 'skips');
    }

    public function saveMenu(Request $request): array
    {
        $this->owner($request);
        $input = $request->validate(['weekday' => 'required|integer|min:1|max:7', 'meal' => 'required|in:breakfast,lunch,dinner', 'menu' => 'required|string|max:250']);
        DB::table('meal_menus')->updateOrInsert(['weekday' => $input['weekday'], 'meal' => $input['meal']], ['menu' => $input['menu'], 'created_at' => now(), 'updated_at' => now()]);
        return ['ok' => true];
    }

    public function skipMeal(Request $request): array
    {
        $tenant = $this->residents->tenantId($this->actor($request));
        abort_unless(DB::table('business_settings')->where('id', 1)->value('food_enabled'), 409, 'Food service is disabled.');
        abort_unless($this->residents->occupancy($tenant), 409);
        $input = $request->validate(['day' => 'required|date_format:Y-m-d|after_or_equal:tomorrow', 'meal' => 'required|in:breakfast,lunch,dinner', 'skip' => 'required|boolean']);
        abort_if($input['day'] > now()->addDays(30)->toDateString(), 422, 'Choose a date within 30 days.');
        $key = ['tenant_id' => $tenant, 'day' => $input['day'], 'meal' => $input['meal']];
        if ($input['skip']) {
            DB::table('meal_skips')->upsert([$key + ['created_at' => now(), 'updated_at' => now()]], ['tenant_id', 'day', 'meal'], ['updated_at']);
        } else {
            DB::table('meal_skips')->where($key)->delete();
        }
        return ['ok' => true];
    }

    public function moveoutNotices(Request $request): array
    {
        $user = $this->actor($request);
        $query = DB::table('moveout_notices as m')->join('tenants as t', 't.id', '=', 'm.tenant_id')->join('users as u', 'u.id', '=', 't.user_id')->select('m.*', 'u.name as tenant_name');
        if ($user->role === 'tenant') {
            $query->where('m.tenant_id', $this->residents->tenantId($user));
        } else {
            $this->owner($request);
        }
        return ['notices' => $query->latest('m.id')->get()];
    }

    public function giveNotice(Request $request): array
    {
        $tenant = $this->residents->tenantId($this->actor($request));
        $input = $request->validate(['last_day' => 'required|date_format:Y-m-d|after_or_equal:today', 'note' => 'nullable|string|max:500']);
        return DB::transaction(function () use ($tenant, $input) {
            $this->billing->lock();
            abort_unless($this->residents->occupancy($tenant), 409);
            abort_if(DB::table('moveout_notices')->where('tenant_id', $tenant)->where('status', 'pending')->exists(), 409, 'An existing notice is awaiting review.');
            return ['id' => DB::table('moveout_notices')->insertGetId(['tenant_id' => $tenant, 'last_day' => $input['last_day'], 'note' => $input['note'] ?? null, 'status' => 'pending', 'created_at' => now(), 'updated_at' => now()])];
        });
    }

    public function reviewNotice(Request $request, int $id): array
    {
        $this->owner($request);
        $input = $request->validate(['status' => 'required|in:accepted,rejected']);
        abort_unless(DB::table('moveout_notices')->where('id', $id)->where('status', 'pending')->update(['status' => $input['status'], 'updated_at' => now()]), 409);
        return ['ok' => true];
    }
}
