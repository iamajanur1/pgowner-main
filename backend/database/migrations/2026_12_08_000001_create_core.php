<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
 public function up(): void {
  Schema::create('buildings', function(Blueprint $t){$t->id();$t->string('name',100)->unique();$t->string('address',255)->nullable();$t->timestamps();});
  Schema::create('floors', function(Blueprint $t){$t->id();$t->foreignId('building_id')->constrained()->restrictOnDelete();$t->string('name',80);$t->unique(['building_id','name']);$t->timestamps();});
  Schema::create('rooms', function(Blueprint $t){$t->id();$t->foreignId('floor_id')->constrained()->restrictOnDelete();$t->string('name',80);$t->unique(['floor_id','name']);$t->timestamps();});
  Schema::create('beds', function(Blueprint $t){$t->id();$t->foreignId('room_id')->constrained()->restrictOnDelete();$t->string('name',80);$t->decimal('monthly_rent',12,2)->default(0);$t->unique(['room_id','name']);$t->timestamps();});
  Schema::create('users', function(Blueprint $t){$t->id();$t->string('name',120);$t->string('email')->nullable()->unique();$t->string('phone',20)->nullable()->unique();$t->string('password');$t->string('role',20)->index();$t->foreignId('building_id')->nullable()->constrained()->restrictOnDelete();$t->boolean('active')->default(true);$t->boolean('must_change_pin')->default(false);$t->rememberToken();$t->timestamps();});
  Schema::create('tenants', function(Blueprint $t){$t->id();$t->foreignId('user_id')->unique()->constrained()->restrictOnDelete();$t->string('emergency_phone',20)->nullable();$t->text('address')->nullable();$t->timestamps();});
  Schema::create('tenancies', function(Blueprint $t){$t->id();$t->foreignId('tenant_id')->constrained()->restrictOnDelete();$t->foreignId('bed_id')->constrained()->restrictOnDelete();$t->date('started_on');$t->date('ended_on')->nullable();$t->decimal('monthly_rent',12,2);$t->decimal('agreed_deposit',12,2)->default(0);$t->timestamps();$t->index(['tenant_id','ended_on']);$t->index(['bed_id','ended_on']);});
  // Explicit active occupancy table enforces one tenant and one bed at database level, independent of historical tenancies.
  Schema::create('occupancies', function(Blueprint $t){$t->id();$t->foreignId('bed_id')->unique()->constrained()->restrictOnDelete();$t->foreignId('tenant_id')->unique()->constrained()->restrictOnDelete();$t->foreignId('tenancy_id')->unique()->constrained()->restrictOnDelete();$t->timestamps();});
  Schema::create('business_settings', function(Blueprint $t){$t->id();$t->string('name',100)->default('PG Manager');$t->string('tagline',160)->default('A better way to manage your PG');$t->string('accent',7)->default('#0f766e');$t->string('logo_path')->nullable();$t->unsignedTinyInteger('rent_due_day')->default(10);$t->boolean('food_enabled')->default(true);$t->decimal('default_deposit',12,2)->default(0);$t->timestamps();});
  Schema::create('audit_logs', function(Blueprint $t){$t->id();$t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();$t->string('action',80);$t->string('entity',60)->nullable();$t->unsignedBigInteger('entity_id')->nullable();$t->timestamps();});
  Schema::create('sessions', function(Blueprint $t){$t->string('id')->primary();$t->foreignId('user_id')->nullable()->index();$t->string('ip_address',45)->nullable();$t->text('user_agent')->nullable();$t->longText('payload');$t->integer('last_activity')->index();});
  Schema::create('cache', function(Blueprint $t){$t->string('key')->primary();$t->mediumText('value');$t->integer('expiration');});
  Schema::create('cache_locks', function(Blueprint $t){$t->string('key')->primary();$t->string('owner');$t->integer('expiration');});
  Illuminate\Support\Facades\DB::table('business_settings')->insert(['id'=>1,'name'=>'PG Manager','tagline'=>'A better way to manage your PG','accent'=>'#0f766e','created_at'=>now(),'updated_at'=>now()]);
 }
 public function down(): void {foreach(['cache_locks','cache','sessions','audit_logs','business_settings','occupancies','tenancies','tenants','users','beds','rooms','floors','buildings'] as $table) Schema::dropIfExists($table);}
};
