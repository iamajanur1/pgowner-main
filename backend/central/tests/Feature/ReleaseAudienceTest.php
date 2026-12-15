<?php
namespace Tests\Feature;

use App\Models\CentralAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

final class ReleaseAudienceTest extends TestCase
{
    use RefreshDatabase;
    private string $sandbox;
    private $privateKey;
    protected function setUp(): void
    {
        parent::setUp();
        $this->sandbox=sys_get_temp_dir().'/pg42-'.bin2hex(random_bytes(10));
        mkdir($this->sandbox,0700,true);
        mkdir($this->sandbox.'/config',0700);
        mkdir($this->sandbox.'/storage',0700);
        // Use temporary trust and storage; never replace the real signing key or release files.
        $this->app->useConfigPath($this->sandbox.'/config');
        $this->app->useStoragePath($this->sandbox.'/storage');
        $this->privateKey=openssl_pkey_new(['private_key_bits'=>2048,'private_key_type'=>OPENSSL_KEYTYPE_RSA]);
        file_put_contents($this->sandbox.'/config/pg-update-public.pub',openssl_pkey_get_details($this->privateKey)['key']);
    }
    protected function tearDown(): void
    {
        if(isset($this->sandbox))File::deleteDirectory($this->sandbox);
        parent::tearDown();
    }
    private function signIn():void
    {
        $this->actingAs(CentralAdmin::create(['name'=>'Test administrator','email'=>'step42@example.test','password'=>Hash::make('test-only-password')]));
    }
    private function register(string $slug):array
    {
        $c=$this->postJson('/api/central/admin/clients',['name'=>$slug,'slug'=>$slug,'owner_name'=>'Test owner','status'=>'active','directory_enabled'=>false])->assertOk()->json();
        $c['token']=$this->postJson('/api/central/admin/support/installations/'.$c['id'].'/token')->assertOk()->json('token');
        return $c;
    }
    private function draft(array $audience):int
    {
        $html='<html><body>Test build</body></html>';
        $manifest=json_encode(['format'=>1,'kind'=>'frontend','version'=>'1.0.2','from'=>'1.0.1','audience'=>$audience,'files'=>['index.html'=>['size'=>strlen($html),'sha256'=>hash('sha256',$html)]]],JSON_THROW_ON_ERROR);
        openssl_sign($manifest,$signature,$this->privateKey,OPENSSL_ALGO_SHA256);
        $path=$this->sandbox.'/fixture.zip';$zip=new \ZipArchive();$zip->open($path,\ZipArchive::CREATE|\ZipArchive::OVERWRITE);
        $zip->addFromString('manifest.json',$manifest);$zip->addFromString('signature.bin',$signature);$zip->addFromString('files/index.html',$html);$zip->close();
        return $this->postJson('/api/central/admin/updates/release',['title'=>'Test release','notes'=>'Test only','category'=>'bugfix','package'=>base64_encode(file_get_contents($path))])->assertOk()->json('id');
    }
    private function check(array $c,bool $pilot=false)
    {
        return $this->postJson('/api/central/installations/updates/check',['version'=>'1.0.1','status'=>'idle','pilot'=>$pilot],['X-PG-Client'=>$c['code'],'Authorization'=>'Bearer '.$c['token']]);
    }
    private function download(array $c,int $id)
    {
        return $this->postJson('/api/central/installations/updates/download/'.$id,['version'=>'1.0.1'],['X-PG-Client'=>$c['code'],'Authorization'=>'Bearer '.$c['token']]);
    }
    public function test_signed_audience_can_be_narrowed_but_not_expanded():void
    {
        $this->signIn();$a=$this->register('step42-a');$b=$this->register('step42-b');$c=$this->register('step42-c');
        $id=$this->draft([$a['code'],$b['code']]);$path='/api/central/admin/updates/release/'.$id;
        $this->getJson($path.'/audience')->assertOk()->assertJsonPath('active_count',2)->assertJsonCount(2,'clients.data');
        $this->postJson($path.'/status',['status'=>'published','scope'=>'exclusive','recipients'=>[$c['code']]])->assertUnprocessable();
        $this->postJson($path.'/status',['status'=>'published','scope'=>'all','recipients'=>[]])->assertUnprocessable();
        $this->postJson($path.'/status',['status'=>'published','scope'=>'exclusive','recipients'=>[$a['code']]])->assertOk();
        $this->assertSame([$a['code']],json_decode(DB::table('central_releases')->where('id',$id)->value('audience'),true));
        $this->assertSame([$a['code'],$b['code']],json_decode(DB::table('central_releases')->where('id',$id)->value('signed_audience'),true));
        $this->check($a,true)->assertOk()->assertJsonCount(1,'available');$this->check($b)->assertOk()->assertJsonCount(0,'available');$this->check($c)->assertOk()->assertJsonCount(0,'available');
        $this->download($a,$id)->assertOk();$this->download($b,$id)->assertNotFound();
        $this->postJson($path.'/status',['status'=>'withdrawn'])->assertOk();$this->download($a,$id)->assertNotFound();
    }
    public function test_global_signature_can_use_selected_distribution_but_not_private_pilot():void
    {
        $this->signIn();$a=$this->register('global-a');$b=$this->register('global-b');$id=$this->draft(['*']);$path='/api/central/admin/updates/release/'.$id.'/status';
        $this->postJson($path,['status'=>'published','scope'=>'pilot','recipients'=>[$a['code']]])->assertUnprocessable();
        $this->postJson($path,['status'=>'published','scope'=>'exclusive','recipients'=>[$a['code']]])->assertOk();
        $this->check($a)->assertOk()->assertJsonCount(1,'available');$this->check($a,true)->assertOk()->assertJsonCount(0,'available');$this->check($b)->assertOk()->assertJsonCount(0,'available');
    }
    public function test_catalogue_is_reusable_and_entitlements_remain_client_specific():void
    {
        $this->signIn();$a=$this->register('feature-a');$b=$this->register('feature-b');
        $this->postJson('/api/central/admin/updates/catalogue',['module'=>'test-addon','title'=>'Test add-on'])->assertOk();
        $this->postJson('/api/central/admin/updates/catalogue',['module'=>'test-addon','title'=>'Duplicate'])->assertUnprocessable();
        $this->getJson('/api/central/admin/updates/catalogue')->assertOk()->assertJsonFragment(['module'=>'test-addon']);
        $data=['module'=>'test-addon','title'=>'Test add-on','price_paise'=>500000,'payment_status'=>'paid','development_status'=>'requested','version'=>null,'enabled'=>true];
        $path='/api/central/admin/updates/business/'.$a['id'].'/feature';
        $this->postJson($path,$data)->assertUnprocessable();
        $this->postJson($path,array_merge($data,['development_status'=>'delivered','version'=>'1.0.0']))->assertOk();
        $this->check($a)->assertOk()->assertJsonCount(1,'entitlements');$this->check($b)->assertOk()->assertJsonCount(0,'entitlements');
        $this->postJson($path,array_merge($data,['development_status'=>'delivered','version'=>'1.0.0','enabled'=>false]))->assertOk();
        $this->check($a)->assertOk()->assertJsonCount(0,'entitlements');
    }
}
