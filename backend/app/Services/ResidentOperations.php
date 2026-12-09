<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

final class ResidentOperations
{
    public function tenantId(User $user): int
    {
        abort_unless($user->role === 'tenant' && !$user->must_change_pin, 403);
        $id = DB::table('tenants')->where('user_id', $user->id)->value('id');
        abort_unless($id, 404);
        return (int) $id;
    }

    public function occupancy(int $tenant): ?object
    {
        return DB::table('occupancies as o')
            ->join('beds as b', 'b.id', '=', 'o.bed_id')
            ->join('rooms as r', 'r.id', '=', 'b.room_id')
            ->join('floors as f', 'f.id', '=', 'r.floor_id')
            ->join('buildings as p', 'p.id', '=', 'f.building_id')
            ->where('o.tenant_id', $tenant)
            ->select('o.tenant_id', 'p.id as building_id', 'p.name as building', 'f.name as floor', 'r.name as room', 'b.name as bed')
            ->first();
    }

    public function complaints(User $user): Builder
    {
        $query = DB::table('complaints as c')
            ->join('tenants as t', 't.id', '=', 'c.tenant_id')
            ->join('users as u', 'u.id', '=', 't.user_id')
            ->select('c.id', 'c.tenant_id', 'c.building_id', 'c.location', 'c.category', 'c.priority', 'c.status', 'c.title', 'c.description', 'c.response', 'c.created_at', 'c.updated_at', 'u.name as tenant_name')
            ->selectRaw('CASE WHEN c.photo_path IS NULL THEN 0 ELSE 1 END AS has_photo');
        if ($user->role === 'tenant') {
            $query->where('c.tenant_id', $this->tenantId($user));
        } elseif ($user->role === 'manager') {
            abort_unless($user->building_id, 403);
            $query->where('c.building_id', $user->building_id);
        } else {
            abort_unless($user->role === 'owner', 403);
        }
        return $query;
    }

    public function receiptSnapshot(int $invoice, int $payment): string
    {
        $items = DB::table('invoice_items')->where('invoice_id', $invoice)
            ->orderBy('id')->get(['id', 'kind', 'description', 'amount_paise']);
        $total = (int) $items->sum('amount_paise');
        $before = (int) DB::table('payments')->where('invoice_id', $invoice)
            ->where('status', 'confirmed')->sum('amount_paise');
        return json_encode([
            'items' => $items, 'total_paise' => $total,
            'previous_paid_paise' => $before,
            'remaining_paise' => max(0, $total - $before - $payment),
        ], JSON_THROW_ON_ERROR);
    }
}
