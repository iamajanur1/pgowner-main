import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { NavLink, useLocation } from 'react-router-dom';
import { Activity, Bell, KeyRound, Copy, RefreshCw, Headset, ShieldCheck, Send, ArrowLeft, AlertTriangle, Megaphone, Server, CheckCircle2 } from 'lucide-react';
import { admin, message } from './api';
import { ErrorNotice, Field, Modal, Pager, Status, Empty } from './ui';
import './support.css';
type Page<T> = {
    data: T[];
    current_page: number;
    last_page: number;
    total: number;
};
type Summary = {
    unread: number;
    open: number;
    urgent: number;
    online: number;
};
type Installation = {
    id: number;
    code: string;
    name: string;
    slug: string;
    status: string;
    paired: number;
    health: string;
    reported_version: string | null;
    last_seen_at: string | null;
    backup_status: string | null;
    backup_at: string | null;
    update_available: boolean;
};
type Ticket = {
    id: number;
    uuid: string;
    subject: string;
    category: string;
    priority: string;
    status: string;
    client_id: number;
    client_name: string;
    client_code: string;
    last_client_event: number;
    admin_read_event: number;
    updated_at: string;
};
type Msg = {
    uuid: string;
    sender: string;
    body: string;
    image: string | null;
    image_mime: string | null;
    created_at: string;
};
type Event = {
    id: number;
    kind: string;
    uuid: string;
    created_at: string;
    ticket: {
        status: string;
        priority: string;
    };
    message: Msg | null;
};
type Detail = {
    ticket: Ticket;
    events: Event[];
    before: number | null;
    revision?: string;
};
type Announcement = {
    id: number;
    title: string;
    body: string;
    client_name: string | null;
    created_at: string;
};
const states = ['open', 'in_review', 'in_progress', 'waiting_for_client', 'resolved', 'closed'];
const label = (v: string) => v.replaceAll('_', ' ');
const supportSummary = () => admin<Summary>('/support/summary');
export function SupportNotification() { const { pathname } = useLocation(); const q = useQuery({ queryKey: ['support', 'summary'], queryFn: supportSummary, refetchInterval: pathname === '/admin/support' ? 15000 : 30000, refetchIntervalInBackground: false, retry: false }); return <NavLink className="icon-button cs-bell" aria-label={`Support inbox, ${q.data?.unread || 0} unread`} to="/admin/support" title="Support inbox"><Bell size={19}/>{!!q.data?.unread && <span>{q.data.unread}</span>}</NavLink>; }
export function SupportOverview() { const q = useQuery({ queryKey: ['support', 'summary'], queryFn: supportSummary, staleTime: 15000 }); return <div className="cs-overview"><NavLink to="/admin/installations"><Activity size={20}/><div><small>Reporting installations</small><strong>{q.data?.online ?? '—'}</strong></div></NavLink><NavLink to="/admin/support"><Headset size={20}/><div><small>Open tickets</small><strong>{q.data?.open ?? '—'}</strong></div></NavLink><NavLink to="/admin/support"><Bell size={20}/><div><small>Unread tickets</small><strong>{q.data?.unread ?? '—'}</strong></div></NavLink><NavLink to="/admin/support"><AlertTriangle size={20}/><div><small>Urgent tickets</small><strong>{q.data?.urgent ?? '—'}</strong></div></NavLink>{q.error && <ErrorNotice text={message(q.error)}/>}</div>; }
function Heading({ title, desc, icon: Icon }: {
    title: string;
    desc: string;
    icon: typeof Activity;
}) { return <header className="page-heading"><div><span className="eyebrow"><Icon size={16}/> PRODUCT OPERATIONS</span><h1>{title}</h1><p>{desc}</p></div></header>; }
function QueryProblem({ pending, error, retry }: {
    pending: boolean;
    error: unknown;
    retry: () => void;
}) { return pending ? <div className="empty">Loading…</div> : error ? <div className="cs-error"><ErrorNotice text={message(error)}/><button className="button secondary" onClick={retry}><RefreshCw size={16}/> Retry</button></div> : null; }
export function Installations() { const qc = useQueryClient(); const [search, setSearch] = useState(''); const [page, setPage] = useState(1); const [selected, setSelected] = useState<Installation | null>(null); const [action, setAction] = useState<'token' | 'revoke'>('token'); const [config, setConfig] = useState(''); const [copyState, setCopyState] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const q = useQuery({ queryKey: ['support', 'installations', page, search], queryFn: () => admin<Page<Installation>>(`/support/installations?page=${page}&q=${encodeURIComponent(search)}`), refetchInterval: 30000 }); function open(row: Installation, a: 'token' | 'revoke') { setSelected(row); setAction(a); setConfig(''); setError(''); setCopyState(''); } function close() { if (!busy) {
    setSelected(null);
    setConfig('');
    setCopyState('');
} } async function confirm() { if (!selected)
    return; setBusy(true); setError(''); try {
    if (action === 'token') {
        const r = await admin<{
            configuration: string;
        }>(`/support/installations/${selected.id}/token`, 'POST');
        setConfig(r.configuration);
    }
    else {
        await admin(`/support/installations/${selected.id}/revoke`, 'POST');
        setSelected(null);
    }
    void qc.invalidateQueries({ queryKey: ['support'] });
}
catch (e) {
    setError(message(e));
}
finally {
    setBusy(false);
} } async function copy() { try {
    await navigator.clipboard.writeText(config);
    setCopyState('Copied. Store securely and clear clipboard after use.');
}
catch {
    setCopyState('Clipboard unavailable. Select and copy the text manually.');
} } return <><Heading icon={Server} title="Installation monitoring" desc="Pair registered businesses and review their last reported version, connection and backup metadata."/><div className="info-strip"><ShieldCheck size={20}/><span>Only installation metadata and support content are exchanged. Reporting indicates a recent heartbeat, not a full uptime guarantee. Client databases are not accessed.</span></div><div className="panel"><div className="cs-toolbar"><input aria-label="Search businesses" placeholder="Search business or PG code" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}/><button className="button secondary" onClick={() => void q.refetch()}><RefreshCw size={16}/> Refresh</button><NavLink to="/admin/clients" className="button primary">Register business</NavLink></div><QueryProblem pending={q.isPending} error={q.error} retry={() => void q.refetch()}/>{q.data && <><div className="cs-install-grid">{q.data.data.map(i => <article className="cs-install-card" key={i.id}><div className="cs-row"><div><small>{i.code}</small><h3>{i.name}</h3></div><Status value={i.health}/></div><dl><div><dt>Installation</dt><dd>{label(i.status)}</dd></div><div><dt>Last heartbeat</dt><dd>{i.last_seen_at || 'Never'}</dd></div><div><dt>Version</dt><dd>{i.reported_version || 'Not reported'} {i.update_available && <small className="cs-warn">Update available</small>}</dd></div><div><dt>Backup</dt><dd>{label(i.backup_status || 'not_reported')}<small>{i.backup_at || ''}</small></dd></div></dl><div className="cs-row"><button className="button secondary compact" disabled={i.status === 'archived'} onClick={() => open(i, 'token')}><KeyRound size={16}/>{i.paired ? 'Rotate token' : 'Generate configuration'}</button>{!!i.paired && <button className="button secondary compact" onClick={() => open(i, 'revoke')}>Revoke</button>}</div></article>)}</div>{!q.data.data.length && <Empty>No businesses found. Register a business first.</Empty>}<Pager page={page} last={q.data.last_page} total={q.data.total} onChange={setPage}/></>}</div>{selected && <Modal title={action === 'token' ? `Deployment configuration · ${selected.name}` : `Revoke connection · ${selected.name}`} onClose={close}>{config ? <><p>Copy these values into the client's server-side .env. The token is shown only once. Never send it in a support ticket or bundle it into public frontend assets.</p><textarea className="cs-config" readOnly value={config} rows={6} aria-label="Private deployment configuration" onFocus={e => e.target.select()}/><div className="cs-row"><button className="button secondary" onClick={() => void copy()}><Copy size={16}/> Copy configuration</button><button className="button primary" onClick={close}>Done</button></div><p role="status">{copyState}</p></> : <><p>{action === 'revoke' ? 'This immediately disables central communication for this installation. Core PG operations remain available.' : selected.paired ? 'Rotating invalidates the previous token immediately. Update the client .env and clear its config cache to reconnect.' : 'Generate the PG code, API URL and a unique installation token for this registered business.'}</p><ErrorNotice text={error}/><div className="modal-actions"><button className="button secondary" disabled={busy} onClick={close}>Cancel</button><button className="button primary" disabled={busy} onClick={() => void confirm()}>{busy ? 'Working…' : action === 'token' ? 'Generate secure configuration' : 'Confirm revocation'}</button></div></>}</Modal>}</>; }
async function screenshot(file: File | null) { if (!file)
    return null; if (file.size > 1048576 || !['image/png', 'image/jpeg'].includes(file.type))
    throw new Error('Use a PNG/JPEG up to 1 MB.'); return new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(',')[1]); r.onerror = () => reject(new Error('Could not read screenshot.')); r.readAsDataURL(file); }); }
function ReplyForm({ ticket, onSaved }: {
    ticket: Ticket;
    onSaved: () => void;
}) { const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [eventId, setEventId] = useState(() => crypto.randomUUID()); async function submit(e: FormEvent<HTMLFormElement>) { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form); setBusy(true); setError(''); try {
    const file = f.get('image');
    const image = await screenshot(file instanceof File && file.size ? file : null);
    await admin(`/support/tickets/${ticket.id}`, 'POST', { status: f.get('status'), priority: f.get('priority'), body: f.get('body'), image, event_uuid: eventId });
    setEventId(crypto.randomUUID());
    form.reset();
    onSaved();
}
catch (e) {
    setError(message(e));
}
finally {
    setBusy(false);
} } return <form className="panel cs-form" onSubmit={submit}><h2>Respond & update ticket</h2><div className="form-grid"><Field label="Status"><select name="status" defaultValue={ticket.status}>{states.map(s => <option value={s} key={s}>{label(s)}</option>)}</select></Field><Field label="Priority"><select name="priority" defaultValue={ticket.priority}>{['normal', 'high', 'urgent'].map(s => <option value={s} key={s}>{s}</option>)}</select></Field></div><Field label="Reply (optional for status-only changes)"><textarea name="body" maxLength={4000} rows={4} placeholder="Explain the next step or resolution."/></Field><Field label="Screenshot (PNG/JPEG up to 1 MB)"><input type="file" name="image" accept="image/png,image/jpeg"/></Field><ErrorNotice text={error}/><button className="button primary" disabled={busy}><Send size={16}/>{busy ? 'Sending…' : 'Save update'}</button></form>; }
function Thread({ id, back }: {
    id: number;
    back: () => void;
}) { const qc = useQueryClient(); const [before, setBefore] = useState<number | null>(null); const [err, setErr] = useState(''); const key = ['support', 'ticket', id, before] as const; const q = useQuery({ queryKey: key, queryFn: async () => {
    const cached = qc.getQueryData<Detail>(key);
    const params = new URLSearchParams();
    if (before) params.set('before', String(before));
    if (cached?.revision) params.set('revision', cached.revision);
    const result = await admin<Detail | { unchanged: true; revision: string }>(`/support/tickets/${id}?${params}`);
    if ('unchanged' in result) {
        if (!cached) return admin<Detail>(`/support/tickets/${id}${before ? `?before=${before}` : ''}`);
        return cached;
    }
    return result;
}, refetchInterval: before ? false : 10000, refetchIntervalInBackground: false, retry: false }); const t = q.data?.ticket; const refresh = () => { setBefore(null); void qc.invalidateQueries({ queryKey: ['support'] }); }; async function markRead() { if (!t)
    return; try {
    await admin(`/support/tickets/${id}/read`, 'POST', { through: t.last_client_event });
    refresh();
}
catch (e) {
    setErr(message(e));
} } return <><button className="button secondary" onClick={back}><ArrowLeft size={17}/> All tickets</button><QueryProblem pending={q.isPending} error={q.error} retry={() => void q.refetch()}/>{t && <><div className="panel cs-thread-panel"><div className="cs-row"><div><span className="eyebrow">{t.client_code} · {t.client_name}</span><h2>{t.subject}</h2><small>{label(t.category)} · Ticket #{t.id}</small></div><Status value={t.status}/></div>{t.last_client_event > t.admin_read_event && <button className="button secondary compact" onClick={() => void markRead()}><CheckCircle2 size={16}/> Mark conversation read</button>}<ErrorNotice text={err}/>{q.data?.before && <button className="button secondary compact" onClick={() => setBefore(q.data!.before)}>Older messages</button>}{before && <button className="button secondary compact" onClick={() => setBefore(null)}>Latest messages</button>}<div className="cs-thread">{q.data?.events.map(e => e.message ? <article key={e.uuid} className={`cs-message ${e.message.sender === 'admin' ? 'mine' : ''}`}><div className="cs-row"><strong>{e.message.sender === 'admin' ? 'BrightForge Labs' : t.client_name}</strong><small>{e.message.created_at}</small></div><p>{e.message.body}</p>{e.message.image && ['image/png', 'image/jpeg'].includes(e.message.image_mime || '') && <a href={`data:${e.message.image_mime};base64,${e.message.image}`} download={`support-${e.uuid}.${e.message.image_mime === 'image/png' ? 'png' : 'jpg'}`}><img alt="Support screenshot (download)" className="cs-image" src={`data:${e.message.image_mime};base64,${e.message.image}`}/></a>}</article> : <small className="cs-status-event" key={e.uuid}>{e.created_at} · Status: {label(e.ticket.status)} · {e.ticket.priority}</small>)}</div></div><ReplyForm key={`${t.id}-${t.status}-${t.priority}`} ticket={t} onSaved={refresh}/></>}</>; }
export function SupportInbox() { const [selected, setSelected] = useState<number | null>(null); const [search, setSearch] = useState(''); const [state, setState] = useState(''); const [page, setPage] = useState(1); const q = useQuery({ queryKey: ['support', 'tickets', page, search, state], queryFn: () => admin<Page<Ticket>>(`/support/tickets?page=${page}&q=${encodeURIComponent(search)}&status=${encodeURIComponent(state)}`), enabled: !selected, refetchInterval: 10000, refetchIntervalInBackground: false, retry: false }); return <><Heading icon={Headset} title="Support inbox" desc="Software issues from independent PG installations. Unread conversations are listed first."/>{selected ? <Thread key={selected} id={selected} back={() => setSelected(null)}/> : <><SupportOverview /><div className="panel"><div className="cs-toolbar"><input aria-label="Search tickets" placeholder="Search business, code or subject" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}/><select aria-label="Filter ticket status" value={state} onChange={e => { setState(e.target.value); setPage(1); }}><option value="">All statuses</option>{states.map(s => <option key={s} value={s}>{label(s)}</option>)}</select><button className="button secondary" onClick={() => void q.refetch()}><RefreshCw size={16}/> Refresh</button></div><QueryProblem pending={q.isPending} error={q.error} retry={() => void q.refetch()}/>{q.data && <>{q.data.data.map(t => <button className="cs-ticket" key={t.id} onClick={() => setSelected(t.id)}><span className="record-icon"><Headset size={20}/></span><div><small>#{t.id} · {t.client_name} · {t.client_code}</small><strong>{t.subject}</strong><small>{t.updated_at}{t.last_client_event > t.admin_read_event ? ' · Unread' : ''}</small></div><span className={t.priority === 'urgent' ? 'cs-warn' : ''}>{t.priority}</span><Status value={t.status}/></button>)}{!q.data.data.length && <Empty>No support tickets found.</Empty>}<Pager page={page} last={q.data.last_page} total={q.data.total} onChange={setPage}/></>}</div></>}</>; }
export function Announcements() { const qc = useQueryClient(); const [page, setPage] = useState(1); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [client, setClient] = useState<number | null>(null); const [search, setSearch] = useState(''); const [all, setAll] = useState(true); const q = useQuery({ queryKey: ['support', 'announcements', page], queryFn: () => admin<Page<Announcement>>(`/support/announcements?page=${page}`) }); const c = useQuery({ queryKey: ['support', 'announcement-clients', search], queryFn: () => admin<Page<Installation>>(`/support/installations?q=${encodeURIComponent(search)}`), enabled: !all }); async function publish(e: FormEvent<HTMLFormElement>) { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form); if (!all && !client) {
    setError('Select a business.');
    return;
} if (!window.confirm(all ? 'Publish to all installations, including future installations that sync?' : 'Publish to the selected installation?'))
    return; setBusy(true); setError(''); try {
    await admin('/support/announcements', 'POST', { client_id: all ? null : client, title: f.get('title'), body: f.get('body') });
    form.reset();
    setAll(true);
    setClient(null);
    setPage(1);
    void qc.invalidateQueries({ queryKey: ['support', 'announcements'] });
}
catch (e) {
    setError(message(e));
}
finally {
    setBusy(false);
} } return <><Heading icon={Megaphone} title="Product announcements" desc="Publish maintenance and software notices to client owners. Delivery occurs on synchronization."/><form className="panel cs-form" onSubmit={publish}><h2>Publish announcement</h2><Field label="Audience"><select value={all ? 'all' : 'one'} onChange={e => { setAll(e.target.value === 'all'); setClient(null); }}><option value="all">All installations</option><option value="one">One registered business</option></select></Field>{!all && <><Field label="Find a business"><input value={search} onChange={e => { setSearch(e.target.value); setClient(null); }} placeholder="Search name or PG code"/></Field><Field label="Select business"><select required value={client ?? ''} onChange={e => setClient(Number(e.target.value) || null)}><option value="">Select a business</option>{c.data?.data.filter(x => x.status !== 'archived').map(x => <option key={x.id} value={x.id}>{x.name} · {x.code}</option>)}</select></Field><QueryProblem pending={c.isPending} error={c.error} retry={() => void c.refetch()}/></>}<Field label="Title"><input required name="title" maxLength={150}/></Field><Field label="Message"><textarea required name="body" maxLength={4000} rows={4}/></Field><ErrorNotice text={error}/><button className="button primary" disabled={busy}><Megaphone size={16}/>{busy ? 'Publishing…' : 'Publish announcement'}</button></form><div className="panel"><h2>Published notices</h2><QueryProblem pending={q.isPending} error={q.error} retry={() => void q.refetch()}/>{q.data && <>{q.data.data.map(a => <article className="cs-ann" key={a.id}><div className="cs-row"><strong>{a.title}</strong><small>{a.created_at} · {a.client_name || 'All installations'}</small></div><p>{a.body}</p></article>)}{!q.data.data.length && <Empty>No announcements published.</Empty>}<Pager page={page} last={q.data.last_page} total={q.data.total} onChange={setPage}/></>}</div></>; }
