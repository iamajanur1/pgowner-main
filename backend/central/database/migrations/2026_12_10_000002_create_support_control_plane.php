<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
    public function up(): void {
        if (config('central.mode') !== 'central' || !Schema::hasTable('central_clients') || Schema::hasTable('users')) throw new RuntimeException('Dedicated central database required.');
        Schema::create('central_installations', function(Blueprint $t) {
            $t->foreignId('client_id')->primary()->constrained('central_clients')->restrictOnDelete();
            $t->string('token_hash',64)->nullable(); $t->timestamp('last_seen_at')->nullable(); $t->string('reported_version',40)->nullable(); $t->string('backup_status',24)->nullable(); $t->timestamp('backup_at')->nullable(); $t->timestamps();
        });
        Schema::create('central_support_tickets', function(Blueprint $t) {
            $t->id(); $t->foreignId('client_id')->constrained('central_clients')->restrictOnDelete(); $t->uuid('uuid'); $t->unique(['client_id','uuid']); $t->unique(['client_id','id']);
            $t->string('subject',150); $t->string('category',30); $t->string('priority',12); $t->string('status',24)->default('open')->index();
            $t->unsignedBigInteger('last_client_event')->default(0); $t->unsignedBigInteger('admin_read_event')->default(0); $t->timestamps();
        });
        Schema::create('central_support_events', function(Blueprint $t) {
            $t->id(); $t->foreignId('client_id')->constrained('central_clients')->restrictOnDelete(); $t->unsignedBigInteger('ticket_id'); $t->foreign(['client_id','ticket_id'])->references(['client_id','id'])->on('central_support_tickets')->restrictOnDelete(); $t->uuid('event_uuid'); $t->unique(['client_id','event_uuid']); $t->index(['client_id','id']); $t->index(['ticket_id','id']); $t->string('kind',12); $t->longText('payload'); $t->timestamp('created_at')->useCurrent();
        });
        Schema::create('central_support_announcements', function(Blueprint $t) {
            $t->id(); $t->foreignId('client_id')->nullable()->constrained('central_clients')->restrictOnDelete(); $t->string('title',150); $t->text('body'); $t->timestamp('created_at')->useCurrent();
        });
    }
    public function down(): void { foreach (['central_support_announcements','central_support_events','central_support_tickets','central_installations'] as $t) Schema::dropIfExists($t); }
};
