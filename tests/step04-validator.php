<?php
// Run through tests/step04-package.py. A native ZipArchive installation exercises actual PHP validation.
require __DIR__.'/../backend/app/Services/UpdatePackage.php';
use App\Services\UpdatePackage as P;
function check(bool $ok,string $label): void {if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
check(P::version('1.0.1')&&!P::version('01.0.1')&&!P::version('1.0.1-rc'), 'strict version validation');
check(P::path('assets/index-X12.js')&&!P::path('../.env')&&!P::path('assets/a.php')&&!P::path('assets/../a.js')&&!P::path('/index.html'),'file allowlist');
check(P::eligible(['from'=>'1.0.0','audience'=>['PG-TEST000001']],'PG-TEST000001','1.0.0'),'authorized client');
check(!P::eligible(['from'=>'1.0.0','audience'=>['PG-TEST000001']],'PG-TEST000002','1.0.0'),'wrong client');
check(!P::eligible(['from'=>'1.0.0','audience'=>['*']],'PG-TEST000001','1.0.1'),'wrong base version');
check(P::eligible(['from'=>['1.0.0','1.0.1'],'audience'=>['*']],'PG-TEST000001','1.0.1'),'multiple compatible base versions');
if(!class_exists(ZipArchive::class)){echo "SKIP native ZIP validator: PHP zip extension unavailable.\n";exit(0);}
if($argc!==5)throw new RuntimeException('Expected good zip, public key, modified zip, tampered manifest zip.');
$m=P::inspect($argv[1],$argv[2]);check($m['version']==='1.0.1','native ZIP signature and payload verification');
foreach([$argv[3],$argv[4]] as $bad){$failed=false;try{P::inspect($bad,$argv[2]);}catch(Throwable){$failed=true;}check($failed,'reject modified package');}
