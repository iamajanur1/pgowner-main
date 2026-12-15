<?php
namespace App\Services;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Carbon;

final class ClientUpdates
{
    public static function enabled(): bool {
        if(config('pg.public_demo')||config('pg.demo_enabled'))return false;
        if(SoftwareSupport::enabled())return true;
        // Explicit local pilot pairing. A shared/public demo is never eligible.
        if(!app()->environment('local','testing')||config('software_support.mode')!=='demo'||!config('pg_updates.pilot'))return false;
        $url=parse_url((string)config('software_support.api_url'));
        return $url && ($url['scheme']??'')==='http' && in_array($url['host']??'',['localhost','127.0.0.1'],true) && ($url['path']??'')==='/api/central/installations' && !isset($url['user']) && !isset($url['pass']) && !isset($url['query']) && !isset($url['fragment']) && preg_match('/^PG-[A-Z0-9]{10}$/D',(string)config('software_support.client_code')) && preg_match('/^[a-f0-9]{64}$/D',(string)config('software_support.token'));
    }
    public static function state(): object {
        if(!($existing=DB::table('pg_update_state')->where('id',1)->first())){
            $baseline=(string)config('pg_updates.base_version','1.0.0');if(!UpdatePackage::version($baseline))throw new \RuntimeException('Invalid initial software version.');
            DB::table('pg_update_state')->insertOrIgnore(['id'=>1,'version'=>$baseline]);
        }else return $existing;
        return DB::table('pg_update_state')->where('id',1)->first();
    }
    private static function root(): string {return storage_path('app/private/pg-updates');}
    private static function key(): string {return config_path('pg-update-public.pub');}
    private static function job() {return DB::table('pg_update_jobs')->latest('id')->first();}
    private static function request() {
        if(!self::enabled())throw new \RuntimeException('This installation is not paired for updates.');
        return Http::withToken((string)config('software_support.token'))->withHeaders(['X-PG-Client'=>config('software_support.client_code')])->withOptions(['allow_redirects'=>false])->connectTimeout(5)->timeout(35);
    }
    private static function endpoint(string $path): string {return rtrim(config('software_support.api_url'),'/').'/updates/'.$path;}
    public static function refresh(): void {
        $s=self::state();$job=self::job();
        try{
            $d=self::request()->acceptJson()->post(self::endpoint('check'),['version'=>$s->version,'status'=>$job->status??'idle','release_id'=>$job->release_id??null,'message'=>$job->message??null,'pilot'=>config('software_support.mode')==='demo'])->throw()->json();
            if(!is_array($d['available']??null)||!is_array($d['entitlements']??null))throw new \RuntimeException('Invalid central response.');
            DB::table('pg_update_state')->where('id',1)->update(['available'=>json_encode($d['available'],JSON_THROW_ON_ERROR),'entitlements'=>json_encode($d['entitlements'],JSON_THROW_ON_ERROR),'checked_at'=>now(),'error'=>null]);
        }catch(\Throwable $e){
            // Fail closed for new updates and grants; core operations continue offline.
            DB::table('pg_update_state')->where('id',1)->update(['available'=>null,'entitlements'=>null,'checked_at'=>now(),'error'=>'Cannot reach update service or commercial services are inactive.']);
        }
    }
    public static function ready(): bool {
        $s=self::state();return self::enabled()&&class_exists(\ZipArchive::class)&&function_exists('openssl_verify')&&is_file(self::key())&&$s->worker_at&&Carbon::parse($s->worker_at)->gt(now()->subMinutes(3));
    }
    public static function snapshot(): array {
        $s=self::state();return ['configured'=>self::enabled(),'worker_ready'=>self::ready(),'version'=>$s->version,'available'=>self::enabled()?json_decode($s->available??'[]',true):[],'features'=>self::enabled()?json_decode($s->entitlements??'[]',true):[],'checked_at'=>$s->checked_at,'error'=>$s->error,'history'=>DB::table('pg_update_jobs')->latest('id')->limit(20)->get()];
    }
    /** Optional future module controllers must call this AND check their own role and installed module version. */
    public static function hasFeature(string $module,string $installed): bool {
        if(!self::enabled())return false;$s=self::state();
        if(!$s->checked_at||Carbon::parse($s->checked_at)->lt(now()->subDay()))return false;
        foreach(json_decode($s->entitlements??'[]',true) as $f)if($f['module']===$module&&$f['version']===$installed)return true;
        return false;
    }
    public static function queue(int $id): void {
        abort_unless(self::ready(),409,'Update worker is not ready. Contact your administrator.');
        self::refresh();
        DB::transaction(function()use($id){$s=DB::table('pg_update_state')->where('id',1)->lockForUpdate()->first();
            abort_if(DB::table('pg_update_jobs')->whereIn('status',['queued','running'])->exists(),409,'An update is already queued or running.');
            $r=collect(json_decode($s->available??'[]',true))->firstWhere('id',$id);abort_unless($r&&in_array($s->version,$r['from_versions']??[],true),409,'Update is no longer available. Check again.');
            DB::table('pg_update_jobs')->insert(['release_id'=>$id,'from_version'=>$s->version,'version'=>$r['version'],'status'=>'queued','created_at'=>now(),'updated_at'=>now()]);
        });
    }
    private static function status(int $id,string $status,string $message): void {DB::table('pg_update_jobs')->where('id',$id)->update(['status'=>$status,'message'=>$message,'updated_at'=>now()]);}
    private static function checkPaths(string $work): void {
        $public=public_path();$app=public_path('app');
        if(!is_dir($app)||!is_file($app.'/index.html')||is_link($app)||is_link($public)||!is_writable($public)||!is_writable($work)||stat($work)['dev']!==stat($public)['dev'])throw new \RuntimeException('Frontend directories must be writable on the same filesystem.');
        if(disk_free_space($work)<150*1024*1024)throw new \RuntimeException('At least 150 MB free disk space is required.');
        foreach(new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($app,\FilesystemIterator::SKIP_DOTS),\RecursiveIteratorIterator::SELF_FIRST) as $entry)if($entry->isLink())throw new \RuntimeException('Symlinks are not supported in managed frontend files.');
    }
    private static function restore(object $job,string $work): void {
        $old=$work.'/old';$app=public_path('app');$failed=$work.'/failed';
        if(is_dir($old)){
            if(is_dir($app)){if(file_exists($failed)||!rename($app,$failed))throw new \RuntimeException('Could not move failed frontend. Manual recovery required.');}
            if(!rename($old,$app))throw new \RuntimeException('Could not restore previous frontend. Manual recovery required.');
        }
        if(!is_file($app.'/index.html'))throw new \RuntimeException('Previous frontend missing. Manual recovery required.');
        if(is_file($work.'/maintenance')){if(Artisan::call('up')!==0)throw new \RuntimeException('Could not leave maintenance mode.');unlink($work.'/maintenance');}
        self::status($job->id,'recovered','Previous frontend restored.');
    }
    private static function runJob(object $job): void {
        $work=self::root().'/job-'.$job->id;
        if(!is_dir($work)&&!mkdir($work,0700,true))throw new \RuntimeException('Cannot create recovery directory.');
        if(is_link($work))throw new \RuntimeException('Unsafe recovery directory.');
        // A running job from a prior process is interrupted, not a new installation.
        if($job->status==='running'){self::restore($job,$work);return;}
        self::status($job->id,'running','Checking compatibility');
        try {
            if(app()->isDownForMaintenance())throw new \RuntimeException('Application is already in maintenance mode.');
            if(!self::enabled()||!class_exists(\ZipArchive::class)||!is_file(self::key()))throw new \RuntimeException('Required ZIP extension or trusted key is missing.');
            self::checkPaths($work);
            self::refresh();$s=self::state();$r=collect(json_decode($s->available??'[]',true))->firstWhere('id',$job->release_id);
            if(!$r||$s->version!==$job->from_version||$r['version']!==$job->version)throw new \RuntimeException('Release withdrawn, incompatible or not authorized.');
            self::status($job->id,'running','Downloading and verifying signed package');
            $zip=$work.'/release.zip';self::request()->sink($zip)->post(self::endpoint('download/'.$job->release_id),['version'=>$s->version])->throw();
            if(!is_file($zip)||filesize($zip)!==(int)$r['bytes']||!hash_equals($r['sha256'],hash_file('sha256',$zip)))throw new \RuntimeException('Downloaded package checksum mismatch.');
            $stage=$work.'/stage';if(!mkdir($stage,0755))throw new \RuntimeException('Staging directory already exists.');
            $m=UpdatePackage::inspect($zip,self::key(),$stage);
            chmod($stage,0755);foreach(new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($stage,\FilesystemIterator::SKIP_DOTS),\RecursiveIteratorIterator::SELF_FIRST) as $entry)if(!chmod($entry->getPathname(),$entry->isDir()?0755:0644))throw new \RuntimeException('Could not set frontend permissions.');
            if(!UpdatePackage::eligible($m,config('software_support.client_code'),$s->version)||$m['version']!==$job->version||(config('software_support.mode')==='demo'&&$m['audience']===['*']))throw new \RuntimeException('Signed release does not match this installation.');
            if(!is_file($stage.'/index.html')||filesize($stage.'/index.html')===0)throw new \RuntimeException('Frontend entry point missing.');
            $html=file_get_contents($stage.'/index.html');preg_match_all("~(?:src|href)=[\"']/app/([^\"']+)[\"']~",$html,$refs);
            if(!count($refs[1]))throw new \RuntimeException('Compiled frontend assets missing.');
            foreach($refs[1] as $ref)if(!isset($m['files'][$ref]))throw new \RuntimeException('Frontend entry references a missing asset.');
            // Recheck immediately before installation, so a paused business or withdrawn release is rejected.
            self::refresh();if(!collect(json_decode(self::state()->available??'[]',true))->firstWhere('id',$job->release_id))throw new \RuntimeException('Release is no longer authorized.');
            self::status($job->id,'running','Backing up and replacing frontend');
            if(file_put_contents($work.'/maintenance','owned',LOCK_EX)===false)throw new \RuntimeException('Could not create recovery journal.');
            if(Artisan::call('down',['--retry'=>60])!==0)throw new \RuntimeException('Could not enable maintenance mode.');
            if(!rename(public_path('app'),$work.'/old'))throw new \RuntimeException('Could not preserve previous frontend.');
            if(!rename($stage,public_path('app')))throw new \RuntimeException('Could not activate frontend.');
            self::status($job->id,'running','Checking installed files');
            foreach($m['files'] as $path=>$entry)if(!is_file(public_path('app/'.$path))||!hash_equals($entry['sha256'],hash_file('sha256',public_path('app/'.$path))))throw new \RuntimeException('Installed file health check failed.');
            DB::select('SELECT 1');
            // Atomic version/job commit. Recovery never rolls back a committed version.
            DB::transaction(function()use($job){DB::table('pg_update_state')->where('id',1)->update(['version'=>$job->version,'available'=>null]);self::status($job->id,'succeeded','Frontend installed. Refresh the application.');});
            if(Artisan::call('up')===0)unlink($work.'/maintenance');
            // The existing service worker caches only the offline page. New Vite asset hashes are fetched on reload.
            @unlink($zip);
        } catch(\Throwable $e){
            $current=DB::table('pg_update_jobs')->where('id',$job->id)->first();if($current->status==='succeeded')return;
            if(is_dir($work.'/old')||is_file($work.'/maintenance')){self::restore($job,$work);}
            else self::status($job->id,'failed','Preflight or download failed; existing application unchanged.');
        }
    }
    public static function worker(bool $recoverOnly=false): void {
        if(config('pg.public_demo'))return;
        $root=self::root();if(!is_dir($root)&&!mkdir($root,0700,true))throw new \RuntimeException('Cannot create update directory.');
        $lock=fopen($root.'/worker.lock','c');if(!$lock)throw new \RuntimeException('Cannot open worker lock.');
        if(!flock($lock,LOCK_EX|LOCK_NB)){fclose($lock);return;}
        try{
            self::state();DB::table('pg_update_state')->where('id',1)->update(['worker_at'=>now()]);
            $job=self::job();
            if($job&&$job->status==='succeeded'&&is_file($root.'/job-'.$job->id.'/maintenance')){if(Artisan::call('up')===0)unlink($root.'/job-'.$job->id.'/maintenance');}
            if($job&&($job->status==='running'||(!$recoverOnly&&$job->status==='queued'))){self::runJob($job);self::refresh();}
            elseif(self::enabled()){$s=self::state();if(!$s->checked_at||Carbon::parse($s->checked_at)->lt(now()->subMinutes(15)))self::refresh();}
            DB::table('pg_update_state')->where('id',1)->update(['worker_at'=>now()]);
        }finally{flock($lock,LOCK_UN);fclose($lock);}
    }
}
