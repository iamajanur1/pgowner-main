<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ProductionController
{
    private function owner(Request $request): void
    {
        abort_unless($request->user()?->active && $request->user()->role === 'owner', 403);
    }

    public function manifest()
    {
        $settings = DB::table('business_settings')->where('id', 1)->first();
        $name = trim((string) ($settings?->name ?? 'PG Manager')) ?: 'PG Manager';
        $accent = (string) ($settings?->accent ?? '#0f766e');
        if (!preg_match('/^#[0-9a-fA-F]{6}$/', $accent)) {
            $accent = '#0f766e';
        }

        $icons = [
            ['src' => '/icons/pg-192.png', 'sizes' => '192x192', 'type' => 'image/png', 'purpose' => 'any'],
            ['src' => '/icons/pg-512.png', 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'any'],
            ['src' => '/icons/pg-maskable-512.png', 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'maskable'],
        ];

        // Only advertise supported, square, public brand images. Keep default icons as fallbacks.
        if ($settings?->logo_path && str_starts_with($settings->logo_path, '/branding/logos/')) {
            $size = @getimagesize(public_path(ltrim($settings->logo_path, '/')));
            if ($size && $size[0] === $size[1] && $size[0] >= 192
                && in_array($size['mime'], ['image/png', 'image/jpeg', 'image/webp'], true)) {
                array_unshift($icons, [
                    'src' => $settings->logo_path,
                    'sizes' => $size[0].'x'.$size[1],
                    'type' => $size['mime'],
                    'purpose' => 'any',
                ]);
            }
        }

        return response()->json([
            'id' => '/',
            'start_url' => '/',
            'scope' => '/',
            'display' => 'standalone',
            'name' => $name,
            'short_name' => mb_substr($name, 0, 24),
            'description' => 'Property, rent and resident services.',
            'lang' => 'en-IN',
            'theme_color' => $accent,
            'background_color' => '#f4f7f8',
            'prefer_related_applications' => false,
            'icons' => $icons,
        ])->header('Content-Type', 'application/manifest+json')
            ->header('Cache-Control', 'no-cache');
    }

    public function bulkBeds(Request $request): array
    {
        $this->owner($request);
        $values = $request->validate([
            'room_id' => 'required|integer|exists:rooms,id',
            'prefix' => 'required|string|max:60',
            'first_number' => 'required|integer|min:1|max:9999',
            'count' => 'required|integer|min:1|max:50',
            'monthly_rent' => 'required|numeric|min:0|max:999999999.99',
        ]);
        return DB::transaction(function () use ($request, $values) {
            $room = DB::table('rooms')->where('id', $values['room_id'])->lockForUpdate()->first();
            abort_unless($room, 404);
            $names = [];
            for ($index = 0; $index < $values['count']; $index++) {
                $names[] = trim($values['prefix']).' '.($values['first_number'] + $index);
            }
            if (DB::table('beds')->where('room_id', $room->id)->whereIn('name', $names)->exists()) {
                throw ValidationException::withMessages(['prefix' => 'One or more bed names already exist. No beds were added.']);
            }
            $rows = array_map(fn ($name) => [
                'room_id' => $room->id, 'name' => $name, 'monthly_rent' => $values['monthly_rent'],
                'created_at' => now(), 'updated_at' => now(),
            ], $names);
            DB::table('beds')->insert($rows);
            DB::table('audit_logs')->insert([
                'user_id' => $request->user()->id, 'action' => 'bulk_beds_created', 'entity' => 'room',
                'entity_id' => $room->id, 'created_at' => now(), 'updated_at' => now(),
            ]);
            return ['created' => count($rows)];
        });
    }

    public function attention(Request $request): array
    {
        $this->owner($request);
        $rows = DB::table('tenants as t')->join('users as u', 'u.id', '=', 't.user_id')
            ->join('occupancies as o', 'o.tenant_id', '=', 't.id')
            ->leftJoin('resident_documents as d', function ($join) {
                $join->on('d.tenant_id', '=', 't.id')->where('d.kind', '=', 'identity');
            })->select('t.id', 'u.name', 't.address', 't.emergency_name', 't.emergency_phone', 't.profile_due_on', 't.created_at', 'd.status as identity_status')->get();
        $pending = $rows->filter(fn ($row) => blank($row->address) || blank($row->emergency_name) || blank($row->emergency_phone) || !in_array($row->identity_status, ['submitted', 'verified', 'external_received'], true));
        return ['pending' => $pending->count(), 'overdue' => $pending->filter(fn ($row) => ($row->profile_due_on ?? \Illuminate\Support\Carbon::parse($row->created_at)->addDays(7)->toDateString()) < now()->toDateString())->count()];
    }
}
