<?php
require __DIR__.'/../backend/central/app/Services/ReleaseAudience.php';
use App\Services\ReleaseAudience as A;
$a='PG-AAAAAAAAAA';$b='PG-BBBBBBBBBB';$c='PG-CCCCCCCCCC';$n=0;
function same($actual,$expected):void {global $n;if($actual!==$expected)throw new RuntimeException('Unexpected result');$n++;}
function rejects(callable $f):void {global $n;try{$f();}catch(InvalidArgumentException $e){$n++;return;}throw new RuntimeException('Invalid audience accepted');}
same(A::resolve([$a,$b],'exclusive',[$a],[$a,$b],'bugfix'),[$a]);
same(A::resolve(['*'],'selected',[$a,$b],['*'],'bugfix'),[$a,$b]);
same(A::resolve(['*'],'all',[],['*'],'bugfix'),['*']);
same(A::resolve([$a,$b],'pilot',[$a],[$a,$b],'pilot'),[$a]);
same(A::resolve([$a],null,[],[$a],'bugfix'),[$a]);
same(A::signed((object)['audience'=>json_encode([$a])]),[$a]);
same(A::signed((object)['audience'=>json_encode([$a]),'signed_audience'=>json_encode([$a,$b])]),[$a,$b]);
same(A::allows([$a],$b),false);
rejects(fn()=>A::resolve([$a],'exclusive',[$b],[$a],'bugfix'));
rejects(fn()=>A::resolve([$a],'all',[],[$a],'bugfix'));
rejects(fn()=>A::resolve([$a,$b],'selected',[$a],[$a,$b],'bugfix'));
rejects(fn()=>A::resolve([$a,$b],'exclusive',[$a,$b],[$a,$b],'bugfix'));
rejects(fn()=>A::resolve([$a,$b],'selected',[$a,$a],[$a,$b],'bugfix'));
rejects(fn()=>A::resolve([$a,$b],'selected',[$a,$c],[$a,$b],'bugfix'));
rejects(fn()=>A::resolve(['*'],'pilot',[$a],['*'],'bugfix'));
rejects(fn()=>A::resolve(['*'],'all',[],['*'],'pilot'));
rejects(fn()=>A::resolve([$a],'exclusive',[$a],[$a],'pilot'));
rejects(fn()=>A::resolve(['*'],'exclusive',[],['*'],'bugfix'));
rejects(fn()=>A::resolve(['*'],'exclusive',['*'],['*'],'bugfix'));
rejects(fn()=>A::resolve(['*'],'selected',[$a,'invalid'],['*'],'bugfix'));
echo "$n release audience checks passed.\n";
