#!/usr/bin/env python3
import pathlib,tempfile,subprocess,zipfile,json,hashlib,sys
root=pathlib.Path(__file__).resolve().parents[1]
def run(*args,ok=True):
 p=subprocess.run([str(a) for a in args],capture_output=True,text=True)
 if (p.returncode==0)!=ok:raise AssertionError(p.stdout+p.stderr)
 return p.stdout
with tempfile.TemporaryDirectory() as td:
 d=pathlib.Path(td);src=d/'app';out=d/'out';src.mkdir();out.mkdir();(src/'assets').mkdir()
 (src/'index.html').write_text('<script type="module" src="/app/assets/index.js"></script>');(src/'assets/index.js').write_text('console.log("pilot")')
 key=d/'key.pem';pub=d/'pub';run('openssl','genpkey','-algorithm','RSA','-pkeyopt','rsa_keygen_bits:2048','-out',key);run('openssl','pkey','-in',key,'-pubout','-out',pub)
 builder=root/'scripts/package-update.py';run(sys.executable,builder,'1.0.1','1.0.0','PG-TEST000001',src,key,out)
 good=out/'pgowner-update-1.0.1.zip';bad=d/'modified.zip';bad2=d/'wrong-audience.zip'
 with zipfile.ZipFile(good) as z:
  original={n:z.read(n) for n in z.namelist()};m=json.loads(original['manifest.json']);assert m['audience']==['PG-TEST000001'];assert m['from']=='1.0.0' and m['version']=='1.0.1';assert all(hashlib.sha256(original['files/'+n]).hexdigest()==e['sha256'] for n,e in m['files'].items())
  (d/'manifest').write_bytes(original['manifest.json']);(d/'sig').write_bytes(original['signature.bin']);run('openssl','dgst','-sha256','-verify',pub,'-signature',d/'sig',d/'manifest')
  with zipfile.ZipFile(bad,'w') as z2:
   for n,b in original.items():z2.writestr(n,b'evil' if n=='files/assets/index.js' else b)
  m['audience']=['*'];modified=json.dumps(m).encode();(d/'manifest').write_bytes(modified);run('openssl','dgst','-sha256','-verify',pub,'-signature',d/'sig',d/'manifest',ok=False)
  with zipfile.ZipFile(bad2,'w') as z2:
   for n,b in original.items():z2.writestr(n,modified if n=='manifest.json' else b)
 print('PASS real signed ZIP, manifest checksums and tampered audience signature rejection')
 run(sys.executable,builder,'1.0.0','1.0.1','--all',src,key,out,ok=False)
 run(sys.executable,builder,'1.0.2','1.0.0','PG-TEST000001,PG-TEST000001',src,key,out,ok=False)
 (src/'.env').write_text('PRIVATE');run(sys.executable,builder,'1.0.2','1.0.0','--all',src,key,out,ok=False);(src/'.env').unlink()
 (src/'bad.php').write_text('<?php');run(sys.executable,builder,'1.0.2','1.0.0','--all',src,key,out,ok=False);(src/'bad.php').unlink()
 (src/'link.js').symlink_to(src/'assets/index.js');run(sys.executable,builder,'1.0.2','1.0.0','--all',src,key,out,ok=False)
 print('PASS downgrade, duplicate recipients, private file, PHP source and symlink rejection')
 print(run('php',root/'tests/step04-validator.php',good,pub,bad,bad2),end='')
