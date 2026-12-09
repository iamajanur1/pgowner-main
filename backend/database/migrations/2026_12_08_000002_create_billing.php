<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('business_settings', function (Blueprint $table) {
            $table->string('upi_id', 120)->nullable();
            $table->unsignedInteger('late_daily_paise')->default(0);
            $table->unsignedInteger('late_cap_paise')->default(0);
            $table->unsignedTinyInteger('late_grace_days')->default(0);
        });

        Schema::create('invoices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->date('month');
            $table->date('due_on');
            $table->unsignedInteger('late_daily_paise')->default(0);
            $table->unsignedInteger('late_cap_paise')->default(0);
            $table->unsignedTinyInteger('late_grace_days')->default(0);
            $table->date('late_checked_on')->nullable();
            $table->timestamps();
            $table->unique(['tenant_id', 'month']);
        });

        Schema::create('invoice_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('invoice_id')->constrained()->restrictOnDelete();
            $table->string('kind', 24);
            $table->string('description', 160);
            $table->string('source_key', 100);
            $table->unsignedBigInteger('amount_paise');
            $table->timestamps();
            $table->unique(['invoice_id', 'source_key']);
        });

        Schema::create('payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('invoice_id')->constrained()->restrictOnDelete();
            $table->foreignId('recorded_by')->constrained('users')->restrictOnDelete();
            $table->unsignedBigInteger('amount_paise');
            $table->string('method', 16);
            $table->string('status', 16)->index();
            $table->string('utr', 80)->nullable()->unique();
            $table->uuid('request_key')->unique();
            $table->string('note', 250)->nullable();
            $table->dateTime('confirmed_at')->nullable();
            $table->timestamps();
        });

        Schema::create('deposit_transactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('recorded_by')->constrained('users')->restrictOnDelete();
            $table->string('kind', 16);
            $table->unsignedBigInteger('amount_paise');
            $table->string('note', 250);
            $table->uuid('request_key')->unique();
            $table->timestamps();
        });

        Schema::create('electricity_readings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('building_id')->constrained()->restrictOnDelete();
            $table->date('month');
            $table->decimal('previous_reading', 12, 3);
            $table->decimal('current_reading', 12, 3);
            $table->unsignedInteger('rate_paise');
            $table->unsignedBigInteger('total_paise');
            $table->timestamps();
            $table->unique(['building_id', 'month']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('electricity_readings');
        Schema::dropIfExists('deposit_transactions');
        Schema::dropIfExists('payments');
        Schema::dropIfExists('invoice_items');
        Schema::dropIfExists('invoices');
        Schema::table('business_settings', function (Blueprint $table) {
            $table->dropColumn(['upi_id', 'late_daily_paise', 'late_cap_paise', 'late_grace_days']);
        });
    }
};
