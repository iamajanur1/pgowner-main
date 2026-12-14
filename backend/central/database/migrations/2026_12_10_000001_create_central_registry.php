<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        // A central release must never initialize a client database.
        if (config('central.mode') !== 'central' || Schema::hasTable('users') || Schema::hasTable('business_settings') || Schema::hasTable('tenants') || Schema::hasTable('sessions') || Schema::hasTable('cache')) {
            throw new RuntimeException('Use a new, dedicated central database.');
        }
        Schema::create('central_admins', function (Blueprint $t) {
            $t->id(); $t->string('name',120); $t->string('email')->unique(); $t->string('password'); $t->rememberToken(); $t->timestamps();
        });
        Schema::create('central_clients', function (Blueprint $t) {
            $t->id(); $t->string('code',24)->unique(); $t->string('name',150); $t->string('slug',63)->unique();
            $t->string('owner_name',120); $t->string('email')->nullable(); $t->string('phone',30)->nullable(); $t->string('city',120)->nullable();
            $t->string('hosting_provider',120)->nullable(); $t->string('version',40)->nullable(); $t->string('package',80)->nullable();
            $t->string('status',20)->default('planned')->index(); $t->date('installed_on')->nullable(); $t->date('hosting_renewal')->nullable()->index(); $t->date('maintenance_renewal')->nullable()->index();
            $t->boolean('directory_enabled')->default(false); $t->text('notes')->nullable(); $t->timestamps();
        });
        Schema::create('central_enquiries', function (Blueprint $t) {
            $t->id(); $t->string('name',120); $t->string('business',150); $t->string('email')->nullable(); $t->string('phone',30)->nullable(); $t->string('city',120)->nullable();
            $t->text('message'); $t->string('status',20)->default('new')->index(); $t->text('notes')->nullable(); $t->timestamps();
        });
        Schema::create('central_receipts', function (Blueprint $t) {
            $t->id(); $t->foreignId('client_id')->constrained('central_clients')->restrictOnDelete(); $t->string('kind',24); $t->unsignedBigInteger('amount_paise'); $t->date('received_on')->index(); $t->string('reference',120)->nullable(); $t->text('notes')->nullable(); $t->timestamp('voided_at')->nullable(); $t->timestamps();
        });
        Schema::create('central_audit', function (Blueprint $t) {
            $t->id(); $t->foreignId('admin_id')->constrained('central_admins')->restrictOnDelete(); $t->string('action',60); $t->unsignedBigInteger('entity_id'); $t->timestamp('created_at');
        });
        Schema::create('sessions', function (Blueprint $t) {
            $t->string('id')->primary(); $t->foreignId('user_id')->nullable()->index(); $t->string('ip_address',45)->nullable(); $t->text('user_agent')->nullable(); $t->longText('payload'); $t->integer('last_activity')->index();
        });
        Schema::create('cache', function (Blueprint $t) { $t->string('key')->primary(); $t->mediumText('value'); $t->integer('expiration'); });
        Schema::create('cache_locks', function (Blueprint $t) { $t->string('key')->primary(); $t->string('owner'); $t->integer('expiration'); });
    }
    public function down(): void
    {
        foreach (['cache_locks','cache','sessions','central_audit','central_receipts','central_enquiries','central_clients','central_admins'] as $table) Schema::dropIfExists($table);
    }
};
