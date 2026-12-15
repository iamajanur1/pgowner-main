<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
 public function up(): void {
  if(Schema::hasTable('central_clients')||!Schema::hasTable('users'))throw new RuntimeException('Dedicated client database required.');
  Schema::create('pg_update_state',function(Blueprint $t){$t->unsignedInteger('id')->primary();$t->string('version',24)->default('1.0.0');$t->json('available')->nullable();$t->json('entitlements')->nullable();$t->timestamp('checked_at')->nullable();$t->timestamp('worker_at')->nullable();$t->string('error',200)->nullable();});
  Schema::create('pg_update_jobs',function(Blueprint $t){$t->id();$t->unsignedBigInteger('release_id');$t->string('from_version',24);$t->string('version',24);$t->string('status',24)->index();$t->string('message',200)->nullable();$t->timestamps();});
 }
 public function down(): void {throw new RuntimeException('Restore a verified backup to remove update history.');}
};
