import { ReleaseManager, BusinessManagement } from './UpdateManagement';
import { PackageCheck as ReleaseIcon, Archive as LifecycleIcon } from 'lucide-react';
import { Installations, SupportInbox, Announcements, SupportNotification, SupportOverview } from './Support';
import { Activity, Headset, Megaphone } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { NavLink, Route, Routes, Navigate } from 'react-router-dom';
import { ArrowUpRight, Building2, CalendarClock, CircleDollarSign, ClipboardList, LayoutDashboard, LogOut, Menu, Plus, Search, ShieldCheck, X, RefreshCw, Mail, Server, Package, ArrowRight, Edit3, Globe } from 'lucide-react';
import { admin, HttpError, money, message, localDate } from './api';
import { Brand, ThemeButton, ErrorNotice, Field, Modal, Status, Pager, Empty } from './ui';
type Admin = {
    id: number;
    name: string;
    email: string;
};
type Client = {
    id: number;
    code: string;
    name: string;
    slug: string;
    owner_name: string;
    email: string | null;
    phone: string | null;
    city: string | null;
    hosting_provider: string | null;
    version: string | null;
    package: string | null;
    status: string;
    installed_on: string | null;
    hosting_renewal: string | null;
    maintenance_renewal: string | null;
    directory_enabled: boolean | number;
    notes: string | null;
};
type Enquiry = {
    id: number;
    name: string;
    business: string;
    email: string | null;
    phone: string | null;
    city: string | null;
    message: string;
    status: string;
    notes: string | null;
    created_at: string;
};
type Receipt = {
    id: number;
    client_id: number;
    client_name: string;
    client_code: string;
    kind: string;
    amount_paise: number;
    received_on: string;
    reference: string | null;
    notes: string | null;
    voided_at: string | null;
};
type Page<T> = {
    data: T[];
    current_page: number;
    last_page: number;
    total: number;
};
type Config = {
    client_domain: string;
    public_url: string;
};
type DashboardData = {
    clients: number;
    active: number;
    enquiries: number;
    renewals: number;
    month_revenue_paise: number;
    total_revenue_paise: number;
    recent_clients: Pick<Client, 'id' | 'code' | 'name' | 'slug' | 'status' | 'version'>[];
    renewal_clients: Pick<Client, 'id' | 'code' | 'name' | 'hosting_renewal' | 'maintenance_renewal'>[];
    recent_enquiries: Pick<Enquiry, 'id' | 'business' | 'name' | 'status' | 'created_at'>[];
};
const clientStates = ['planned', 'active', 'paused', 'suspended', 'archived', 'pending_deletion', 'deleted'];
const enquiryStates = ['new', 'contacted', 'qualified', 'converted', 'closed'];
const navigation = [{ to: '/admin', label: 'Overview', icon: LayoutDashboard }, { to: '/admin/clients', label: 'Businesses', icon: Building2 }, { to: '/admin/lifecycle', label: 'Business lifecycle', icon: LifecycleIcon }, { to: '/admin/updates', label: 'Software updates', icon: ReleaseIcon }, { to: '/admin/renewals', label: 'Renewals & versions', icon: CalendarClock }, { to: '/admin/enquiries', label: 'Product enquiries', icon: Mail }, { to: '/admin/revenue', label: 'Revenue', icon: CircleDollarSign }, { to: '/admin/installations', label: 'Installations', icon: Activity }, { to: '/admin/support', label: 'Support inbox', icon: Headset }, { to: '/admin/announcements', label: 'Announcements', icon: Megaphone }];
function Heading({ kicker, title, description, action }: {
    kicker: string;
    title: string;
    description: string;
    action?: ReactNode;
}) { return <header className="page-heading"><div><span className="eyebrow">{kicker}</span><h1>{title}</h1><p>{description}</p></div>{action}</header>; }
function QueryState({ pending, error, retry, children }: {
    pending: boolean;
    error: unknown;
    retry: () => void;
    children: ReactNode;
}) { if (pending)
    return <div role="status" className="empty">Loading workspace…</div>; if (error)
    return <div className="panel"><ErrorNotice text={message(error)}/><button className="button secondary" onClick={retry}><RefreshCw size={16}/> Retry</button></div>; return <>{children}</>; }
function Login({ onLogin }: {
    onLogin: (u: Admin) => void;
}) { const [busy, setBusy] = useState(false); const [error, setError] = useState(''); async function submit(e: FormEvent<HTMLFormElement>) { e.preventDefault(); setBusy(true); setError(''); try {
    onLogin(await admin('/login', 'POST', Object.fromEntries(new FormData(e.currentTarget))));
}
catch (e) {
    setError(message(e));
}
finally {
    setBusy(false);
} } return <div className="admin-login"><div className="login-brand"><Brand /><ThemeButton /></div><div className="login-layout"><div className="login-intro"><span className="eyebrow">BRIGHTFORGE LABS · PRIVATE WORKSPACE</span><h1>Every installation.<br />One control centre.</h1><p>Manage your software customers, deployments, renewals and enquiries.</p><div className="login-security"><ShieldCheck size={24}/> Restricted administrator access</div></div><form className="form-card" onSubmit={submit}><div className="feature-icon"><ShieldCheck size={26}/></div><h2>Sign in</h2><p>Use your administrator credentials.</p><Field label="Email address"><input required name="email" type="email" autoComplete="username"/></Field><Field label="Password"><input required name="password" type="password" autoComplete="current-password"/></Field><ErrorNotice text={error}/><button className="button primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in securely'}<ArrowRight size={17}/></button></form></div></div>; }
function Overview() { const q = useQuery({ queryKey: ['dashboard'], queryFn: () => admin<DashboardData>('/dashboard') }); const d = q.data; return <><Heading kicker="CONTROL CENTRE" title="Business overview" description="Your registered installations and commercial activity at a glance." action={<NavLink className="button primary" to="/admin/clients"><Building2 size={17}/> Manage businesses</NavLink>}/><QueryState pending={q.isPending} error={q.error} retry={() => void q.refetch()}>{d && <><SupportOverview/><div className="metric-grid">{[{ label: 'Registered businesses', value: d.clients, icon: Building2, sub: 'Excludes archived' }, { label: 'Active installations', value: d.active, icon: Server, sub: 'Manually tracked status' }, { label: 'New enquiries', value: d.enquiries, icon: Mail, sub: 'Awaiting first review' }, { label: 'Renewals due', value: d.renewals, icon: CalendarClock, sub: 'Overdue or next 30 days' }, { label: 'Received this month', value: money(d.month_revenue_paise), icon: CircleDollarSign, sub: 'Recorded service receipts' }, { label: 'Lifetime receipts', value: money(d.total_revenue_paise), icon: ClipboardList, sub: 'Excludes voided entries' }].map(({ label, value, icon: Icon, sub }) => <article className="metric" key={label}><div><span>{label}</span><span className="metric-icon"><Icon size={20}/></span></div><strong>{value}</strong><small>{sub}</small></article>)}</div><div className="dashboard-grid"><article className="panel"><div className="panel-head"><h2>Recent businesses</h2><NavLink to="/admin/clients">View all <ArrowUpRight size={15}/></NavLink></div>{d.recent_clients.length ? d.recent_clients.map(c => <div className="record-row" key={c.id}><span className="record-icon"><Building2 size={19}/></span><div><strong>{c.name}</strong><small>{c.code} · {c.version || 'Version not recorded'}</small></div><Status value={c.status}/></div>) : <Empty>No businesses registered yet.</Empty>}</article><article className="panel"><div className="panel-head"><h2>Renewals to review</h2><NavLink to="/admin/renewals">View all <ArrowUpRight size={15}/></NavLink></div>{d.renewal_clients.length ? d.renewal_clients.map(c => <div className="record-row" key={c.id}><span className="record-icon"><CalendarClock size={19}/></span><div><strong>{c.name}</strong><small>Hosting: {c.hosting_renewal || '—'} · Service: {c.maintenance_renewal || '—'}</small></div></div>) : <Empty>No upcoming renewals recorded.</Empty>}</article><article className="panel wide"><div className="panel-head"><h2>Latest product enquiries</h2><NavLink to="/admin/enquiries">View inbox <ArrowUpRight size={15}/></NavLink></div>{d.recent_enquiries.length ? d.recent_enquiries.map(c => <div className="record-row" key={c.id}><span className="record-icon"><Mail size={19}/></span><div><strong>{c.business}</strong><small>{c.name} · {c.created_at.slice(0, 10)}</small></div><Status value={c.status}/></div>) : <Empty>Enquiries submitted through the product website will appear here.</Empty>}</article></div><div className="info-strip"><ShieldCheck size={20}/><span>Client databases remain independent. Live heartbeat and software support are managed in the installation and support workspaces.</span></div></>}</QueryState></>; }
function FilterBar({ q, setQ, status, setStatus, states }: {
    q: string;
    setQ: (v: string) => void;
    status: string;
    setStatus: (v: string) => void;
    states: string[];
}) { return <div className="filter-bar"><label className="search-field"><Search size={18}/><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search records…" aria-label="Search records" maxLength={100}/></label><select aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option>{states.map(s => <option key={s} value={s}>{s}</option>)}</select></div>; }
function useDebounced(value: string) { const [debounced, setDebounced] = useState(value); useEffect(() => { const timer = window.setTimeout(() => setDebounced(value), 300); return () => window.clearTimeout(timer); }, [value]); return debounced; }
function useList<T>(key: string) { const [q, setQ] = useState(''); const term = useDebounced(q); const [status, setStatus] = useState(''); const [page, setPage] = useState(1); const query = useQuery({ queryKey: [key, term, status, page], queryFn: () => admin<Page<T>>(`/${key}?${new URLSearchParams({ q: term, status, page: String(page) })}`) }); return { query, page, setPage, q, setQ: (v: string) => { setQ(v); setPage(1); }, status, setStatus: (v: string) => { setStatus(v); setPage(1); } }; }
function ClientEditor({ client, domain, onClose }: {
    client: Client | null;
    domain: string;
    onClose: () => void;
}) { const qc = useQueryClient(); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [slug, setSlug] = useState(client?.slug || ''); const [status, setStatus] = useState(client?.status || 'planned'); const fields: [
    keyof Client,
    string,
    string?
][] = [['name', 'Business name *'], ['owner_name', 'Owner / contact name *'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['city', 'City / location'], ['hosting_provider', 'Hosting provider'], ['version', 'Installed software version'], ['package', 'Service package'], ['installed_on', 'Installed on', 'date'], ['hosting_renewal', 'Hosting renewal', 'date'], ['maintenance_renewal', 'Maintenance renewal', 'date']]; async function submit(e: FormEvent<HTMLFormElement>) { e.preventDefault(); const values = Object.fromEntries(new FormData(e.currentTarget)); setBusy(true); setError(''); try {
    await admin(client ? `/clients/${client.id}` : '/clients', client ? 'PUT' : 'POST', { ...values, directory_enabled: values.directory_enabled === 'on' });
    await Promise.all([qc.invalidateQueries({ queryKey: ['clients'] }), qc.invalidateQueries({ queryKey: ['dashboard'] })]);
    onClose();
}
catch (e) {
    setError(message(e));
}
finally {
    setBusy(false);
} } return <Modal title={client ? `Edit ${client.name}` : 'Register a business'} onClose={() => { if (!busy)
    onClose(); }}><form onSubmit={submit} className="editor"><p className="muted">Register only deployment and business contact information. Never store hosting credentials here.</p>{client && <div className="info-strip">Business code: <strong>{client.code}</strong></div>}<div className="form-grid">{fields.slice(0, 2).map(([key, label]) => <Field key={key} label={label}><input name={key} required defaultValue={String(client?.[key] ?? '')} maxLength={key === 'name' ? 150 : 120}/></Field>)}<Field wide label="Unique subdomain *"><div className="input-suffix"><input required name="slug" value={slug} maxLength={63} onChange={e => setSlug(e.target.value.toLowerCase())} placeholder="arbhawan"/><span>.{domain}</span></div></Field>{fields.slice(2).map(([key, label, type]) => <Field key={key} label={label}><input name={key} type={type || 'text'} defaultValue={String(client?.[key] ?? '')} maxLength={key === 'email' ? 255 : key === 'phone' ? 30 : key === 'version' ? 40 : key === 'package' ? 80 : 120}/></Field>)}<Field label="Installation status"><select name="status" value={status} onChange={e => setStatus(e.target.value)}>{(client ? [client.status] : ['planned', 'active']).map(s => <option key={s}>{s}</option>)}</select></Field><Field wide label="Internal notes"><textarea name="notes" maxLength={4000} rows={3} defaultValue={client?.notes || ''}/></Field></div><label className="check-label"><input type="checkbox" name="directory_enabled" defaultChecked={Boolean(client?.directory_enabled)}/> Publish business-code lookup on the product website (only active installations appear).</label><ErrorNotice text={error}/><div className="modal-actions"><button type="button" className="button secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save business'}</button></div></form></Modal>; }
function Clients({ domain, renewals = false }: {
    domain: string;
    renewals?: boolean;
}) { const list = useList<Client>('clients'); const [editor, setEditor] = useState<Client | null | undefined>(undefined); const { query } = list; const data = query.data; return <><Heading kicker="CLIENT REGISTRY" title={renewals ? 'Renewals & versions' : 'Registered businesses'} description={renewals ? 'Track recorded hosting dates, maintenance dates and installed versions.' : 'Manage unique installations, contacts and deployment metadata.'} action={<button className="button primary" onClick={() => setEditor(null)}><Plus size={18}/> Register business</button>}/><div className="panel table-panel"><FilterBar {...list} states={clientStates}/><QueryState pending={query.isPending} error={query.error} retry={() => void query.refetch()}>{data && <>{data.data.length ? <div className="table-scroll"><table><thead><tr><th>Business</th><th>{renewals ? 'Hosting renewal' : 'Subdomain'}</th><th>{renewals ? 'Service renewal' : 'Owner'}</th><th>Version</th><th>Status</th><th>Actions</th></tr></thead><tbody>{data.data.map(c => <tr key={c.id}><td><strong>{c.name}</strong><small>{c.code} {c.city ? `· ${c.city}` : ''}</small></td><td>{renewals ? <RenewalDate date={c.hosting_renewal}/> : <>{c.slug}.{domain}<small>{c.hosting_provider || 'Hosting not recorded'}</small></>}</td><td>{renewals ? <RenewalDate date={c.maintenance_renewal}/> : <>{c.owner_name}<small>{c.phone || c.email || '—'}</small></>}</td><td>{c.version || '—'}</td><td><Status value={c.status}/></td><td><button className="icon-button" onClick={() => setEditor(c)} aria-label={`Edit ${c.name}`}><Edit3 size={17}/></button>{c.status === 'active' && <a className="icon-button" href={`https://${c.slug}.${domain}`} target="_blank" rel="noreferrer" aria-label={`Open ${c.name}`}><ArrowUpRight size={17}/></a>}</td></tr>)}</tbody></table></div> : <Empty>No matching businesses. Register your first installation to get started.</Empty>}<Pager page={data.current_page} last={data.last_page} total={data.total} onChange={list.setPage}/></>}</QueryState></div>{editor !== undefined && <ClientEditor client={editor} domain={domain} onClose={() => setEditor(undefined)}/>}</>; }
function RenewalDate({ date }: {
    date: string | null;
}) { if (!date)
    return <span className="muted">Not recorded</span>; const days = Math.round((Date.parse(date) - Date.parse(localDate())) / 86400000); return <><span>{date}</span>{days < 0 ? <small className="danger">Overdue</small> : days <= 30 ? <small className="warning">Due in {days} days</small> : null}</>; }
function EnquiryEditor({ record, onClose }: {
    record: Enquiry;
    onClose: () => void;
}) { const qc = useQueryClient(); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); async function save(e: FormEvent<HTMLFormElement>) { e.preventDefault(); setBusy(true); setError(''); try {
    await admin(`/enquiries/${record.id}`, 'PATCH', Object.fromEntries(new FormData(e.currentTarget)));
    await Promise.all([qc.invalidateQueries({ queryKey: ['enquiries'] }), qc.invalidateQueries({ queryKey: ['dashboard'] })]);
    onClose();
}
catch (e) {
    setError(message(e));
}
finally {
    setBusy(false);
} } return <Modal title={record.business} onClose={() => { if (!busy)
    onClose(); }}><form className="editor" onSubmit={save}><div className="info-strip"><div><strong>{record.name}</strong><p>{[record.email, record.phone, record.city].filter(Boolean).join(' · ')}</p></div></div><p className="enquiry-message">{record.message}</p><Field label="Lead status"><select name="status" defaultValue={record.status}>{enquiryStates.map(s => <option key={s}>{s}</option>)}</select></Field><Field label="Internal follow-up notes"><textarea name="notes" rows={4} maxLength={4000} defaultValue={record.notes || ''}/></Field><ErrorNotice text={error}/><div className="modal-actions"><button type="button" className="button secondary" onClick={onClose} disabled={busy}>Cancel</button><button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></div></form></Modal>; }
function Enquiries() { const list = useList<Enquiry>('enquiries'); const [selected, setSelected] = useState<Enquiry | null>(null); const { query } = list; return <><Heading kicker="SALES INBOX" title="Product enquiries" description="Review genuine enquiries from the landing page and record follow-ups."/><div className="panel table-panel"><FilterBar {...list} states={enquiryStates}/><QueryState pending={query.isPending} error={query.error} retry={() => void query.refetch()}>{query.data && <>{query.data.data.length ? <div className="table-scroll"><table><thead><tr><th>Business</th><th>Contact</th><th>Received</th><th>Status</th><th>Action</th></tr></thead><tbody>{query.data.data.map(e => <tr key={e.id}><td><strong>{e.business}</strong><small>{e.city || '—'}</small></td><td>{e.name}<small>{e.email || e.phone}</small></td><td>{e.created_at.slice(0, 10)}</td><td><Status value={e.status}/></td><td><button className="button secondary compact" onClick={() => setSelected(e)}>Review</button></td></tr>)}</tbody></table></div> : <Empty>No matching enquiries.</Empty>}<Pager page={query.data.current_page} last={query.data.last_page} total={query.data.total} onChange={list.setPage}/></>}</QueryState></div>{selected && <EnquiryEditor record={selected} onClose={() => setSelected(null)}/>}</>; }
function ReceiptEditor({ onClose }: {
    onClose: () => void;
}) { const qc = useQueryClient(); const [term, setTerm] = useState(''); const search = useDebounced(term); const [client, setClient] = useState<Client | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const q = useQuery({ queryKey: ['receipt-client-search', search], queryFn: () => admin<Page<Client>>(`/clients?${new URLSearchParams({ q: search })}`), enabled: !client }); async function submit(e: FormEvent<HTMLFormElement>) { e.preventDefault(); if (!client)
    return; setBusy(true); setError(''); try {
    await admin('/receipts', 'POST', { ...Object.fromEntries(new FormData(e.currentTarget)), client_id: client.id });
    await Promise.all([qc.invalidateQueries({ queryKey: ['receipts'] }), qc.invalidateQueries({ queryKey: ['dashboard'] })]);
    onClose();
}
catch (e) {
    setError(message(e));
}
finally {
    setBusy(false);
} } return <Modal title="Record a received payment" onClose={() => { if (!busy)
    onClose(); }}><form className="editor" onSubmit={submit}><p className="muted">Record actual software or service income, not tenant rent or expected invoices.</p>{client ? <div className="info-strip"><strong>{client.name} · {client.code}</strong><button type="button" className="button secondary compact" onClick={() => setClient(null)}>Change</button></div> : <><Field label="Search and select business"><input value={term} onChange={e => setTerm(e.target.value)} placeholder="Business name or code"/></Field><ErrorNotice text={q.error ? message(q.error) : ''}/><div className="client-picker">{q.data?.data.map(c => <button type="button" key={c.id} onClick={() => setClient(c)}>{c.name}<small>{c.code}</small></button>)}{q.data?.data.length === 0 && <Empty>No matching businesses.</Empty>}</div></>}<div className="form-grid"><Field label="Payment category"><select name="kind"><option value="setup">Software setup</option><option value="maintenance">Maintenance</option><option value="customization">Customization</option><option value="other">Other</option></select></Field><Field label="Received amount (₹) *"><input required name="amount" inputMode="decimal" placeholder="5000.00" pattern="[0-9]{1,8}(\.[0-9]{1,2})?"/></Field><Field label="Date received *"><input required type="date" name="received_on" defaultValue={localDate()} max={localDate()}/></Field><Field label="Payment reference"><input name="reference" maxLength={120}/></Field><Field wide label="Notes"><textarea name="notes" rows={2} maxLength={1000}/></Field></div><ErrorNotice text={error}/><div className="modal-actions"><button type="button" className="button secondary" onClick={onClose} disabled={busy}>Cancel</button><button className="button primary" disabled={busy || !client}>{busy ? 'Recording…' : 'Record payment'}</button></div></form></Modal>; }
function Revenue() { const qc = useQueryClient(); const [page, setPage] = useState(1); const [editor, setEditor] = useState(false); const [voiding, setVoiding] = useState<Receipt | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const q = useQuery({ queryKey: ['receipts', page], queryFn: () => admin<Page<Receipt>>(`/receipts?page=${page}`) }); async function voidReceipt() { if (!voiding)
    return; setBusy(true); setError(''); try {
    await admin(`/receipts/${voiding.id}/void`, 'POST');
    await Promise.all([qc.invalidateQueries({ queryKey: ['receipts'] }), qc.invalidateQueries({ queryKey: ['dashboard'] })]);
    setVoiding(null);
}
catch (e) {
    setError(message(e));
}
finally {
    setBusy(false);
} } return <><Heading kicker="COMMERCIAL RECORDS" title="Revenue ledger" description="Track actual software setup and service income. This is not a client rent ledger." action={<button className="button primary" onClick={() => setEditor(true)}><Plus size={18}/> Record payment</button>}/><div className="panel table-panel"><QueryState pending={q.isPending} error={q.error} retry={() => void q.refetch()}>{q.data && <>{q.data.data.length ? <div className="table-scroll"><table><thead><tr><th>Business</th><th>Category</th><th>Amount</th><th>Received</th><th>Reference / notes</th><th>Status</th><th>Action</th></tr></thead><tbody>{q.data.data.map(r => <tr key={r.id}><td><strong>{r.client_name}</strong><small>{r.client_code}</small></td><td>{r.kind}</td><td>{money(r.amount_paise)}</td><td>{r.received_on}</td><td>{r.reference || '—'}<small>{r.notes || ''}</small></td><td><Status value={r.voided_at ? 'voided' : 'received'}/></td><td>{!r.voided_at && <button className="button secondary compact" onClick={() => { setError(''); setVoiding(r); }}>Void</button>}</td></tr>)}</tbody></table></div> : <Empty>No payments recorded yet.</Empty>}<Pager page={q.data.current_page} last={q.data.last_page} total={q.data.total} onChange={setPage}/></>}</QueryState></div>{editor && <ReceiptEditor onClose={() => setEditor(false)}/>}{voiding && <Modal title="Void payment record?" onClose={() => { if (!busy)
    setVoiding(null); }}><p>{money(voiding.amount_paise)} · {voiding.client_name}. The record will be retained for audit but excluded from revenue totals. This does not refund money.</p><ErrorNotice text={error}/><div className="modal-actions"><button className="button secondary" disabled={busy} onClick={() => setVoiding(null)}>Cancel</button><button className="button danger-button" disabled={busy} onClick={() => void voidReceipt()}>{busy ? 'Voiding…' : 'Confirm void'}</button></div></Modal>}</>; }
function Workspace({ user, onLogout }: {
    user: Admin;
    onLogout: () => void;
}) { const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const config = useQuery({ queryKey: ['config'], queryFn: () => admin<Config>('/settings') }); async function logout() { setBusy(true); setError(''); try {
    await admin('/logout', 'POST');
    onLogout();
}
catch (e) {
    setError(message(e));
}
finally {
    setBusy(false);
} } return <div className="central-shell">{open && <button className="nav-scrim" aria-label="Close menu" onClick={() => setOpen(false)}/>}<aside className={open ? 'central-sidebar open' : 'central-sidebar'}><Brand /><button className="icon-button sidebar-close" onClick={() => setOpen(false)} aria-label="Close menu"><X /></button><span className="side-label">WORKSPACE</span><nav>{navigation.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === '/admin'} onClick={() => setOpen(false)}><Icon size={19}/>{label}</NavLink>)}</nav><div className="sidebar-bottom"><span className="side-label">CENTRAL EDITION · STAGE 2</span>{config.data && <a href={config.data.public_url}><Globe size={18}/> Product website <ArrowUpRight size={14}/></a>}<div className="admin-account"><span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span><div><strong>{user.name}</strong><small>Administrator</small></div><button className="icon-button" onClick={() => void logout()} disabled={busy} aria-label="Sign out"><LogOut size={18}/></button></div><ErrorNotice text={error}/></div></aside><div className="central-body"><header className="central-topbar"><div><button className="icon-button sidebar-toggle" onClick={() => setOpen(true)} aria-label="Open menu"><Menu /></button><span>PG Manager <span className="muted">/ Central workspace</span></span></div><div><SupportNotification/><ThemeButton /><span className="avatar small">{user.name.slice(0, 1).toUpperCase()}</span></div></header><main className="central-main"><QueryState pending={config.isPending} error={config.error} retry={() => void config.refetch()}>{config.data && <Routes><Route path="/admin" element={<Overview />}/><Route path="/admin/clients" element={<Clients key="clients" domain={config.data.client_domain}/>}/><Route path="/admin/renewals" element={<Clients key="renewals" domain={config.data.client_domain} renewals/>}/><Route path="/admin/enquiries" element={<Enquiries />}/><Route path="/admin/revenue" element={<Revenue />}/><Route path="/admin/installations" element={<Installations/>}/><Route path="/admin/support" element={<SupportInbox/>}/><Route path="/admin/announcements" element={<Announcements/>}/><Route path="/admin/updates" element={<ReleaseManager/>}/><Route path="/admin/lifecycle" element={<BusinessManagement/>}/><Route path="*" element={<Navigate to="/admin" replace/>}/></Routes>}</QueryState></main><footer className="central-footer">BrightForge Labs <span>Central edition · Stage 2</span></footer></div></div>; }
export default function AdminApp() { const qc = useQueryClient(); const session = useQuery({ queryKey: ['admin-session'], queryFn: () => admin<Admin>('/me'), retry: false, refetchOnWindowFocus: true }); if (session.isPending)
    return <div className="boot"><Brand /><p>Opening secure workspace…</p></div>; if (session.error && !(session.error instanceof HttpError && session.error.status === 401))
    return <div className="boot"><ErrorNotice text={message(session.error)}/><button className="button secondary" onClick={() => void session.refetch()}>Retry</button></div>; if (!session.data || session.error)
    return <Login onLogin={u => { qc.clear(); qc.setQueryData(['admin-session'], u); }}/>; return <Workspace user={session.data} onLogout={() => { qc.clear(); window.location.replace('/admin'); }}/>; }
