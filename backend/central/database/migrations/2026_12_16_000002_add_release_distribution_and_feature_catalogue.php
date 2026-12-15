<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration {
    public function up(): void
    {
        if (config('central.mode') !== 'central' || !Schema::hasTable('central_releases') || Schema::hasTable('users')) {
            throw new RuntimeException('Dedicated central update registry required.');
        }
        if (!Schema::hasColumn('central_releases','signed_audience')) Schema::table('central_releases', function(Blueprint $t){ $t->json('signed_audience')->nullable(); });
        if (!Schema::hasColumn('central_releases','distribution_scope')) Schema::table('central_releases', function(Blueprint $t){ $t->string('distribution_scope',20)->nullable(); });
        if (!Schema::hasTable('central_feature_catalogue')) Schema::create('central_feature_catalogue', function(Blueprint $t){
            $t->id();$t->string('module',64)->unique();$t->string('title',150);$t->string('description',500)->nullable();$t->timestamps();
        });
        $templates = [
            ['visitor-management','Advanced visitor management','Track visitor requests and entries.'],
            ['biometric-attendance','Biometric attendance','Custom attendance integration.'],
            ['laundry-management','Laundry management','Manage laundry requests and collections.'],
            ['advanced-reports','Customized financial reports','Additional business reporting.'],
        ];
        foreach($templates as [$module,$title,$description]) DB::table('central_feature_catalogue')->insertOrIgnore(['module'=>$module,'title'=>$title,'description'=>$description,'created_at'=>now(),'updated_at'=>now()]);
    }
    public function down(): void { throw new RuntimeException('Restore a verified central backup instead of dropping release records.'); }
};
