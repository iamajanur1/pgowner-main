import { useState, type FormEvent } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Headset, RefreshCw, Bell, Plus, ChevronLeft, ChevronRight, Send, CheckCircle2, Clock3, ShieldCheck, Paperclip, ArrowLeft } from 'lucide-react';
import { api } from '../../api';
import './support.css';
import { useSupportSync } from './useSupportSync';
type Summary = {
    enabled: boolean;
    unread: number;
    pending: number;
    code: string | null;
    version: string;
    last_sync_at: string | null;
    last_error: string | null;
    cursor?: number;
    announcement_cursor?: number;
};
type Ticket = {
    uuid: string;
    subject: string;
    category: string;
    priority: string;
    status: string;
    last_admin_event: number;
    owner_read_event: number;
    updated_at: string;
};
type Message = {
    id: number;
    uuid: string;
    sender: string;
    body: string;
    image: string | null;
    image_mime: string | null;
    created_at: string;
    delivered_at: string | null;
};
type Announcement = {
    id: number;
    title: string;
    body: string;
    created_at: string;
    read_at: string | null;
};
type Page<T> = {
    data: T[];
    current_page: number;
    last_page: number;
    total: number;
};
const categories = [['login', 'Login & access'], ['billing', 'Billing & payments'], ['tenants', 'Tenant management'], ['pwa', 'App installation'], ['performance', 'Performance'], ['technical', 'Technical issue'], ['feature', 'Feature request'], ['other', 'Other']];
const errorText = (e: unknown) => e instanceof Error ? e.message : 'Request failed.';
const label = (x: string) => x.replaceAll('_', ' ');
async function imageData(file: File | null) { if (!file)
    return null; if (file.size > 1048576 || !['image/png', 'image/jpeg'].includes(file.type))
    throw new Error('Select a PNG or JPEG screenshot up to 1 MB.'); return new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(new Error('Could not read screenshot.')); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.readAsDataURL(file); }); }
function Image({ message: m }: {
    message: Message;
}) { return m.image && ['image/png', 'image/jpeg'].includes(m.image_mime || '') ? <a download={`support-${m.uuid}.${m.image_mime === 'image/png' ? 'png' : 'jpg'}`} href={`data:${m.image_mime};base64,${m.image}`}><img className="ss-image" alt="Attached screenshot (download)" src={`data:${m.image_mime};base64,${m.image}`}/></a> : null; }
function Pager({ page, last, change }: {
    page: number;
    last: number;
    change: (n: number) => void;
}) { return <div className="ss-row ss-pager"><button className="btn outline" disabled={page <= 1} onClick={() => change(page - 1)}><ChevronLeft size={16}/> Previous</button><small>Page {page} of {last}</small><button className="btn outline" disabled={page >= last} onClick={() => change(page + 1)}>Next <ChevronRight size={16}/></button></div>; }
export function SupportBell() { const { pathname } = useLocation(); const q = useQuery({ queryKey: ['software-support', 'summary'], queryFn: () => api<Summary>('/support/summary'), refetchInterval: pathname === '/support' ? false : 30000, refetchIntervalInBackground: false }); return q.data?.enabled ? <NavLink className="icon-btn ss-bell" to="/support" aria-label={`Software support, ${q.data.unread} unread`} title="Software support"><Bell size={20}/>{q.data.unread > 0 && <span>{q.data.unread}</span>}</NavLink> : null; }
function Compose({ ticket, onSaved }: {
    ticket?: string;
    onSaved: (uuid: string) => void;
}) { const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [requestId, setRequestId] = useState(() => crypto.randomUUID()); async function submit(e: FormEvent<HTMLFormElement>) { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form); setBusy(true); setError(''); try {
    const file = f.get('image');
    const image = await imageData(file instanceof File && file.size ? file : null);
    const body = { request_uuid: requestId, subject: f.get('subject'), category: f.get('category'), priority: f.get('priority'), body: f.get('body'), image, consent: f.get('consent') === 'on' };
    const r = await api<{
        uuid: string;
    }>(ticket ? `/support/tickets/${ticket}/reply` : '/support/tickets', 'POST', body);
    form.reset();
    setRequestId(crypto.randomUUID());
    onSaved(r.uuid);
}
catch (e) {
    setError(errorText(e));
}
finally {
    setBusy(false);
} } return <form className="ss-card ss-form" onSubmit={submit}><h2>{ticket ? 'Reply to BrightForge Labs' : 'New software support ticket'}</h2>{!ticket && <><label>Subject<input required name="subject" maxLength={150} placeholder="Brief description of the issue"/></label><div className="ss-form-grid"><label>Category<select name="category">{categories.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label><label>Priority<select name="priority"><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></label></div></>}<label>{ticket ? 'Message' : 'What happened?'}<textarea name="body" required maxLength={4000} rows={4} placeholder="Describe the issue and steps to reproduce it."/></label><label><span><Paperclip size={15}/> Screenshot (optional)</span><input type="file" name="image" accept="image/png,image/jpeg"/><small>PNG/JPEG · up to 1 MB · remove private information first.</small></label><label className="ss-consent"><input type="checkbox" name="consent" required/> I consent to sending this message and optional screenshot to BrightForge Labs. No tenant records, passwords or identity documents.</label>{error && <div role="alert" className="ss-error">{error}</div>}<button className="btn primary" disabled={busy}><Send size={16}/>{busy ? 'Saving…' : ticket ? 'Send reply' : 'Send ticket'}</button></form>; }
function Thread({ uuid, back, refresh, send }: {
    uuid: string;
    back: () => void;
    refresh: () => void;
    send: () => void;
}) { const [before, setBefore] = useState<number | null>(null); const [error, setError] = useState(''); const q = useQuery({ queryKey: ['software-support', 'thread', uuid, before], queryFn: () => api<{
        ticket: Ticket;
        messages: Message[];
        before: number | null;
    }>(`/support/tickets/${uuid}${before ? `?before=${before}` : ''}`), refetchOnWindowFocus: false }); const t = q.data?.ticket; async function markRead() { if (!t)
    return; try {
    await api(`/support/tickets/${uuid}/read`, 'POST', { through: t.last_admin_event });
    refresh();
}
catch (e) {
    setError(errorText(e));
} } return <><button className="btn outline" onClick={back}><ArrowLeft size={16}/> All tickets</button>{q.isPending ? <p>Loading conversation…</p> : q.error ? <div role="alert" className="ss-error">{errorText(q.error)}</div> : t && <><article className="ss-card"><div className="ss-row"><div><small className="muted">{label(t.category)} · {t.uuid.slice(0, 8).toUpperCase()}</small><h2>{t.subject}</h2></div><span className="ss-tag">{label(t.status)} · {t.priority}</span></div>{t.last_admin_event > t.owner_read_event && <button className="btn outline" onClick={() => void markRead()}><CheckCircle2 size={16}/> Mark conversation read</button>}{q.data?.before && <button className="btn outline" onClick={() => setBefore(q.data!.before)}>Older messages</button>}{before && <button className="btn outline" onClick={() => setBefore(null)}>Latest messages</button>}<div className="ss-thread">{q.data?.messages.map(m => <div key={m.uuid} className={`ss-message ${m.sender === 'owner' ? 'mine' : ''}`}><div className="ss-row"><strong>{m.sender === 'owner' ? 'Your business' : 'BrightForge Labs'}</strong><small>{m.created_at}</small></div><p>{m.body}</p><Image message={m}/>{m.sender === 'owner' && <small>{m.delivered_at ? 'Delivered' : 'Queued · awaiting sync'}</small>}</div>)}</div>{error && <p role="alert" className="ss-error">{error}</p>}</article><Compose ticket={uuid} onSaved={() => { setBefore(null); refresh(); send(); }}/></>}</>; }
export default function SupportPage() { const qc = useQueryClient(); const [tab, setTab] = useState<'tickets' | 'announcements'>('tickets'); const [page, setPage] = useState(1); const [selected, setSelected] = useState<string | null>(null); const [create, setCreate] = useState(false); const q = useQuery({ queryKey: ['software-support', 'summary'], queryFn: () => api<Summary>('/support/summary'), refetchOnWindowFocus: false }); const s = q.data; const { busy, notice, setNotice, sync } = useSupportSync(!!s?.enabled, !!selected); const tickets = useQuery({ queryKey: ['software-support', 'tickets', page], queryFn: () => api<Page<Ticket>>(`/support/tickets?page=${page}`), enabled: !!s?.enabled && tab === 'tickets' && !selected, refetchOnWindowFocus: false }); const announcements = useQuery({ queryKey: ['software-support', 'announcements', page], queryFn: () => api<Page<Announcement>>(`/support/announcements?page=${page}`), enabled: !!s?.enabled && tab === 'announcements', refetchOnWindowFocus: false }); const refresh = () => { void qc.invalidateQueries({ queryKey: ['software-support'] }); }; async function read(id: number) { try {
    await api(`/support/announcements/${id}/read`, 'POST');
    refresh();
}
catch (e) {
    setNotice(errorText(e));
} } return <section className="ss-page"><header className="ss-heading"><div className="ss-heading-icon"><Headset size={29}/></div><div><small>BRIGHTFORGE LABS</small><h1>Help & support</h1><p>Software assistance for your PG business.</p></div>{s?.enabled && <button className="btn outline" disabled={busy} onClick={() => sync(true)}><RefreshCw size={16}/>{busy ? 'Syncing…' : 'Sync now'}</button>}</header>{q.isPending ? <div className="ss-card">Loading support…</div> : q.error ? <div className="ss-error" role="alert">{errorText(q.error)} <button className="btn outline" onClick={() => void q.refetch()}>Retry</button></div> : !s?.enabled ? <div className="ss-card"><ShieldCheck size={30}/><h2>Support connection not configured</h2><p>PG Manager works independently. Ask BrightForge Labs to pair this installation.</p><small>Version {s?.version}</small></div> : <><div className="ss-stats"><article className="ss-card"><small>Installation</small><strong>{s.code}</strong><span>Version {s.version}</span></article><article className="ss-card"><small>Queued messages</small><strong>{s.pending}</strong><span><Clock3 size={14}/> Saved locally until delivered</span></article><article className="ss-card"><small>Last successful sync</small><strong className="ss-time">{s.last_sync_at || 'Not connected yet'}</strong><span>{s.last_error || 'Auto-sync while support is open'}</span></article></div>{notice && <p role="status" className="ss-card">{notice}</p>}<div className="ss-row ss-tabs"><div><button className={`btn ${tab === 'tickets' ? 'primary' : 'outline'}`} onClick={() => { setTab('tickets'); setSelected(null); setPage(1); }}>Tickets</button><button className={`btn ${tab === 'announcements' ? 'primary' : 'outline'}`} onClick={() => { setTab('announcements'); setSelected(null); setPage(1); }}>Announcements {s.unread > 0 ? `(${s.unread} unread total)` : ''}</button></div>{tab === 'tickets' && !selected && <button className="btn primary" onClick={() => setCreate(!create)}><Plus size={16}/>{create ? 'Cancel' : 'New ticket'}</button>}</div>{tab === 'tickets' ? (selected ? <Thread key={selected} uuid={selected} back={() => setSelected(null)} refresh={refresh} send={() => sync()}/> : <>{create && <Compose onSaved={uuid => { setCreate(false); setSelected(uuid); refresh(); sync(); }}/>}<div className="ss-card"><h2>My tickets</h2>{tickets.isPending ? <p>Loading…</p> : tickets.error ? <p className="ss-error">{errorText(tickets.error)}</p> : !tickets.data?.data.length ? <div className="ss-empty"><Headset size={36}/><p>No support tickets yet.</p></div> : tickets.data.data.map(t => <button className="ss-ticket" key={t.uuid} onClick={() => { setSelected(t.uuid); setCreate(false); }}><div><strong>{t.subject}</strong><small>{label(t.category)} · {t.updated_at}{t.last_admin_event > t.owner_read_event ? ' · New update' : ''}</small></div><span className="ss-tag">{label(t.status)}</span><ChevronRight size={17}/></button>)}{tickets.data && <Pager page={page} last={tickets.data.last_page} change={setPage}/>}</div></>) : <div className="ss-card"><h2>Product announcements</h2>{announcements.isPending ? <p>Loading…</p> : announcements.error ? <p className="ss-error">{errorText(announcements.error)}</p> : announcements.data?.data.length ? announcements.data.data.map(a => <article className="ss-ann" key={a.id}><div className="ss-row"><strong>{a.title}</strong><small>{a.created_at}</small></div><p>{a.body}</p>{!a.read_at && <button className="btn outline" onClick={() => void read(a.id)}>Mark read</button>}</article>) : <p>No announcements yet.</p>}{announcements.data && <Pager page={page} last={announcements.data.last_page} change={setPage}/>}</div>}</>}<div className="ss-foot"><ShieldCheck size={18}/> Property complaints remain separate. Only support content and limited technical health information are shared.</div></section>; }
