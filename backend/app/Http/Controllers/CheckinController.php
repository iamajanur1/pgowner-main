<?php

namespace App\Http\Controllers;

use App\Services\Billing;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

final class CheckinController
{
    public function __construct(private readonly Billing $billing) {}

    private function owner(Request $request): void
    {
        abort_unless($request->user()?->active && $request->user()->role === 'owner', 403);
    }

    private function available(string $token, bool $lock = false): object
    {
        $query = DB::table('checkin_links')->where('token_hash', hash('sha256', $token))
            ->whereNull('used_at')->where('expires_at', '>', now());
        if ($lock) $query->lockForUpdate();
        $link = $query->first();
        abort_unless($link, 404, 'This check-in link is expired or already used.');
        return $link;
    }

    public function createLink(Request $request): array
    {
        $this->owner($request);
        $input = $request->validate(['agreement_text' => 'nullable|string|max:20000']);
        $token = Str::random(64);
        DB::table('checkin_links')->insert([
            'token_hash' => hash('sha256', $token), 'created_by' => $request->user()->id,
            'expires_at' => now()->addHours(48), 'agreement_text' => $input['agreement_text'] ?? null,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        return ['path' => '/check-in/'.$token, 'expires_in_hours' => 48];
    }

    public function form(string $token): array
    {
        $link = $this->available($token);
        return ['agreement_text' => $link->agreement_text, 'business_name' => DB::table('business_settings')->where('id', 1)->value('name')];
    }

    public function submit(Request $request, string $token): array
    {
        $this->available($token);
        $input = $request->validate([
            'name' => 'required|string|max:120', 'phone' => 'required|regex:/^[6-9][0-9]{9}$/',
            'emergency_phone' => 'nullable|string|max:20', 'address' => 'nullable|string|max:1000',
            'identity' => 'nullable|file|mimes:pdf,jpg,jpeg,png,webp|max:4096',
            'selfie' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:4096',
            'consent' => 'accepted', 'accepted_name' => 'nullable|string|max:120',
            'agreement_accepted' => 'nullable|accepted',
        ]);
        $paths = [];
        try {
            foreach (['identity', 'selfie'] as $field) {
                if ($request->hasFile($field)) $paths[$field] = $request->file($field)->store('checkin', 'local');
            }
            DB::transaction(function () use ($token, $input, $paths) {
                $link = $this->available($token, true);
                if ($link->agreement_text) {
                    abort_unless(!empty($input['agreement_accepted']) && trim($input['accepted_name'] ?? '') !== '', 422, 'Read and acknowledge the agreement before submitting.');
                }
                DB::table('checkin_submissions')->insert([
                    'checkin_link_id' => $link->id, 'name' => $input['name'], 'phone' => $input['phone'],
                    'emergency_phone' => $input['emergency_phone'] ?? null, 'address' => $input['address'] ?? null,
                    'identity_path' => $paths['identity'] ?? null, 'selfie_path' => $paths['selfie'] ?? null,
                    'accepted_name' => $link->agreement_text ? $input['accepted_name'] : null,
                    'accepted_at' => $link->agreement_text ? now() : null, 'consent_at' => now(),
                    'status' => 'pending', 'created_at' => now(), 'updated_at' => now(),
                ]);
                DB::table('checkin_links')->where('id', $link->id)->update(['used_at' => now(), 'updated_at' => now()]);
            });
        } catch (\Throwable $error) {
            foreach ($paths as $path) Storage::disk('local')->delete($path);
            throw $error;
        }
        return ['ok' => true];
    }

    public function submissions(Request $request): array
    {
        $this->owner($request);
        return ['submissions' => DB::table('checkin_submissions as s')->join('checkin_links as l', 'l.id', '=', 's.checkin_link_id')
            ->select('s.id', 's.name', 's.phone', 's.emergency_phone', 's.address', 's.status', 's.tenant_id', 's.accepted_name', 's.accepted_at', 's.created_at', 'l.agreement_text')
            ->selectRaw('CASE WHEN s.identity_path IS NULL THEN 0 ELSE 1 END AS has_identity, CASE WHEN s.selfie_path IS NULL THEN 0 ELSE 1 END AS has_selfie')
            ->latest('s.id')->limit(500)->get()];
    }

    public function document(Request $request, int $id, string $kind)
    {
        $this->owner($request);
        abort_unless(in_array($kind, ['identity', 'selfie'], true), 404);
        $path = DB::table('checkin_submissions')->where('id', $id)->value($kind.'_path');
        abort_unless($path && Storage::disk('local')->exists($path), 404);
        return Storage::disk('local')->download($path);
    }

    public function purgeDocuments(Request $request, int $id): array
    {
        $this->owner($request);
        DB::transaction(function () use ($id, $request) {
            $row = DB::table('checkin_submissions')->where('id', $id)->lockForUpdate()->first();
            abort_unless($row, 404);
            foreach ([$row->identity_path, $row->selfie_path] as $path) {
                if ($path) Storage::disk('local')->delete($path);
            }
            DB::table('checkin_submissions')->where('id', $id)->update(['identity_path' => null, 'selfie_path' => null, 'updated_at' => now()]);
            $this->billing->audit($request->user()->id, 'checkin_documents_removed', 'checkin', $id);
        });
        return ['ok' => true];
    }
}
