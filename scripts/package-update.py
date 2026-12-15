#!/usr/bin/env python3
"""Build a signed, recipient-bound full frontend archive; no secrets or source PHP."""
import hashlib,json,pathlib,re,subprocess,sys,tempfile,zipfile
version,base,scope,source,key,out=sys.argv[1:]
semver=re.compile(r'(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\Z')
bases=base.split(',')
if not semver.fullmatch(version) or not 1<=len(bases)<=8 or len(set(bases))!=len(bases) or any(not semver.fullmatch(b) or tuple(map(int,version.split('.')))<=tuple(map(int,b.split('.'))) for b in bases):raise SystemExit('Invalid version or downgrade.')
aud=['*'] if scope=='--all' else scope.split(',')
if aud!=['*'] and (len(aud)>5000 or len(aud)!=len(set(aud)) or any(not re.fullmatch(r'PG-[A-Z0-9]{10}',c) for c in aud)):raise SystemExit('Use --all or exact comma-separated business codes.')
root=pathlib.Path(source); dest=pathlib.Path(out)/f'pgowner-update-{version}.zip'
if dest.exists():raise SystemExit('Release package already exists. Choose a new version.')
allowed=re.compile(r'(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(?:html|js|css|svg|png|webp|jpg|jpeg|ico|woff2?|json|txt)\Z')
files={};payload={};size=0
for p in sorted(root.rglob('*')):
 if p.is_symlink():raise SystemExit('Symlinks are not allowed.')
 if not p.is_file():continue
 name=p.relative_to(root).as_posix()
 if len(name)>200 or '..' in name or not allowed.fullmatch(name):raise SystemExit(f'Unsupported asset: {name}')
 b=p.read_bytes();size+=len(b)
 if size>25*1024*1024:raise SystemExit('Expanded package exceeds 25 MB.')
 files[name]={'size':len(b),'sha256':hashlib.sha256(b).hexdigest()};payload[name]=b
if not files.get('index.html') or not 1<=len(files)<=1000:raise SystemExit('Invalid frontend build.')
manifest=json.dumps({'format':1,'kind':'frontend','from':bases[0] if len(bases)==1 else bases,'version':version,'audience':aud,'files':files},sort_keys=True,separators=(',',':')).encode()
if len(manifest)>262144:raise SystemExit('Manifest too large.')
with tempfile.TemporaryDirectory() as d:
 m=pathlib.Path(d)/'manifest.json';s=pathlib.Path(d)/'signature.bin';m.write_bytes(manifest)
 subprocess.run(['openssl','dgst','-sha256','-sign',key,'-out',str(s),str(m)],check=True)
 try:
  with zipfile.ZipFile(dest,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
   z.writestr('manifest.json',manifest);z.writestr('signature.bin',s.read_bytes())
   for name,b in payload.items():z.writestr('files/'+name,b)
  if dest.stat().st_size>25*1024*1024:raise ValueError('ZIP exceeds 25 MB.')
 except Exception:
  dest.unlink(missing_ok=True);raise
print(f'Signed frontend release: {dest}\nAudience: {", ".join(aud)}\nBase: {base} → {version}')
