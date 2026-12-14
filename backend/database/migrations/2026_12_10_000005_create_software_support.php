<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
    public function up(): void {
        if (Schema::hasTable('central_clients') || !Schema::hasTable('users')) throw new RuntimeException('Client database required.');
        // Recover from the reported failure creating the second table.
        if (!Schema::hasTable('software_support_tickets')) Schema::create('software_support_tickets', function(Blueprint $t) {
            $t->id(); $t->uuid('uuid')->unique(); $t->string('subject',150); $t->string('category',30); $t->string('priority',12); $t->string('status',24)->default('open'); $t->unsignedBigInteger('last_admin_event')->default(0); $t->unsignedBigInteger('owner_read_event')->default(0); $t->timestamps();
        });
        Schema::create('software_support_messages', function(Blueprint $t) {
            $t->id(); $t->uuid('uuid')->unique(); $t->uuid('ticket_uuid')->index(); $t->foreign('ticket_uuid')->references('uuid')->on('software_support_tickets')->restrictOnDelete(); $t->string('kind',12); $t->string('sender',12); $t->text('body'); $t->longText('image')->nullable(); $t->string('image_mime',20)->nullable(); $t->timestamp('delivered_at')->nullable()->index(); $t->timestamp('created_at')->useCurrent();
        });
        Schema::create('software_support_announcements', function(Blueprint $t) { $t->unsignedBigInteger('id')->primary(); $t->string('title',150); $t->text('body'); $t->timestamp('created_at')->useCurrent(); $t->timestamp('read_at')->nullable(); });
        Schema::create('software_support_state', function(Blueprint $t) { $t->unsignedTinyInteger('id')->primary(); $t->string('client_code',24); $t->unsignedBigInteger('cursor')->default(0); $t->unsignedBigInteger('announcement_cursor')->default(0); $t->timestamp('last_sync_at')->nullable(); $t->string('last_error',200)->nullable(); });
    }
    public function down(): void { foreach (['software_support_state','software_support_announcements','software_support_messages','software_support_tickets'] as $t) Schema::dropIfExists($t); }
};
