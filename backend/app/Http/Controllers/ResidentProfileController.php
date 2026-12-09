<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class ResidentProfileController
{
    private const KINDS = ['identity', 'address_proof', 'photo'];

    private function resident(Request $request, ?int $id = null): object
    {
        $user = $request->user();
        abort_unless($user && $user->active, 403);
        $query = DB::table('tenants')->join('users', 'users.id', '=', 'tenants.user_id')
            ->select('tenants.*', 'users.name', 'users.phone');

        if ($id === null) {
            abort_unless($user->role === 'tenant' && !$user->must_change_pin, 403);
            $query->where('tenants.user_id', $user->id);
        } else {
            // Identity files are deliberately owner-only, not shared with wardens.
            abort_unless($user->role === 'owner', 403);
            $query->where('tenants.id', $id);
        }
        $resident = $query->first();
        abort_unless($resident, 404);
        return $resident;
    }

    private function deadline(object $resident): string
    {
        return $resident->profile_due_on ?? Carbon::parse($resident->created_at)->addDays(7)->toDateString();
    }

    private function audit(Request $request, string $action, int $id): void
    {
        DB::table('audit_logs')->insert([
            'user_id' => $request->user()->id,
            'action' => $action,
            'entity' => 'tenant',
            'entity_id' => $id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function show(Request $request, ?int $id = null): array
    {
        $resident = $this->resident($request, $id);
        $documents = DB::table('resident_documents')->where('tenant_id', $resident->id)
            ->get(['kind', 'status', 'source', 'note', 'reviewed_at', 'updated_at', 'path'])
            ->map(function ($document) {
                $document->has_file = $document->path !== null;
                unset($document->path);
                return $document;
            });
        $missing = [];
        foreach (['address', 'emergency_name', 'emergency_phone'] as $field) {
            if (blank($resident->$field)) $missing[] = $field;
        }
        if (!$documents->contains(fn ($doc) => $doc->kind === 'identity' && in_array($doc->status, ['submitted', 'verified', 'external_received'], true))) {
            $missing[] = 'identity';
        }
        $due = $this->deadline($resident);
        return [
            'name' => $resident->name,
            'phone' => $resident->phone,
            'address' => $resident->address,
            'emergency_name' => $resident->emergency_name,
            'emergency_phone' => $resident->emergency_phone,
            'emergency_relation' => $resident->emergency_relation,
            'occupation' => $resident->occupation,
            'institution' => $resident->institution,
            'due_on' => $due,
            'overdue' => count($missing) > 0 && $due < now()->toDateString(),
            'missing' => $missing,
            'documents' => $documents,
        ];
    }

    public function update(Request $request, ?int $id = null): array
    {
        $resident = $this->resident($request, $id);
        $values = $request->validate([
            'address' => 'sometimes|nullable|string|max:1000',
            'emergency_name' => 'sometimes|nullable|string|max:120',
            'emergency_phone' => 'sometimes|nullable|regex:/^[0-9+ -]{8,20}$/',
            'emergency_relation' => 'sometimes|nullable|string|max:60',
            'occupation' => 'sometimes|nullable|string|max:120',
            'institution' => 'sometimes|nullable|string|max:160',
        ]);
        DB::transaction(function () use ($request, $resident, $values) {
            DB::table('tenants')->where('id', $resident->id)->update($values + ['updated_at' => now()]);
            $this->audit($request, 'profile_updated', $resident->id);
        });
        return $this->show($request, $id);
    }

    public function upload(Request $request, ?int $id = null): array
    {
        $resident = $this->resident($request, $id);
        $values = $request->validate([
            'kind' => ['required', Rule::in(self::KINDS)],
            'consent' => 'accepted',
            'document' => 'required|file|mimes:pdf,jpg,jpeg,png,webp|max:5120',
        ]);
        if ($values['kind'] === 'photo') {
            $request->validate(['document' => 'image|mimes:jpg,jpeg,png,webp']);
        }
        $path = $request->file('document')->store('resident-documents', 'local');
        try {
            $oldPath = DB::transaction(function () use ($request, $resident, $values, $path) {
                DB::table('tenants')->where('id', $resident->id)->lockForUpdate()->first();
                $key = ['tenant_id' => $resident->id, 'kind' => $values['kind']];
                $old = DB::table('resident_documents')->where($key)->first();
                $data = [
                    'path' => $path, 'status' => 'submitted', 'source' => $request->user()->role === 'owner' ? 'owner_assisted' : 'portal',
                    'consent_at' => now(),
                    'note' => null, 'reviewed_by' => null, 'reviewed_at' => null, 'updated_at' => now(),
                ];
                if ($old) DB::table('resident_documents')->where($key)->update($data);
                else DB::table('resident_documents')->insert($key + $data + ['created_at' => now()]);
                $this->audit($request, 'document_submitted', $resident->id);
                return $old?->path;
            });
        } catch (\Throwable $exception) {
            Storage::disk('local')->delete($path);
            throw $exception;
        }
        if ($oldPath) Storage::disk('local')->delete($oldPath);
        return $this->show($request, $id);
    }

    public function download(Request $request, string $kind, ?int $id = null)
    {
        $resident = $this->resident($request, $id);
        abort_unless(in_array($kind, self::KINDS, true), 404);
        $doc = DB::table('resident_documents')->where('tenant_id', $resident->id)->where('kind', $kind)->first();
        abort_unless($doc?->path && Storage::disk('local')->exists($doc->path), 404);
        $this->audit($request, 'document_downloaded', $resident->id);
        return Storage::disk('local')->download($doc->path, $kind.'.'.pathinfo($doc->path, PATHINFO_EXTENSION), [
            'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function ownerDownload(Request $request, int $id, string $kind)
    {
        return $this->download($request, $kind, $id);
    }

    public function review(Request $request, int $id, string $kind): array
    {
        $resident = $this->resident($request, $id);
        abort_unless(in_array($kind, self::KINDS, true), 404);
        $values = $request->validate([
            'status' => 'required|in:verified,rejected,external_received',
            'note' => 'nullable|string|max:250|required_if:status,external_received,rejected',
        ]);
        DB::transaction(function () use ($request, $resident, $kind, $values) {
            DB::table('tenants')->where('id', $resident->id)->lockForUpdate()->first();
            $key = ['tenant_id' => $resident->id, 'kind' => $kind];
            $old = DB::table('resident_documents')->where($key)->first();
            $external = $values['status'] === 'external_received';
            abort_if(!$old && !$external, 422, 'No document has been submitted.');
            abort_if($external && $old?->path, 422, 'Review the uploaded document instead.');
            $data = [
                'status' => $values['status'], 'note' => $values['note'] ?? null,
                'reviewed_by' => $request->user()->id, 'reviewed_at' => now(), 'updated_at' => now(),
            ];
            if ($external) $data['source'] = 'external';
            if ($old) DB::table('resident_documents')->where($key)->update($data);
            else DB::table('resident_documents')->insert($key + $data + ['created_at' => now()]);
            $this->audit($request, 'document_'.$values['status'], $resident->id);
        });
        return $this->show($request, $id);
    }
}
