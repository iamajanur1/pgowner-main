<?php
namespace App\Http\Controllers;

use App\Services\UpdatePackage;
use App\Services\ReleaseAudience;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

final class UpdateRegistryController
{
    private function audit(Request $r,string $action,int $id): void {
        DB::table('central_audit')->insert(['admin_id'=>$r->user()->id,'action'=>$action,'entity_id'=>$id,'created_at'=>now()]);
    }
    private function client(int $id): object {
        $c=DB::table('central_clients')->where('id',$id)->lockForUpdate()->first(); abort_unless($c,404);return $c;
    }
    private function authenticated(Request $r): object {
        abort_unless($r->isSecure() || (app()->environment('local','testing')&&in_array($r->getHost(),['localhost','127.0.0.1'],true)),403,'HTTPS required.');
        $code=$r->header('X-PG-Client');$token=$r->bearerToken();
        abort_unless(is_string($code)&&preg_match('/^PG-[A-Z0-9]{10}$/D',$code)&&is_string($token)&&preg_match('/^[a-f0-9]{64}$/D',$token),401);
        $c=DB::table('central_clients')->where('code',$code)->lockForUpdate()->first();abort_unless($c,401);
        $hash=DB::table('central_installations')->where('client_id',$c->id)->value('token_hash');
        abort_unless(is_string($hash)&&hash_equals($hash,hash('sha256',$token)),401);
        abort_unless($c->status==='active',403,'Commercial services are inactive. Contact support.');return $c;
    }
    private function release(int $id): object { $r=DB::table('central_releases')->where('id',$id)->first();abort_unless($r,404);return $r; }
    private function packagePath(string $hash): string { return storage_path('app/private/pg-releases/'.$hash.'.zip'); }
    private function publicRelease(object $row): array {
        return ['id'=>$row->id,'version'=>$row->version,'from_version'=>$row->from_version,'from_versions'=>explode(',',$row->from_version),'title'=>$row->title,'notes'=>$row->notes,'category'=>$row->category,'bytes'=>$row->bytes,'sha256'=>$row->sha256];
    }
    private function eligible(object $row,object $c,string $version): bool {
        return $row->status==='published' && ReleaseAudience::allows(ReleaseAudience::signed($row), $c->code) && UpdatePackage::eligible(['from'=>explode(',',$row->from_version),'audience'=>json_decode($row->audience,true)],$c->code,$version);
    }
    public function index(): array {
        $releases=DB::table('central_releases')->latest('id')->limit(100)->get();
        // Resolve only a short list preview; the full eligible audience is paginated separately.
        $codes=$releases->flatMap(fn($row)=>array_slice(json_decode($row->audience,true)??[],0,5))->unique()->reject(fn($v)=>$v==='*')->values();
        $names=DB::table('central_clients')->whereIn('code',$codes)->pluck('name','code');
        foreach($releases as $row){$row->recipient_names=array_map(fn($code)=>['code'=>$code,'name'=>$names[$code]??$code],array_slice(array_values(array_filter(json_decode($row->audience,true)??[],fn($v)=>$v!=='*')),0,5));}

        $states=DB::table('central_update_states as s')->join('central_clients as c','c.id','=','s.client_id')->where('c.status','!=','deleted')->orderByDesc('s.last_seen_at')->limit(200)->get(['s.*','c.name','c.code','c.status as business_status']);
        return ['releases'=>$releases,'states'=>$states,'active_count'=>DB::table('central_clients')->where('status','active')->count(),'published_count'=>DB::table('central_releases')->where('status','published')->count()];
    }
    /** Verify using the same trusted key and bounded archive reader for preview and save. */
    private function withVerifiedPackage(string $encoded, callable $callback): array
    {
        $bytes=base64_decode($encoded,true);
        abort_unless(is_string($bytes)&&strlen($bytes)<=UpdatePackage::LIMIT,422,'Invalid package or larger than 25 MB.');
        $dir=storage_path('app/private/pg-releases');
        if(!is_dir($dir)&&!mkdir($dir,0700,true)&&!is_dir($dir))abort(500,'Cannot create release storage.');
        $tmp=tempnam($dir,'upload-');abort_unless($tmp!==false,500);chmod($tmp,0600);
        try {
            abort_unless(file_put_contents($tmp,$bytes)===strlen($bytes),500);unset($bytes);
            try {$manifest=UpdatePackage::inspect($tmp,config_path('pg-update-public.pub'));}
            catch(\Throwable $e){abort(422,'Invalid or untrusted release package. '.$e->getMessage());}
            return $callback($manifest,$tmp);
        } finally {if(is_file($tmp))unlink($tmp);}
    }

    private function requireActiveRecipients(array $audience, bool $lock=false): void
    {
        if($audience===['*'])return;
        $query=DB::table('central_clients')->whereIn('code',$audience)->where('status','active')->orderBy('id');
        if($lock)$query->lockForUpdate();
        abort_unless($query->pluck('code')->count()===count($audience),422,'Every signed or selected recipient must be an active registered business.');
    }

    public function preview(Request $r): array
    {
        $data=$r->validate(['package'=>'required|string|max:34952536']);
        return $this->withVerifiedPackage($data['package'],function(array $manifest,string $tmp){
            $signed=$manifest['audience'];$bases=UpdatePackage::bases($manifest);
            $this->requireActiveRecipients($signed);
            abort_if(DB::table('central_releases')->where('version',$manifest['version'])->exists(),409,'Version already exists. Open its existing release or create a new version.');
            $query=DB::table('central_clients as c')->leftJoin('central_update_states as s','s.client_id','=','c.id')->where('c.status','active');
            if($signed!==['*'])$query->whereIn('c.code',$signed);
            $total=(clone $query)->count();
            $compatible=(clone $query)->whereIn('s.version',$bases)->count();
            // Bound preview response. Large registries can still publish globally; use a specifically signed list for selective distribution.
            $clients=$query->orderBy('c.name')->orderBy('c.id')->limit(5000)->get(['c.code','c.name','s.version']);
            return ['version'=>$manifest['version'],'from_version'=>implode(',',$bases),'signed'=>$signed,
                'sha256'=>hash_file('sha256',$tmp),'active_count'=>$total,'compatible_count'=>$compatible,'clients'=>$clients,'truncated'=>$total>$clients->count()];
        });
    }

    public function upload(Request $r): array {
        $d=$r->validate(['package'=>'required|string|max:34952536','title'=>'required|string|max:150','notes'=>'required|string|max:4000','category'=>['required',Rule::in(['bugfix','feature','security','major','pilot'])],'ticket_id'=>'nullable|integer|exists:central_support_tickets,id',
            'scope'=>'nullable|in:all,selected,exclusive,pilot','recipients'=>'nullable|array|max:5000','recipients.*'=>'required|string|distinct|regex:/^PG-[A-Z0-9]{10}$/D','preview_sha256'=>'nullable|string|regex:/^[a-f0-9]{64}$/D']);
        return $this->withVerifiedPackage($d['package'],function(array $m,string $tmp)use($r,$d){
            $signed=$m['audience'];$sha=hash_file('sha256',$tmp);$path=$this->packagePath($sha);
            abort_if(isset($d['preview_sha256'])&&!hash_equals($sha,$d['preview_sha256']),422,'Package changed after verification. Choose it again.');
            try {$aud=ReleaseAudience::resolve($signed,$d['scope']??null,$d['recipients']??[],$signed,$d['category']);}
            catch(\InvalidArgumentException $e){abort(422,$e->getMessage());}
            return DB::transaction(function()use($r,$d,$m,$signed,$aud,$sha,$tmp,$path){
                abort_if(DB::table('central_releases')->where('version',$m['version'])->exists(),409,'Version already exists. Use a new version.');
                $this->requireActiveRecipients($signed,true);
                if($aud!==$signed)$this->requireActiveRecipients($aud,true);
                if(!is_file($path)&&!rename($tmp,$path))abort(500,'Cannot save package.');
                $id=DB::table('central_releases')->insertGetId(['version'=>$m['version'],'from_version'=>implode(',',UpdatePackage::bases($m)),'title'=>$d['title'],'notes'=>$d['notes'],'category'=>$d['category'],'status'=>'draft','audience'=>json_encode($aud),'signed_audience'=>json_encode($signed),'distribution_scope'=>$d['scope']??null,'sha256'=>$sha,'bytes'=>filesize($path),'ticket_id'=>$d['ticket_id']??null,'created_at'=>now(),'updated_at'=>now()]);
                $this->audit($r,'release.created',$id);return ['id'=>$id];
            });
        });
    }
    public function audience(Request $r,int $id): array
    {
        $d=$r->validate(['q'=>'nullable|string|max:100','page'=>'nullable|integer|min:1']);
        $row=$this->release($id);$signed=ReleaseAudience::signed($row);
        $base=DB::table('central_clients as c')->leftJoin('central_update_states as s','s.client_id','=','c.id')->where('c.status','active');
        if($signed!==['*'])$base->whereIn('c.code',$signed);
        $total=(clone $base)->count();
        $compatible=(clone $base)->whereIn('s.version',explode(',',$row->from_version))->count();
        $unknown=(clone $base)->whereNull('s.version')->count();
        if(!empty($d['q']))$base->where(fn($q)=>$q->where('c.name','like','%'.$d['q'].'%')->orWhere('c.code','like','%'.$d['q'].'%'));
        $page=$base->orderBy('c.name')->orderBy('c.id')->paginate(25,['c.code','c.name','s.version']);
        return ['signed'=>$signed,'effective'=>json_decode($row->audience,true),'active_count'=>$total,'compatible_count'=>$compatible,'unknown_count'=>$unknown,'clients'=>$page->toArray()];
    }
    public function releaseStatus(Request $r,int $id): array
    {
        $d=$r->validate(['status'=>'required|in:published,withdrawn','scope'=>'nullable|in:all,selected,exclusive,pilot','recipients'=>'nullable|array|max:5000','recipients.*'=>'required|string|distinct|regex:/^PG-[A-Z0-9]{10}$/D']);
        return DB::transaction(function()use($r,$id,$d){
            $status=$d['status'];
            $all=DB::table('central_releases')->orderBy('id')->lockForUpdate()->get();$row=$all->firstWhere('id',$id);abort_unless($row,404);
            abort_unless(($row->status==='draft'&&$status==='published')||($row->status==='published'&&$status==='withdrawn'),409,'Invalid release transition.');
            $changes=['status'=>$status,'updated_at'=>now()];
            if($status==='published'){
                $path=$this->packagePath($row->sha256);
                abort_unless(is_file($path)&&hash_equals($row->sha256,hash_file('sha256',$path)),409,'Release file is missing or damaged.');
                try {$manifest=UpdatePackage::inspect($path,config_path('pg-update-public.pub'));}catch(\Throwable $e){abort(422,'Release verification failed.');}
                $signed=$manifest['audience'];
                abort_unless($manifest['version']===$row->version&&UpdatePackage::bases($manifest)===explode(',',$row->from_version)&&$signed===ReleaseAudience::signed($row),409,'Stored release metadata does not match the signed package.');
                try {$aud=ReleaseAudience::resolve($signed,$d['scope']??null,$d['recipients']??[],json_decode($row->audience,true),$row->category);}catch(\InvalidArgumentException $e){abort(422,$e->getMessage());}
                if($aud!==['*']){
                    $active=DB::table('central_clients')->whereIn('code',$aud)->where('status','active')->orderBy('id')->lockForUpdate()->pluck('code');
                    abort_unless($active->count()===count($aud),422,'Every selected business must be active. Refresh the recipient list.');
                }
                foreach($all->where('status','published') as $other){if(!array_intersect(explode(',',$row->from_version),explode(',',$other->from_version)))continue;$oa=json_decode($other->audience,true);abort_if($aud===['*']||$oa===['*']||array_intersect($aud,$oa),409,'An overlapping upgrade from this version is already published. Withdraw it first or use a different base version.');}
                $changes['signed_audience']=json_encode($signed);$changes['audience']=json_encode($aud);$changes['distribution_scope']=$d['scope']??$row->distribution_scope??($aud===['*']?'all':($row->category==='pilot'?'pilot':(count($aud)===1?'exclusive':'selected')));
            }
            DB::table('central_releases')->where('id',$id)->update($changes);$this->audit($r,'release.'.$status,$id);return ['ok'=>true];
        });
    }
    public function catalogue(): array
    {
        return ['features'=>DB::table('central_feature_catalogue')->orderBy('title')->limit(500)->get(['module','title','description'])];
    }
    public function createCatalogue(Request $r): array
    {
        $d=$r->validate(['module'=>'required|string|max:64|regex:/^[a-z][a-z0-9_-]+$/|unique:central_feature_catalogue,module','title'=>'required|string|max:150','description'=>'nullable|string|max:500']);
        return DB::transaction(function()use($r,$d){
            abort_if(DB::table('central_feature_catalogue')->count()>=500,422,'Catalogue limit reached.');
            $id=DB::table('central_feature_catalogue')->insertGetId($d+['created_at'=>now(),'updated_at'=>now()]);
            $this->audit($r,'feature.catalogue.created',$id);return ['ok'=>true];
        });
    }
    public function check(Request $r): array {
        $d=$r->validate(['version'=>'required|string|max:24','status'=>'required|in:idle,queued,running,succeeded,failed,recovered','release_id'=>'nullable|integer|min:1','message'=>'nullable|string|max:200','pilot'=>'sometimes|boolean']);abort_unless(UpdatePackage::version($d['version']),422,'Invalid installed version.');
        return DB::transaction(function()use($r,$d){$c=$this->authenticated($r);
            if(!empty($d['release_id'])){ $release=$this->release($d['release_id']);$aud=json_decode($release->audience,true);abort_unless($aud===['*']||in_array($c->code,$aud,true),403); }
            DB::table('central_update_states')->updateOrInsert(['client_id'=>$c->id],['version'=>$d['version'],'status'=>$d['status'],'release_id'=>$d['release_id']??null,'last_seen_at'=>now(),'message'=>$d['message']??null]);
            $rows=DB::table('central_releases')->where('status','published')->orderBy('id')->get()->filter(fn($v)=>$this->eligible($v,$c,$d['version'])&&(!(bool)($d['pilot']??false)||ReleaseAudience::signed($v)!==['*']))->map(fn($v)=>$this->publicRelease($v))->values();
            $features=DB::table('central_entitlements')->where('client_id',$c->id)->where('enabled',true)->get(['module','title','version']);
            return ['available'=>$rows,'entitlements'=>$features];
        });
    }
    public function download(Request $r,int $id) {
        $v=$r->validate(['version'=>'required|string|max:24'])['version'];
        $row=DB::transaction(function()use($r,$id,$v){$c=$this->authenticated($r);$row=$this->release($id);abort_unless($this->eligible($row,$c,$v),404,'Release no longer available for this installation.');return $row;});
        $path=$this->packagePath($row->sha256);abort_unless(is_file($path),404);return response()->download($path,'pgowner-'.$row->version.'.zip',['Cache-Control'=>'private, no-store','Content-Type'=>'application/zip']);
    }
    public function businesses(Request $r): array {
        $d=$r->validate(['q'=>'nullable|string|max:100','status'=>'nullable|in:planned,active,paused,suspended,archived,pending_deletion,deleted','page'=>'nullable|integer|min:1']);
        $q=DB::table('central_clients');if(!empty($d['q']))$q->where(fn($x)=>$x->where('name','like','%'.$d['q'].'%')->orWhere('code','like','%'.$d['q'].'%'));if(!empty($d['status']))$q->where('status',$d['status']);else $q->where('status','!=','deleted');
        $page=$q->orderBy('name')->paginate(30,['id','name','code','slug','status','resume_at','delete_after','lifecycle_reason']);
        $ids=$page->getCollection()->pluck('id');$features=DB::table('central_entitlements')->whereIn('client_id',$ids)->get()->groupBy('client_id');$events=DB::table('central_lifecycle_events')->whereIn('client_id',$ids)->orderByDesc('id')->get()->groupBy('client_id');
        $page->through(function($c)use($features,$events){$c->features=$features->get($c->id,collect());$c->events=$events->get($c->id,collect())->take(10)->values();return $c;});return $page->toArray();
    }
    public function lifecycle(Request $r,int $id): array {
        $d=$r->validate(['status'=>'required|in:active,paused,suspended,archived,pending_deletion,deleted','reason'=>'required|string|max:500','resume_at'=>'nullable|date|after:now','retention_days'=>'nullable|integer|min:30|max:3650','confirmation'=>'nullable|string|max:24']);
        return DB::transaction(function()use($r,$id,$d){$c=$this->client($id);$to=$d['status'];abort_if($c->status==='deleted',409,'Registration has been permanently retired.');
            $allowed=['planned'=>['active','archived'],'active'=>['paused','suspended','archived'],'paused'=>['active','suspended','archived'],'suspended'=>['active','paused','archived'],'archived'=>['active','pending_deletion'],'pending_deletion'=>['archived','active','deleted']];abort_unless(in_array($to,$allowed[$c->status]??[],true),409,'Choose a valid next status.');
            $data=['status'=>$to,'resume_at'=>$to==='paused'?($d['resume_at']??null):null,'delete_after'=>$to==='pending_deletion'?now()->addDays($d['retention_days']??90):null,'lifecycle_reason'=>$d['reason'],'updated_at'=>now()];
            if($to==='deleted'){
                abort_unless($c->delete_after&&now()->gte(\Illuminate\Support\Carbon::parse($c->delete_after))&&($d['confirmation']??null)===$c->code,409,'Retention period must pass and the exact business code is required.');
                // Tombstone reserves code and slug and preserves FK-backed financial/audit records.
                DB::table('central_installations')->where('client_id',$id)->update(['token_hash'=>null,'updated_at'=>now()]);
                DB::table('central_support_events')->where('client_id',$id)->delete();DB::table('central_support_tickets')->where('client_id',$id)->delete();DB::table('central_support_announcements')->where('client_id',$id)->delete();
                DB::table('central_update_states')->where('client_id',$id)->delete();
                DB::table('central_entitlements')->where('client_id',$id)->update(['enabled'=>false,'notes'=>null,'updated_at'=>now()]);
                DB::table('central_lifecycle_events')->where('client_id',$id)->update(['reason'=>'Historical reason removed on retirement']);
                $data=array_merge($data,['name'=>'Retired '.$c->code,'owner_name'=>'Removed','email'=>null,'phone'=>null,'city'=>null,'hosting_provider'=>null,'notes'=>null,'directory_enabled'=>false,'lifecycle_reason'=>'Registration retired']);
            }
            DB::table('central_clients')->where('id',$id)->update($data);
            DB::table('central_lifecycle_events')->insert(['client_id'=>$id,'admin_id'=>$r->user()->id,'from_status'=>$c->status,'to_status'=>$to,'reason'=>$to==='deleted'?'Registration retired':$d['reason'],'created_at'=>now()]);$this->audit($r,'client.lifecycle.'.$to,$id);return ['ok'=>true];
        });
    }
    public function export(int $id) {
        $c=DB::table('central_clients')->where('id',$id)->first();abort_unless($c,404);
        $data=['business'=>$c,'features'=>DB::table('central_entitlements')->where('client_id',$id)->get(),'receipts'=>DB::table('central_receipts')->where('client_id',$id)->get(),'lifecycle'=>DB::table('central_lifecycle_events')->where('client_id',$id)->get()];
        return response()->json($data,200,['Content-Disposition'=>'attachment; filename="'.$c->code.'-registry.json"','Cache-Control'=>'no-store']);
    }
    public function feature(Request $r,int $id): array {
        $d=$r->validate(['module'=>'required|string|max:64|regex:/^[a-z][a-z0-9_-]+$/','title'=>'required|string|max:150','version'=>'nullable|string|max:24','enabled'=>'required|boolean','price_paise'=>'required|integer|min:0|max:10000000000','payment_status'=>'required|in:unpaid,partial,paid,waived','development_status'=>'required|in:requested,in_progress,delivered','notes'=>'nullable|string|max:2000']);
        abort_if(!empty($d['version'])&&!UpdatePackage::version($d['version']),422,'Invalid module version.');
        abort_if($d['enabled']&&($d['development_status']!=='delivered'||empty($d['version'])),422,'A delivered module version is required before enabling.');
        return DB::transaction(function()use($r,$id,$d){$c=$this->client($id);abort_if(in_array($c->status,['deleted','pending_deletion'],true),409);$key=['client_id'=>$id,'module'=>$d['module']];$old=DB::table('central_entitlements')->where($key)->first();DB::table('central_entitlements')->updateOrInsert($key,$d+['created_at'=>$old->created_at??now(),'updated_at'=>now()]);$this->audit($r,'client.feature.updated',$id);return ['ok'=>true];});
    }
}
