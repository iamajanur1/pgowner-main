<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->date('profile_due_on')->nullable();
            $table->string('emergency_name', 120)->nullable();
            $table->string('emergency_relation', 60)->nullable();
            $table->string('occupation', 120)->nullable();
            $table->string('institution', 160)->nullable();
        });
        DB::table('tenants')->update(['profile_due_on' => now()->addDays(7)->toDateString()]);

        Schema::create('resident_documents', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->string('kind', 24);
            $table->string('path')->nullable();
            $table->string('status', 20)->default('submitted');
            $table->string('source', 20)->default('portal');
            $table->string('note', 250)->nullable();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('reviewed_at')->nullable();
            $table->dateTime('consent_at')->nullable();
            $table->timestamps();
            $table->unique(['tenant_id', 'kind']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('resident_documents');
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropColumn(['profile_due_on', 'emergency_name', 'emergency_relation', 'occupation', 'institution']);
        });
    }
};
