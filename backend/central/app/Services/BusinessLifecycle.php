<?php
namespace App\Services;
use Illuminate\Support\Facades\DB;
final class BusinessLifecycle {
    public static function resumeDue(): int {
        $count=0;
        foreach(DB::table('central_clients')->where('status','paused')->whereNotNull('resume_at')->where('resume_at','<=',now())->pluck('id') as $id){
            $count+=DB::transaction(function()use($id){$c=DB::table('central_clients')->where('id',$id)->lockForUpdate()->first();if(!$c||$c->status!=='paused'||!$c->resume_at||\Illuminate\Support\Carbon::parse($c->resume_at)->gt(now()))return 0;
                DB::table('central_clients')->where('id',$id)->update(['status'=>'active','resume_at'=>null,'lifecycle_reason'=>'Scheduled reactivation','updated_at'=>now()]);
                DB::table('central_lifecycle_events')->insert(['client_id'=>$id,'admin_id'=>null,'from_status'=>'paused','to_status'=>'active','reason'=>'Scheduled reactivation','created_at'=>now()]);return 1;});
        }return $count;
    }
}
