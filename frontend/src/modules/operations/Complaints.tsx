import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertCircle, Bell, CheckCircle2, Droplets, Image, MapPin, MessageSquare, Plus, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../api';
import { Button, Empty, ErrorState, Field, Form, Header, Loading, Modal, Panel, Select, save } from '../../ui';
import type { User } from '../../types';
import { ScheduleChargeForm } from './Charges';

export interface Complaint {
    id: number;
    tenant_id: number;
    tenant_name: string;
    category: string;
    priority: 'low' | 'normal' | 'high' | 'urgent';
    status: 'open' | 'in_progress' | 'resolved' | 'closed';
    location: string;
    title: string;
    description: string;
    response: string | null;
    created_at: string;
    has_photo: number | boolean;
}

const categories = ['water', 'electricity', 'internet', 'cleaning', 'food', 'security', 'maintenance', 'other'];
const priorities = ['low', 'normal', 'high', 'urgent'];
const statuses = ['open', 'in_progress', 'resolved', 'closed'];
export const label = (value: string) => value.replaceAll('_', ' ');
const isOpen = (complaint: Complaint) => ['open', 'in_progress'].includes(complaint.status);

export function useComplaints(user: User) {
    return useQuery({
        queryKey: ['complaints', user.id],
        queryFn: () => api<{ complaints: Complaint[] }>('/operations/complaints'),
        enabled: !user.must_change_pin,
        refetchInterval: user.role === 'tenant' ? 30000 : 15000,
    });
}

export function Attention({ user }: { user: User }) {
    const query = useComplaints(user);
    const open = (query.data?.complaints ?? []).filter(isOpen);
    if (query.isError) return <p className="muted small">Could not load resident alerts. <Link to="/complaints">Open complaints</Link></p>;
    if (!open.length) return null;
    return (
        <Panel className="attention-panel">
            <div className="section-heading">
                <div><h2><Bell size={19}/> Needs attention</h2><p>{open.length} unresolved resident issues</p></div>
                <Link className="btn outline" to="/complaints">View all</Link>
            </div>
            {open.slice(0, 5).map(item => (
                <Link to={`/complaints?issue=${item.id}`} className="attention-row" key={item.id}>
                    <AlertCircle size={20} className={`priority-icon ${item.priority}`}/>
                    <div><b>{item.title}</b><small>{item.location} · {item.tenant_name}</small></div>
                    <span className={`priority ${item.priority}`}>{item.priority}</span>
                </Link>
            ))}
        </Panel>
    );
}

export function ComplaintBell({ user }: { user: User }) {
    const query = useComplaints(user);
    const previous = useRef<Set<number> | null>(null);
    useEffect(() => {
        if (!query.data) return;
        const active = query.data.complaints.filter(isOpen);
        const current = new Set(active.map(item => item.id));
        if (previous.current) {
            const newlyUrgent = active.filter(item => !previous.current!.has(item.id) && ['urgent', 'high'].includes(item.priority));
            if (newlyUrgent.length) {
                toast.warning(`${newlyUrgent.length} high-priority resident issue(s)`, {
                    description: newlyUrgent[0].location,
                });
            }
        }
        previous.current = current;
    }, [query.data]);
    const count = query.data?.complaints.filter(isOpen).length ?? 0;
    return <Link to="/complaints" className="icon-btn complaint-bell" aria-label={`${count} unresolved complaints`}><Bell size={21}/>{count > 0 && <span>{Math.min(count, 99)}</span>}</Link>;
}

export function Complaints({ user }: { user: User }) {
    const query = useComplaints(user);
    const client = useQueryClient();
    const [filter, setFilter] = useState('active');
    const [create, setCreate] = useState(false);
    const [selected, setSelected] = useState<number | null>(() => Number(new URLSearchParams(window.location.search).get('issue')) || null);
    const refresh = () => { void client.invalidateQueries({ queryKey: ['complaints'] }); };
    if (query.isPending) return <Loading/>;
    if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()}/>;
    const tenant = user.role === 'tenant';
    const rows = query.data.complaints.filter(item => filter === 'all' || (filter === 'active' ? isOpen(item) : !isOpen(item)));
    if (!tenant && filter === 'active') rows.sort((a, b) => priorities.indexOf(b.priority) - priorities.indexOf(a.priority));
    const active = query.data.complaints.find(item => item.id === selected);
    return (
        <>
            <Header eyebrow="" title={tenant ? 'Report an issue' : 'Complaints & maintenance'} description={tenant ? 'Tell your PG about a problem and follow its progress.' : 'Track issues by building, room and priority.'} action={tenant && <Button icon={Plus} onClick={() => setCreate(true)}>New issue</Button>}/>
            <Panel>
                <div className="filter-tabs">
                    {['active', 'resolved', 'all'].map(value => <button key={value} onClick={() => setFilter(value)} className={filter === value ? 'active' : ''}>{label(value)}</button>)}
                </div>
                {rows.length ? <div className="issue-list">{rows.map(item => (
                    <button key={item.id} className="issue-row" onClick={() => setSelected(item.id)}>
                        <span className="record-icon">{item.category === 'water' ? <Droplets size={21}/> : item.category === 'electricity' ? <Zap size={21}/> : <MessageSquare size={21}/>}</span>
                        <div className="issue-title"><b>{item.title}</b><small>{item.location}{!tenant && ` · ${item.tenant_name}`}</small><small>{item.created_at.slice(0, 10)} · {label(item.category)}</small></div>
                        <span className={`priority ${item.priority}`}>{item.priority}</span>
                        <span className="pill">{label(item.status)}</span>
                    </button>
                ))}</div> : <Empty icon={CheckCircle2} title="No issues here" description="Complaints and their updates appear here."/>}
            </Panel>
            {create && <Modal title="Report an issue" description="Your current building, room and bed are attached automatically." onClose={() => setCreate(false)}>
                <Form label="Submit issue" onClose={() => setCreate(false)} onSave={async values => {
                    const body = new FormData();
                    for (const [key, value] of Object.entries(values)) {
                        if (!(value instanceof File) || value.size > 0) body.append(key, value);
                    }
                    await save('/operations/complaints', 'POST', body, 'Issue submitted', refresh, () => setCreate(false));
                }}>
                    <Field label="Category"><Select name="category" required>{categories.map(value => <option key={value} value={value}>{label(value)}</option>)}</Select></Field>
                    <Field label="Priority"><Select name="priority" defaultValue="normal">{priorities.map(value => <option key={value} value={value}>{label(value)}</option>)}</Select></Field>
                    <Field label="Issue title"><input name="title" required maxLength={140} placeholder="e.g. No water in bathroom"/></Field>
                    <Field label="Description"><textarea name="description" required maxLength={2000} rows={4}/></Field>
                    <Field label="Photo (optional)"><input name="photo" type="file" accept="image/jpeg,image/png,image/webp"/></Field>
                    <p className="muted small">For immediate danger, contact the owner or emergency services directly.</p>
                </Form>
            </Modal>}
            {active && <ComplaintDetail key={active.id} item={active} user={user} refresh={refresh} close={() => setSelected(null)}/>}
        </>
    );
}

function ComplaintDetail({ item, user, refresh, close }: { item: Complaint; user: User; refresh: () => void; close: () => void }) {
    const [charge, setCharge] = useState(false);
    const history = useQuery({ queryKey: ['complaint-history', user.id, item.id], queryFn: () => api<{ updates: { status: string; message: string; created_at: string }[] }>(`/operations/complaints/${item.id}/history`) });
    return (
        <Modal title={item.title} description={item.location} onClose={close}>
            <div className="action-wrap"><span className={`priority ${item.priority}`}>{item.priority}</span><span className="pill">{label(item.status)}</span></div>
            <p className="issue-description">{item.description}</p>
            {Boolean(item.has_photo) && <a className="btn outline" href={`/api/operations/complaints/${item.id}/photo`} target="_blank" rel="noreferrer"><Image size={17}/> View photo</a>}
            <h3 className="subheading">Updates</h3>
            {history.isError ? <p>Could not load history.</p> : (history.data?.updates ?? []).map((update, index) => <div className="notice-item" key={index}><b>{label(update.status)}</b><p>{update.message}</p><small>{update.created_at}</small></div>)}
            {user.role !== 'tenant' && <Form label="Save update" onSave={values => save(`/operations/complaints/${item.id}`, 'PATCH', values, 'Issue updated', () => { refresh(); void history.refetch(); })}>
                <div className="form-grid"><Field label="Status"><Select name="status" defaultValue={item.status}>{statuses.map(value => <option key={value} value={value}>{label(value)}</option>)}</Select></Field><Field label="Priority"><Select name="priority" defaultValue={item.priority}>{priorities.map(value => <option key={value} value={value}>{label(value)}</option>)}</Select></Field></div>
                <Field label="Response to tenant"><textarea name="message" required maxLength={2000} rows={3}/></Field>
            </Form>}
            {user.role === 'owner' && <><Button kind="outline" onClick={() => setCharge(value => !value)}>{charge ? 'Cancel charge form' : 'Schedule an applicable charge'}</Button>{charge && <ScheduleChargeForm tenantId={item.tenant_id} complaintId={item.id} onComplete={() => setCharge(false)}/>}</>}
        </Modal>
    );
}
