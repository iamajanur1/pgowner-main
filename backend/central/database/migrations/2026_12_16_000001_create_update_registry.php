<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
 public function up(): void {
  if(config('central.mode')!=='central'||!Schema::hasTable('central_clients')||Schema::hasTable('users'))throw new RuntimeException('Dedicated central database required.');
  Schema::table('central_clients',function(Blueprint $t){$t->timestamp('resume_at')->nullable();$t->timestamp('delete_after')->nullable();$t->text('lifecycle_reason')->nullable();});
  Schema::create('central_releases',function(Blueprint $t){$t->id();$t->string('version',24)->unique();$t->string('from_version',255);$t->string('title',150);$t->text('notes');$t->string('category',20);$t->string('status',20)->default('draft');$t->json('audience');$t->string('sha256',64);$t->unsignedInteger('bytes');$t->unsignedBigInteger('ticket_id')->nullable();$t->timestamps();});
  Schema::create('central_update_states',function(Blueprint $t){$t->foreignId('client_id')->primary()->constrained('central_clients')->restrictOnDelete();$t->string('version',24);$t->string('status',24);$t->unsignedBigInteger('release_id')->nullable();$t->timestamp('last_seen_at');$t->string('message',200)->nullable();});
  Schema::create('central_lifecycle_events',function(Blueprint $t){$t->id();$t->unsignedBigInteger('client_id')->index();$t->unsignedBigInteger('admin_id')->nullable();$t->string('from_status',20);$t->string('to_status',20);$t->text('reason');$t->timestamp('created_at');});
  Schema::create('central_entitlements',function(Blueprint $t){$t->id();$t->foreignId('client_id')->constrained('central_clients')->restrictOnDelete();$t->string('module',64);$t->string('title',150);$t->string('version',24)->nullable();$t->boolean('enabled')->default(false);$t->unsignedBigInteger('price_paise')->default(0);$t->string('payment_status',20)->default('unpaid');$t->string('development_status',20)->default('requested');$t->text('notes')->nullable();$t->timestamps();$t->unique(['client_id','module']);});
 }
 public function down(): void {throw new RuntimeException('Restore a verified backup instead of dropping update and lifecycle records.');}
};
