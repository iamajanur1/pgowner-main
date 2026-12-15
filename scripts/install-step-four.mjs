import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const mode=process.argv[2]||'source';
if(!['source','demo','central'].includes(mode))throw Error('Use source, demo or central.');
const edits=new Map();
function update(file,fn){const p=path.join(root,file);const before=fs.readFileSync(p,'utf8');edits.set(p,{before,after:fn(before)});}
function insert(s,anchor,next,marker){if(s.includes(marker))return s;if(s.split(anchor).length!==2)throw Error(`Integration anchor missing or ambiguous: ${anchor}`);return s.replace(anchor,()=>next);}
function replace(s,anchor,next){if(s.includes(next))return s;if(s.split(anchor).length!==2)throw Error(`Integration anchor missing or ambiguous: ${anchor}`);return s.replace(anchor,()=>next);}
const client=mode==='demo'?'releases/pwa-demo':'backend';
const central=mode==='central'?'releases/central':'backend/central';
if(mode!=='central'){
 update(`${client}/routes/web.php`,s=>insert(s,"Route::get('/tenant/profile',", "require __DIR__.'/updates.php';\n        Route::get('/tenant/profile',", "require __DIR__.'/updates.php';"));
 update(`${client}/routes/console.php`,s=>s.includes("require __DIR__.'/update-console.php';")?s:s.trimEnd()+"\n\nrequire __DIR__.'/update-console.php';\n");
}
if(mode!=='demo'){
 update(`${central}/routes/web.php`,s=>insert(s,"require __DIR__.'/support.php';","require __DIR__.'/support.php';\nrequire __DIR__.'/updates.php';","require __DIR__.'/updates.php';"));
 update(`${central}/bootstrap/app.php`,s=>insert(s,'->withCommands([','->withCommands([App\\Console\\Commands\\ResumeBusinesses::class, ','ResumeBusinesses::class'));
 update(`${central}/app/Http/Controllers/InstallationController.php`,s=>s.replaceAll("$client->status!=='archived'","$client->status==='active'").replaceAll("$c->status!=='archived'","$c->status==='active'"));
 update(`${central}/app/Http/Controllers/SupportAdminController.php`,s=>s.replaceAll("$c->status==='archived',409,'Archived business.'","!in_array($c->status,['planned','active'],true),409,'Only planned or active businesses can pair.'").replaceAll("->where('c.status','!=','archived')","->where('c.status','active')"));
 update(`${central}/app/Http/Controllers/RegistryController.php`,s=>{
   s=replace(s,"private const STATUSES = ['planned','active','paused','archived'];","private const STATUSES = ['planned','active','paused','suspended','archived','pending_deletion','deleted'];");
   const i=s.indexOf('public function clients('), j=s.indexOf('private function clientData(');if(i<0||j<=i)throw Error('Unexpected registry layout.');
   s=s.slice(0,i)+replace(s.slice(i,j),"if ($status) $q->where('status',$status);","if ($status) $q->where('status',$status); else $q->where('status','!=','deleted');")+s.slice(j);
   s=replace(s,"if ($id === null) { $id=DB::table('central_clients')->insertGetId", "if ($id === null) { abort_unless(in_array($data['status'],['planned','active'],true),422,'Register a planned or active business.'); $id=DB::table('central_clients')->insertGetId");
   s=replace(s,"else { DB::table('central_clients')->where('id',$id)->update($data+['updated_at'=>now()]);", "else { $current=DB::table('central_clients')->where('id',$id)->lockForUpdate()->first(); abort_unless($current && $current->status!=='deleted' && $data['status']===$current->status,409,'Change business status using Business lifecycle.'); DB::table('central_clients')->where('id',$id)->update($data+['updated_at'=>now()]);");
   s=s.replace("->where('status','!=','archived')->count()","->whereNotIn('status',['archived','pending_deletion','deleted'])->count()");return s;
 });
}
if(mode==='source'){
 if(fs.existsSync(path.join(root,'scripts/run-demo.sh')))update('scripts/run-demo.sh',s=>insert(s,'if [[ "$MODE" != --no-build ]]; then',`if [[ "$MODE" != --no-build ]] && grep -Eq '^PG_UPDATES_PILOT=true$' "$DEMO/.env"; then
    echo 'Paired update pilot: use --no-build to avoid overwriting the installed version.' >&2
    exit 1
fi
if [[ "$MODE" != --no-build ]]; then`,'Paired update pilot:'));
 update('frontend/src/App.tsx',s=>{
   // Step 02 accidentally included a public-demo import. Remove only when its file does not exist.
   if(!fs.existsSync(path.join(root,'frontend/src/modules/demo/DemoMode.tsx')))s=s.replace(/^import \{ DemoNotice \} from .*?;\r?\n/m,'').replaceAll('<DemoNotice logout={logout} signingOut={signingOut}/>','');
   s=insert(s,'import { useEffect, useState }',"import SoftwareUpdates, { UpdateNotice } from './modules/updates/SoftwareUpdates';\nimport { Download as UpdateIcon } from 'lucide-react';\nimport { useEffect, useState }","from './modules/updates/SoftwareUpdates'");
   s=insert(s,"{ to: '/settings', label: 'Settings'","{ to: '/updates', label: 'Software updates', icon: UpdateIcon, owner: true }, { to: '/settings', label: 'Settings'","to: '/updates', label:");
   s=insert(s,'<Route path="/support" element={<SupportPage/>}/>','<Route path="/support" element={<SupportPage/>}/><Route path="/updates" element={<SoftwareUpdates/>}/>','<Route path="/updates"');
   s=insert(s,'<BusinessAttention/>','<><BusinessAttention/><UpdateNotice/></>','<UpdateNotice/>');return s;
 });
 update('frontend/central/src/Admin.tsx',s=>{
   s=insert(s,"import { Installations,", "import { ReleaseManager, BusinessManagement } from './UpdateManagement';\nimport { PackageCheck as ReleaseIcon, Archive as LifecycleIcon } from 'lucide-react';\nimport { Installations,", "from './UpdateManagement'");
   s=insert(s,"{ to: '/admin/renewals',", "{ to: '/admin/lifecycle', label: 'Business lifecycle', icon: LifecycleIcon }, { to: '/admin/updates', label: 'Software updates', icon: ReleaseIcon }, { to: '/admin/renewals',", "to: '/admin/lifecycle',");
   s=insert(s,'<Route path="/admin/announcements" element={<Announcements/>}/>','<Route path="/admin/announcements" element={<Announcements/>}/><Route path="/admin/updates" element={<ReleaseManager/>}/><Route path="/admin/lifecycle" element={<BusinessManagement/>}/>','<Route path="/admin/updates"');
   s=replace(s,"const clientStates = ['planned', 'active', 'paused', 'archived'];","const clientStates = ['planned', 'active', 'paused', 'suspended', 'archived', 'pending_deletion', 'deleted'];");
   s=replace(s,'{clientStates.map(s => <option key={s}>{s}</option>)}','{(client ? [client.status] : [\'planned\', \'active\']).map(s => <option key={s}>{s}</option>)}');
   return s;
 });
}
for(const [file,{before,after}] of edits)if(before!==after){const backup=path.join(root,'.pg-step04-backups',path.relative(root,file));if(!fs.existsSync(backup)){fs.mkdirSync(path.dirname(backup),{recursive:true});fs.writeFileSync(backup,before,{flag:'wx'});}fs.writeFileSync(file,after);}
console.log(`Step 04 ${mode} hooks integrated.`);
