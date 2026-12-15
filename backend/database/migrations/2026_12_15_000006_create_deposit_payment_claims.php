<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('deposit_transactions', function (Blueprint $table) {
            $table->string('method', 16)->nullable();
            $table->string('utr', 80)->nullable()->unique();
        });
        Schema::create('deposit_payment_claims', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('recorded_by')->constrained('users')->restrictOnDelete();
            $table->unsignedBigInteger('amount_paise');
            $table->string('method', 16);
            $table->string('status', 16)->index();
            $table->string('utr', 80)->nullable()->unique();
            $table->uuid('request_key')->unique();
            $table->string('review_note', 250)->nullable();
            $table->foreignId('deposit_transaction_id')->nullable()->constrained('deposit_transactions')->restrictOnDelete();
            $table->timestamps();
        });
    }
    public function down(): void
    {
        Schema::dropIfExists('deposit_payment_claims');
        Schema::table('deposit_transactions', function (Blueprint $table) {
            $table->dropUnique(['utr']);
            $table->dropColumn(['method', 'utr']);
        });
    }
};
