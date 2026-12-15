<?php
namespace App\Services;

/** A deliberately narrow package format: signed, complete, immutable frontend builds. */
final class UpdatePackage
{
    public const LIMIT = 25 * 1024 * 1024;
    public static function version(string $v): bool { return preg_match('/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/D', $v) === 1; }
    public static function bases(array $m): array { $v=$m['from']??null;return is_string($v)?[$v]:(is_array($v)&&array_is_list($v)?$v:[]); }
    public static function path(string $path): bool {
        return strlen($path)<=200 && preg_match('#^(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(?:html|js|css|svg|png|webp|jpg|jpeg|ico|woff2?|json|txt)$#D',$path)===1 && !str_contains($path,'..');
    }
    public static function inspect(string $file, string $key, ?string $dest=null): array {
        if (!class_exists(\ZipArchive::class) || !function_exists('openssl_verify') || !is_file($key) || filesize($file)>self::LIMIT) throw new \RuntimeException('ZIP, OpenSSL, trusted key and a package under 25 MB are required.');
        $zip=new \ZipArchive(); if($zip->open($file,\ZipArchive::RDONLY)!==true) throw new \RuntimeException('Invalid ZIP.');
        try {
            if($zip->numFiles<3 || $zip->numFiles>1002) throw new \RuntimeException('Invalid package entry count.');
            $manifest=$zip->getFromName('manifest.json',262145); $sig=$zip->getFromName('signature.bin',8193);
            if(!is_string($manifest)||strlen($manifest)>262144||!is_string($sig)||strlen($sig)>8192||openssl_verify($manifest,$sig,file_get_contents($key),OPENSSL_ALGO_SHA256)!==1) throw new \RuntimeException('Package signature is invalid.');
            $m=json_decode($manifest,true,32,JSON_THROW_ON_ERROR);
            if(!is_array($m)||($m['format']??null)!==1||($m['kind']??null)!=='frontend'||!is_string($m['version']??null)||!self::version($m['version'])||!is_array($m['files']??null)||count($m['files'])!==$zip->numFiles-2||!isset($m['files']['index.html'])) throw new \RuntimeException('Invalid release manifest.');
            $bases=self::bases($m);if(!$bases||count($bases)>8)throw new \RuntimeException('One to eight compatible base versions required.');
            foreach($bases as $base)if(!is_string($base)||!self::version($base)||version_compare($m['version'],$base,'<=')||count(array_keys($bases,$base,true))!==1)throw new \RuntimeException('Invalid base version or downgrade.');
            $audience=$m['audience']??null;
            if(!is_array($audience)||!array_is_list($audience)||count($audience)>5000||(!$audience)||($audience!==['*']&&count(array_unique($audience))!==count($audience))) throw new \RuntimeException('Invalid audience.');
            foreach($audience as $code) if(!is_string($code)||($audience!==['*']&&!preg_match('/^PG-[A-Z0-9]{10}$/D',$code))) throw new \RuntimeException('Invalid audience code.');
            $seen=[];$total=0;
            for($i=0;$i<$zip->numFiles;$i++){
                $s=$zip->statIndex($i);$n=$s['name'];
                if(isset($seen[$n]))throw new \RuntimeException('Duplicate archive entry.');$seen[$n]=true;
                if(in_array($n,['manifest.json','signature.bin'],true))continue;
                $p=substr($n,6);$entry=$m['files'][$p]??null;
                if(!str_starts_with($n,'files/')||!self::path($p)||!is_array($entry)||!is_int($entry['size']??null)||$entry['size']!==$s['size']||!is_string($entry['sha256']??null)||!preg_match('/^[a-f0-9]{64}$/D',$entry['sha256']))throw new \RuntimeException('Unexpected package file.');
                $total+=$s['size'];if($total>self::LIMIT)throw new \RuntimeException('Expanded package too large.');
                $bytes=$zip->getFromIndex($i);if(!is_string($bytes)||!hash_equals($entry['sha256'],hash('sha256',$bytes)))throw new \RuntimeException('Package checksum mismatch.');
                if($dest!==null){$target=$dest.'/'.$p;if(!is_dir(dirname($target))&&!mkdir(dirname($target),0755,true))throw new \RuntimeException('Cannot create staging directory.');if(file_put_contents($target,$bytes,LOCK_EX)!==strlen($bytes))throw new \RuntimeException('Cannot write staging file.');}
            }
            return $m;
        } finally {$zip->close();}
    }
    public static function eligible(array $m,string $code,string $version): bool {return in_array($version,self::bases($m),true) && ($m['audience']===['*']||in_array($code,$m['audience'],true));}
}
