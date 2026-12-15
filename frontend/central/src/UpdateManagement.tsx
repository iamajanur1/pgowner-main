import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Archive, ArrowRight, Building2, ChevronDown, Download, Globe, History, PackageCheck, PackagePlus, RefreshCw, Search, ShieldCheck, SlidersHorizontal, UsersRound } from 'lucide-react';
import { admin, message } from './api';
import { ErrorNotice, Field, Modal, Status } from './ui';
import './update-management.css';
import './step42.css';
import './release-overview.css';
import { ReleaseAudienceForm } from './ReleaseAudienceForm';
import { NewReleaseForm } from './NewReleaseForm';
import { ClientFeatures, type Feature } from './ClientFeatures';

type Release={id:number;version:string;from_version:string;title:string;notes:string;status:string;category:string;audience:string;bytes:number;ticket_id:number|null;distribution_scope?:string|null;signed_audience?:string|null;recipient_names?:{code:string;name:string}[]};
type ClientState={client_id:number;name:string;code:string;version:string;status:string;last_seen_at:string;message:string|null;business_status:string};
type Event={id:number;from_status:string;to_status:string;reason:string;created_at:string};
type Business={id:number;name:string;code:string;slug:string;status:string;resume_at:string|null;delete_after:string|null;lifecycle_reason:string|null;features:Feature[];events:Event[]};
type Page={data:Business[];current_page:number;last_page:number;total:number};
const titleCase=(s:string)=>s.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const date=(s:string)=>new Date(s.replace(' ','T')).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
const transitions:Record<string,string[]>={planned:['active','archived'],active:['paused','suspended','archived'],paused:['active','suspended','archived'],suspended:['active','paused','archived'],archived:['active','pending_deletion'],pending_deletion:['active','archived','deleted'],deleted:[]};
const actions:Record<string,string>={active:'Reactivate',paused:'Pause services',suspended:'Suspend services',archived:'Archive',pending_deletion:'Schedule retirement',deleted:'Permanently retire'};
function Heading({title,description}:{title:string;description:string}){return <div className="pg4-heading"><h1>{title}</h1><p>{description}</p></div>;}
// Presentation only: retain the existing registry API and signed-audience forms.
const releaseLabels: Record<string, string> = {
    bugfix: 'Bug fix', feature: 'Feature', security: 'Security', major: 'Major upgrade', pilot: 'Pilot',
};
const installationLabels: Record<string, string> = {
    idle: 'Idle', queued: 'Waiting', running: 'Installing', succeeded: 'Installed', failed: 'Failed', recovered: 'Recovered',
};

function releaseAudience(release: Release): string[] {
    try {
        const values: unknown = JSON.parse(release.audience);
        return Array.isArray(values) ? values.filter((value): value is string => typeof value === 'string') : [];
    } catch {
        return [];
    }
}

function audienceLabel(release: Release, audience: string[]) {
    if (audience[0] === '*') return 'All compatible businesses';
    const count = audience.length;
    if (release.distribution_scope === 'pilot') return `Pilot · ${count} ${count === 1 ? 'business' : 'businesses'}`;
    if (release.distribution_scope === 'exclusive') return 'Exclusive · 1 business';
    return `${count} selected ${count === 1 ? 'business' : 'businesses'}`;
}

function versionList(value: string) {
    return value.split(',').map(part => `v${part.trim()}`).join(', ');
}

function UpdateStatus({ value }: { value: string }) {
    const tone = ['published', 'succeeded'].includes(value) ? 'positive'
        : ['queued', 'running', 'recovered'].includes(value) ? 'attention'
        : value === 'failed' ? 'negative' : 'neutral';
    return <span className={`rm-status rm-status-${tone}`}>
        <span className="rm-status-dot" />{installationLabels[value] || titleCase(value)}
    </span>;
}

function ReleaseRecord({ release, onReview }: { release: Release; onReview: () => void }) {
    const audience = releaseAudience(release);
    const global = audience[0] === '*';
    const recipients = release.recipient_names ?? [];
    const previewCount = Math.min(5, audience.length);
    return <article className="rm-release">
        <div className="rm-release-top">
            <div className="rm-release-identity">
                <span className="rm-version-icon"><PackageCheck size={23} strokeWidth={1.8}/></span>
                <div className="rm-release-name">
                    <div className="rm-release-version"><strong>v{release.version}</strong><span className="rm-category">{releaseLabels[release.category] || titleCase(release.category)}</span></div>
                    <h3>{release.title}</h3>
                </div>
            </div>
            <UpdateStatus value={release.status}/>
        </div>
        <p className="rm-release-notes">{release.notes}</p>
        <div className="rm-release-meta">
            <div><span className="rm-meta-icon"><History size={17}/></span><div><small>Compatible from</small><strong>{versionList(release.from_version)}</strong></div></div>
            <div><span className="rm-meta-icon">{global ? <Globe size={17}/> : <UsersRound size={17}/>}</span><div><small>Audience</small><strong>{audienceLabel(release, audience)}</strong></div></div>
            <div><span className="rm-meta-icon"><ShieldCheck size={17}/></span><div><small>Package</small><strong>Signed · {release.bytes < 1024 * 1024 ? `${Math.max(1, Math.round(release.bytes / 1024))} KB` : `${(release.bytes / (1024 * 1024)).toFixed(1)} MB`}</strong></div></div>
        </div>
        <div className="rm-release-footer">
            <div className="rm-release-extra">
                {!global && <details className="rm-recipients">
                    <summary><ChevronDown size={16}/>{release.status === 'draft' ? 'Package recipients' : 'Release recipients'}</summary>
                    <div className="rm-recipient-list">
                        {audience.slice(0, previewCount).map(code => <div key={code}><Building2 size={15}/><span>{recipients.find(recipient => recipient.code === code)?.name || code}</span></div>)}
                        {audience.length > previewCount && <p>+{audience.length - previewCount} more</p>}
                        {audience.length === 0 && <p>No recipients recorded.</p>}
                    </div>
                </details>}
                {release.signed_audience && release.signed_audience !== release.audience && <span className="rm-extra-line"><ShieldCheck size={15}/> Within signed scope</span>}
                {release.ticket_id !== null && release.ticket_id !== undefined && <span className="rm-extra-line">Support ticket #{release.ticket_id}</span>}
                {global && <span className="rm-extra-line"><Globe size={15}/> Global distribution</span>}
            </div>
            {(release.status === 'draft' || release.status === 'published') && <button type="button" className={`button ${release.status === 'draft' ? 'primary' : 'secondary'} rm-release-action`} onClick={onReview}>
                {release.status === 'draft' ? <><span>Publish release</span><ArrowRight size={16}/></> : <><Archive size={16}/><span>Withdraw release</span></>}
            </button>}
        </div>
    </article>;
}

function InstallationRecord({ installation }: { installation: ClientState }) {
    const lastSeen = date(installation.last_seen_at);
    return <article className="rm-installation">
        <div className="rm-installation-business"><span className="rm-version-icon"><Building2 size={22}/></span><div><h3>{installation.name}</h3><p>{installation.code}</p>{installation.business_status !== 'active' && <span className="rm-category">{titleCase(installation.business_status)}</span>}</div></div>
        <div className="rm-installation-cell"><small>Installed version</small><strong>v{installation.version}</strong></div>
        <div className="rm-installation-cell"><small>Last check</small><strong>{lastSeen}</strong></div>
        <div className="rm-installation-status"><UpdateStatus value={installation.status}/></div>
        {installation.message && <p className="rm-installation-message">{installation.message}</p>}
    </article>;
}

export function ReleaseManager() {
    const qc = useQueryClient();
    const query = useQuery({
        queryKey: ['central-updates'],
        queryFn: () => admin<{ releases: Release[]; states: ClientState[]; active_count: number; published_count: number }>('/updates'),
    });
    const [create, setCreate] = useState(false);
    const [review, setReview] = useState<Release | null>(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [tab, setTab] = useState<'releases' | 'monitor'>('releases');
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState('all');
    const data = query.data;

    const visibleReleases = useMemo(() => {
        const term = search.trim().toLowerCase();
        return (data?.releases ?? []).filter(release => {
            if (filter !== 'all' && release.status !== filter) return false;
            return [release.title, release.version, release.category, release.notes, release.audience, ...(release.recipient_names ?? []).map(recipient => recipient.name)]
                .some(value => value.toLowerCase().includes(term));
        });
    }, [data, search, filter]);
    const visibleInstallations = useMemo(() => {
        const term = search.trim().toLowerCase();
        return (data?.states ?? []).filter(installation => (filter === 'all' || installation.status === filter) &&
            [installation.name, installation.code, installation.version, installation.status].some(value => value.toLowerCase().includes(term)));
    }, [data, search, filter]);

    function changeTab(next: 'releases' | 'monitor') {
        setTab(next);
        setSearch('');
        setFilter('all');
    }

    async function change(release: Release) {
        setBusy(true);
        setError('');
        try {
            await admin(`/updates/release/${release.id}/status`, 'POST', { status: release.status === 'draft' ? 'published' : 'withdrawn' });
            setReview(null);
            await qc.invalidateQueries({ queryKey: ['central-updates'] });
        } catch (e) {
            setError(message(e));
        } finally {
            setBusy(false);
        }
    }

    const filters = tab === 'releases'
        ? [['all', 'All statuses'], ['draft', 'Draft'], ['published', 'Published'], ['withdrawn', 'Withdrawn']]
        : [['all', 'All statuses'], ...Object.entries(installationLabels)];
    const count = tab === 'releases' ? visibleReleases.length : visibleInstallations.length;
    const total = tab === 'releases' ? (data?.releases.length ?? 0) : (data?.states.length ?? 0);

    return <div className="pg4-page pg-release-page">
        <header className="rm-heading">
            <div><div className="rm-eyebrow"><span/><span>PRODUCT OPERATIONS</span></div><h1>Software updates</h1><p>Publish releases and monitor client installations.</p></div>
            <button type="button" className="button primary rm-new" onClick={() => setCreate(true)}><PackagePlus size={20}/> New release</button>
        </header>
        <ErrorNotice text={query.isError ? message(query.error) : (review ? '' : error)}/>
        {query.isPending && <div className="rm-empty" role="status"><RefreshCw size={22} className="rm-spin"/><h3>Loading software updates…</h3></div>}
        {data && <>
            <section className="rm-metrics" aria-label="Software update overview">
                {[
                    { label: 'Active businesses', value: data.active_count, icon: Building2, color: 'green' },
                    { label: 'Published releases', value: data.published_count, icon: PackageCheck, color: 'blue' },
                    { label: 'Recent installations', value: data.states.length, icon: Activity, color: 'amber' },
                ].map(({ label, value, icon: Icon, color }) => <article className="rm-metric" key={label}>
                    <span className={`rm-metric-icon rm-${color}`}><Icon size={23} strokeWidth={1.8}/></span>
                    <div><p>{label}</p><strong>{value.toLocaleString('en-IN')}</strong></div>
                </article>)}
            </section>
            <section className="rm-workspace" aria-label="Release management">
                <div className="rm-workspace-top">
                    <div className="rm-tabs" aria-label="Software update views">
                        <button type="button" aria-pressed={tab === 'releases'} className={tab === 'releases' ? 'selected' : ''} onClick={() => changeTab('releases')}><PackageCheck size={18}/> Releases <span>{data.releases.length}</span></button>
                        <button type="button" aria-pressed={tab === 'monitor'} className={tab === 'monitor' ? 'selected' : ''} onClick={() => changeTab('monitor')}><Building2 size={18}/> Installations <span>{data.states.length}</span></button>
                    </div>
                    <button type="button" className="icon-button rm-refresh" title="Refresh records" aria-label="Refresh records" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw size={18} className={query.isFetching ? 'rm-spin' : undefined}/></button>
                </div>
                <div className="rm-toolbar">
                    <div className="rm-section-title"><h2>{tab === 'releases' ? 'Release history' : 'Client installations'}</h2><p>{count === total ? `${total} records` : `${count} of ${total} records`}</p></div>
                    <div className="rm-controls">
                        <label className="rm-search"><Search size={18}/><input aria-label={tab === 'releases' ? 'Search releases' : 'Search installations'} placeholder={tab === 'releases' ? 'Search releases' : 'Search businesses'} value={search} onChange={e => setSearch(e.target.value)}/></label>
                        <select aria-label="Filter by status" value={filter} onChange={e => setFilter(e.target.value)}>{filters.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
                    </div>
                </div>
                {count === 0 ? <div className="rm-empty">
                    {tab === 'releases' ? <PackageCheck size={34}/> : <Building2 size={34}/>}
                    <h3>{total ? 'No matching records' : tab === 'releases' ? 'No releases yet' : 'No installation reports yet'}</h3>
                    {total ? <button type="button" className="button secondary" onClick={() => { setSearch(''); setFilter('all'); }}>Clear filters</button> : tab === 'releases' ? <button type="button" className="button primary" onClick={() => setCreate(true)}><PackagePlus size={17}/> New release</button> : <p>Reports appear when a client checks for updates.</p>}
                </div> : tab === 'releases' ? <div className="rm-release-list">{visibleReleases.map(release => <ReleaseRecord key={release.id} release={release} onReview={() => { setError(''); setReview(release); }}/>)}</div> : <div className="rm-installation-list">{visibleInstallations.map(installation => <InstallationRecord key={installation.client_id} installation={installation}/>)}</div>}
            </section>
        </>}
        {create && <NewReleaseForm onClose={() => setCreate(false)} onSaved={() => { setCreate(false); changeTab('releases'); void qc.invalidateQueries({ queryKey: ['central-updates'] }); }}/>}
        {review?.status === 'draft' && <ReleaseAudienceForm release={review} onClose={() => setReview(null)} onPublished={() => { setReview(null); void qc.invalidateQueries({ queryKey: ['central-updates'] }); }}/>}
        {review?.status === 'published' && <Modal title="Withdraw update?" onClose={() => !busy && setReview(null)}>
            <div className="pg4-form"><h3>{review.title} · v{review.version}</h3><p>Stops new downloads. Previously installed updates are not removed.</p><ErrorNotice text={error}/><div className="pg4-actions"><button className="button secondary" disabled={busy} onClick={() => setReview(null)}>Cancel</button><button className="button primary" disabled={busy} onClick={() => void change(review)}>{busy ? 'Saving…' : 'Withdraw'}</button></div></div>
        </Modal>}
    </div>;
}
export function BusinessManagement(){
    const qc=useQueryClient();const [search,setSearch]=useState('');const [filter,setFilter]=useState('');const [page,setPage]=useState(1);const [selected,setSelected]=useState<Business|null>(null);const [edit,setEdit]=useState<'status'|'feature'|'history'|null>(null);
    const [term,setTerm]=useState('');useEffect(()=>{const timer=window.setTimeout(()=>setTerm(search),300);return()=>window.clearTimeout(timer);},[search]);
    const q=useQuery({queryKey:['pg4-businesses',term,filter,page],queryFn:()=>admin<Page>(`/updates/businesses?q=${encodeURIComponent(term)}&status=${encodeURIComponent(filter)}&page=${page}`)});
    const refresh=()=>{setEdit(null);setSelected(null);void qc.invalidateQueries({queryKey:['pg4-businesses']});void qc.invalidateQueries({queryKey:['central-updates']});void qc.invalidateQueries({queryKey:['clients']});};
    return <div className="pg4-page"><Heading title="Business lifecycle" description="Manage commercial access, custom features and client offboarding."/><div className="pg4-filters"><input aria-label="Search businesses" placeholder="Search name or business code" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/><select aria-label="Business status" value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);}}><option value="">All current businesses</option>{Object.keys(transitions).map(x=><option key={x} value={x}>{titleCase(x)}</option>)}</select></div><ErrorNotice text={q.isError?message(q.error):''}/>{q.isPending&&<div className="pg4-panel">Loading businesses…</div>}
    {q.data&&<><div className="pg4-list">{!q.data.data.length&&<article className="pg4-panel">No matching businesses.</article>}{q.data.data.map(b=><article className="pg4-panel" key={b.id}><div className="pg4-record"><span className="pg4-icon"><Building2 size={24}/></span><div><h2>{b.name}</h2><p>{b.code} · {b.slug}</p></div><Status value={b.status}/></div>{b.delete_after&&<p>Eligible for retirement: {date(b.delete_after)}</p>}{b.resume_at&&<p>Scheduled reactivation: {date(b.resume_at)}</p>}{b.status!=='deleted'&&<div className="pg4-actions"><button className="button primary" onClick={()=>{setSelected(b);setEdit('status');}}><Archive size={17}/> Manage status</button><button className="button secondary" onClick={()=>{setSelected(b);setEdit('feature');}}><SlidersHorizontal size={17}/> Features ({b.features.length})</button><a className="button secondary" href={`/api/central/admin/updates/business/${b.id}/export`} download><Download size={17}/> Export</a></div>}<button className="pg4-text-button" onClick={()=>{setSelected(b);setEdit('history');}}><History size={16}/> Status history</button></article>)}</div><div className="pg4-actions"><button className="button secondary" disabled={page===1} onClick={()=>setPage(n=>n-1)}>Previous</button><span>Page {page} of {q.data.last_page}</span><button className="button secondary" disabled={page>=q.data.last_page} onClick={()=>setPage(n=>n+1)}>Next</button></div></>}
    {selected&&edit==='status'&&<LifecycleForm business={selected} onClose={()=>setEdit(null)} onSaved={refresh}/>}
    {selected&&edit==='feature'&&<ClientFeatures business={selected} onClose={()=>setEdit(null)} onChanged={()=>{void qc.invalidateQueries({queryKey:['pg4-businesses']});}}/>}
    {selected&&edit==='history'&&<Modal title={`${selected.name} · History`} onClose={()=>setEdit(null)}><div className="pg4-form">{!selected.events.length&&<p>No lifecycle changes recorded.</p>}{selected.events.map(e=><div key={e.id} className="pg4-history"><strong>{titleCase(e.from_status)} → {titleCase(e.to_status)}</strong><p>{date(e.created_at)} · {e.reason}</p></div>)}</div></Modal>}
    </div>;
}
function LifecycleForm({business:b,onClose,onSaved}:{business:Business;onClose:()=>void;onSaved:()=>void}){
    const options=transitions[b.status]||[];const [status,setStatus]=useState(options[0]||'');const [busy,setBusy]=useState(false);const [error,setError]=useState('');
    async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError('');try{const values=Object.fromEntries(new FormData(e.currentTarget));await admin(`/updates/business/${b.id}/lifecycle`,'POST',{...values,retention_days:values.retention_days?Number(values.retention_days):null,resume_at:values.resume_at||null});onSaved();}catch(e){setError(message(e));}finally{setBusy(false);}}
    return <Modal title={b.name} onClose={()=>!busy&&onClose()}><form className="pg4-form" onSubmit={save}><div className="pg4-record"><span>Current status</span><Status value={b.status}/></div><Field label="Action"><select name="status" value={status} onChange={e=>setStatus(e.target.value)}>{options.map(x=><option key={x} value={x}>{actions[x]||titleCase(x)}</option>)}</select></Field><Field label="Reason"><textarea name="reason" required rows={3} maxLength={500}/></Field>{status==='paused'&&<Field label="Resume date (optional)"><input name="resume_at" type="date"/></Field>}{status==='pending_deletion'&&<Field label="Retention period (days)"><input name="retention_days" type="number" min="30" max="3650" defaultValue="90" required/></Field>}{status==='deleted'&&<Field label={`Type ${b.code} to confirm`}><input name="confirmation" required autoComplete="off"/></Field>}<div className="pg4-info"><ShieldCheck size={20}/><p>{status==='deleted'?'Retires central access and removes ordinary contact details. Financial and audit records remain.':'The business retains its own application and hosted records.'}</p></div><ErrorNotice text={error}/><div className="pg4-actions"><button className="button secondary" type="button" disabled={busy} onClick={onClose}>Cancel</button><button className="button primary" disabled={busy||!status}>{busy?'Saving…':actions[status]||'Save'}</button></div></form></Modal>;
}
