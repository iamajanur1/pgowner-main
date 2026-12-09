<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->date('billing_starts_on')->nullable();
            $table->unsignedTinyInteger('billing_due_day')->nullable();
            $table->unsignedBigInteger('opening_balance_paise')->default(0);
        });
        Schema::table('payments', function (Blueprint $table) {
            $table->json('receipt_snapshot')->nullable();
        });
        Schema::create('checkin_links', function (Blueprint $table) {
            $table->id();
            $table->string('token_hash', 64)->unique();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->dateTime('expires_at');
            $table->text('agreement_text')->nullable();
            $table->dateTime('used_at')->nullable();
            $table->timestamps();
        });
        Schema::create('checkin_submissions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('checkin_link_id')->unique()->constrained()->restrictOnDelete();
            $table->foreignId('tenant_id')->nullable()->constrained()->restrictOnDelete();
            $table->string('name', 120);
            $table->string('phone', 20);
            $table->string('emergency_phone', 20)->nullable();
            $table->text('address')->nullable();
            $table->string('identity_path')->nullable();
            $table->string('selfie_path')->nullable();
            $table->string('accepted_name', 120)->nullable();
            $table->dateTime('accepted_at')->nullable();
            $table->dateTime('consent_at');
            $table->string('status', 20)->default('pending');
            $table->timestamps();
        });
        Schema::create('complaints', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('building_id')->constrained()->restrictOnDelete();
            $table->string('location', 350);
            $table->string('category', 30);
            $table->string('priority', 12);
            $table->string('status', 20)->default('open');
            $table->string('title', 140);
            $table->text('description');
            $table->string('photo_path')->nullable();
            $table->text('response')->nullable();
            $table->timestamps();
            $table->index(['building_id', 'status', 'priority']);
        });
        Schema::create('complaint_updates', function (Blueprint $table) {
            $table->id();
            $table->foreignId('complaint_id')->constrained()->restrictOnDelete();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->string('status', 20);
            $table->text('message');
            $table->timestamps();
        });
        Schema::create('scheduled_charges', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('complaint_id')->nullable()->constrained()->restrictOnDelete();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->date('month');
            $table->string('description', 160);
            $table->unsignedBigInteger('amount_paise');
            $table->foreignId('invoice_id')->nullable()->constrained()->restrictOnDelete();
            $table->uuid('request_key')->unique();
            $table->timestamps();
            $table->index(['month', 'invoice_id']);
        });
        Schema::create('notices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('building_id')->nullable()->constrained()->restrictOnDelete();
            $table->string('title', 140);
            $table->text('body');
            $table->timestamps();
        });
        Schema::create('meal_menus', function (Blueprint $table) {
            $table->id();
            $table->unsignedTinyInteger('weekday');
            $table->string('meal', 16);
            $table->string('menu', 250);
            $table->timestamps();
            $table->unique(['weekday', 'meal']);
        });
        Schema::create('meal_skips', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->date('day');
            $table->string('meal', 16);
            $table->timestamps();
            $table->unique(['tenant_id', 'day', 'meal']);
        });
        Schema::create('moveout_notices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->date('last_day');
            $table->string('status', 16)->default('pending');
            $table->string('note', 500)->nullable();
            $table->timestamps();
        });
        Schema::create('expenses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('building_id')->nullable()->constrained()->restrictOnDelete();
            $table->date('spent_on');
            $table->string('category', 60);
            $table->string('description', 200);
            $table->unsignedBigInteger('amount_paise');
            $table->uuid('request_key')->unique();
            $table->timestamps();
        });
        Schema::create('property_listing', function (Blueprint $table) {
            $table->id();
            $table->boolean('published')->default(false);
            $table->string('headline', 140)->default('Find your next home');
            $table->text('description')->nullable();
            $table->string('contact', 100)->nullable();
            $table->timestamps();
        });
        Schema::create('listing_photos', function (Blueprint $table) {
            $table->id();
            $table->string('path');
            $table->timestamps();
        });
        Schema::create('enquiries', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120);
            $table->string('phone', 20);
            $table->text('message')->nullable();
            $table->string('status', 20)->default('new');
            $table->timestamps();
        });
        Illuminate\Support\Facades\DB::table('property_listing')->insert([
            'id' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    public function down(): void
    {
        foreach (['enquiries', 'listing_photos', 'property_listing', 'expenses', 'moveout_notices', 'meal_skips', 'meal_menus', 'notices', 'scheduled_charges', 'complaint_updates', 'complaints', 'checkin_submissions', 'checkin_links'] as $table) {
            Schema::dropIfExists($table);
        }
        Schema::table('payments', fn (Blueprint $table) => $table->dropColumn('receipt_snapshot'));
        Schema::table('tenants', fn (Blueprint $table) => $table->dropColumn(['billing_starts_on', 'billing_due_day', 'opening_balance_paise']));
    }
};
