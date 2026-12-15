import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CheckCircle2, Download, History, PackageCheck, RefreshCw, ShieldCheck, AlertCircle, Clock3 } from 'lucide-react';
import { api } from '../../api';
import { Button, Header, Panel, Loading, ErrorState, Modal } from '../../ui';
import './updates.css';

interface Release { id:number; version:string; from_version:string; title:string; notes:string; bytes:number; category:string }
interface Job {id:number; version:string; status:string; message:string|null; updated_at:string}
interface Snapshot { configured:boolean; worker_ready:boolean; version:string; available:Release[]; features:{module:string;title:string;version:string}[]; checked_at:string|null; error:string|null; history:Job[] }
const key=['software-updates'];
const query=()=>api<Snapshot>('/updates');
const labels:Record<string,string>={queued:'Waiting to start',running:'Installing',succeeded:'Installed',failed:'Not installed',recovered:'Previous version restored'};
export function UpdateNotice(){
    const {data}=useQuery({queryKey:key,queryFn:query,staleTime:60_000,retry:false});
    if(!data?.configured||!data.available.length)return null;
    return <Link to="/updates" className="pg-update-notice"><span className="pg-update-mark"><Download size={22}/></span><div><strong>Software update available</strong><p>Version {data.available[0].version}</p></div><span className="pg-update-link">View update</span></Link>;
}
export default function SoftwareUpdates(){
    const qc=useQueryClient();
    const state=useQuery({queryKey:key,queryFn:query,refetchInterval:q=>q.state.data?.history.some(j=>['queued','running'].includes(j.status))?10000:false,refetchIntervalInBackground:false,retry:false});
    const [busy,setBusy]=useState(false);
    const [error,setError]=useState('');
    const [selected,setSelected]=useState<Release|null>(null);
    async function action(path:string){setBusy(true);setError('');try{qc.setQueryData(key,await api<Snapshot>(path,'POST'));setSelected(null);}catch(e){setError(e instanceof Error?e.message:'Could not complete the request.');}finally{setBusy(false);}}
    if(state.isPending)return <Loading/>;
    if(state.isError)return <ErrorState error={state.error} retry={()=>void state.refetch()}/>;
    const s=state.data;const job=s.history[0];const working=job&&['queued','running'].includes(job.status);
    return <div className="pg-update-page">
        <Header eyebrow="" title="Software updates" description="Your PG Owner app is ready for the future." action={<Button kind="outline" icon={RefreshCw} disabled={busy||!s.configured||!!working} onClick={()=>void action('/updates/check')}>Check for updates</Button>}/>
        {error&&<div className="form-error" role="alert">{error}</div>}
        <Panel className="pg-update-hero"><span className="pg-update-mark"><PackageCheck size={28}/></span><div><span className="pg-update-label">Installed version</span><h2>v{s.version}</h2><p>{!s.configured?'Updates are not connected to this installation.':working?'An update is being processed.':s.available.length?'A new version is ready.':s.error?'Update service unavailable.':s.checked_at?'You have no pending updates.':'Check for available updates.'}</p></div></Panel>
        {working&&<Panel><div className="pg-update-line"><Clock3 size={22}/><div><h3>{labels[job.status]}</h3><p>{job.message||'The server will start the update shortly.'}</p></div></div><p className="pg-update-muted">You may close this page. A temporary maintenance screen may appear.</p></Panel>}
        {!working&&s.available.map(r=><Panel key={r.id} className="pg-update-release"><div className="pg-update-line"><Download size={24}/><div><span className="pg-update-label">Version {r.version} · {(r.bytes/1048576).toFixed(1)} MB</span><h2>{r.title}</h2></div></div><p className="pg-update-notes">{r.notes}</p><div className="pg-update-safe"><ShieldCheck size={19}/> Signed release · Previous frontend backed up</div><Button icon={Download} disabled={busy||!s.worker_ready} onClick={()=>setSelected(r)}>Update now</Button>{!s.worker_ready&&<p className="pg-update-muted">Ask your administrator to enable the update worker.</p>}</Panel>)}
        {s.error&&<Panel><div className="pg-update-line"><AlertCircle size={20}/><p>{s.error}</p></div></Panel>}
        {job?.status==='succeeded'&&<Panel><div className="pg-update-line"><CheckCircle2 size={24}/><div><h3>Update installed</h3><p>Reload to use the latest interface.</p></div></div><Button kind="outline" icon={RefreshCw} onClick={()=>window.location.reload()}>Reload app</Button></Panel>}
        {s.features.length>0&&<Panel><h2>Additional features</h2>{s.features.map(f=><div className="pg-update-row" key={f.module}><span>{f.title}</span><strong>v{f.version}</strong></div>)}</Panel>}
        <Panel><div className="pg-update-line"><History size={21}/><h2>Update history</h2></div>{!s.history.length?<p className="pg-update-muted">No updates installed yet.</p>:s.history.map(j=><div className="pg-update-row" key={j.id}><div><strong>v{j.version}</strong><p>{j.message||labels[j.status]}</p></div><span className="pg-update-label">{labels[j.status]||j.status}</span></div>)}</Panel>
        {selected&&<Modal title={`Install v${selected.version}?`} description="The app may be briefly unavailable. Your residents, payments and documents are not changed by this frontend update." onClose={()=>!busy&&setSelected(null)}><div className="form-actions"><Button kind="outline" disabled={busy} onClick={()=>setSelected(null)}>Later</Button><Button icon={Download} disabled={busy} onClick={()=>void action(`/updates/install/${selected.id}`)}>{busy?'Requesting…':'Install update'}</Button></div></Modal>}
    </div>;
}
