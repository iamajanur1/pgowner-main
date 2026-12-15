import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Megaphone, Utensils, DoorOpen, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../api';
import { Button, Empty, ErrorState, Field, Form, Header, Loading, Modal, Panel, Select, save } from '../../ui';
import type { User, Workspace } from '../../types';
import { today } from '../../utils';
import { label } from './Complaints';

interface Notice { id: number; building_id: number | null; title: string; body: string; created_at: string }
interface MealData { enabled: boolean; day: string; menu: { weekday: number; meal: string; menu: string }[]; counts: Record<string, number>; skips: string[] }
interface Moveout { id: number; tenant_name: string; last_day: string; status: string; note: string | null }
const meals = ['breakfast', 'lunch', 'dinner'];
const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function Notices({ user, data }: { user: User; data?: Workspace }) {
    const [publishing, setPublishing] = useState(false);
    const query = useQuery({ queryKey: ['notices', user.id], queryFn: () => api<{ notices: Notice[] }>('/operations/notices'), refetchInterval: 30000 });
    if (query.isPending) return <Loading/>;
    if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()}/>;
    return <>
        <Header eyebrow="" title="Notices" description="Updates from your property." action={user.role !== 'tenant' && <Button icon={Plus} onClick={() => setPublishing(true)}>New notice</Button>}/>
        {user.role !== 'tenant' && publishing && <Modal title="New notice" description="Send an announcement to your residents." onClose={() => setPublishing(false)}><Form label="Publish" onClose={() => setPublishing(false)} onSave={values => save('/operations/notices', 'POST', values, 'Notice published', () => void query.refetch(), () => setPublishing(false))}>
            {user.role === 'owner' && <Field label="Audience"><Select name="building_id"><option value="">All buildings</option>{data?.buildings.map(building => <option value={building.id} key={building.id}>{building.name}</option>)}</Select></Field>}
            <Field label="Title"><input name="title" required maxLength={140}/></Field>
            <Field label="Message"><textarea name="body" required maxLength={3000} rows={4}/></Field>
        </Form></Modal>}
        <Panel>{query.data.notices.length ? query.data.notices.map(notice => <article key={notice.id} className="notice-item"><small>{notice.created_at.slice(0, 10)}</small><h3>{notice.title}</h3><p>{notice.body}</p></article>) : <Empty icon={Megaphone} title="No announcements" description="New notices will appear here."/>}</Panel>
    </>;
}

export function Meals({ user }: { user: User }) {
    const [day, setDay] = useState(today);
    const [busy, setBusy] = useState('');
    const query = useQuery({ queryKey: ['meals', user.id, day], queryFn: () => api<MealData>(`/operations/meals?day=${day}`) });
    if (query.isPending) return <Loading/>;
    if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()}/>;
    if (!query.data.enabled) return <Panel><Empty icon={Utensils} title="Food service disabled" description="This property does not offer food management."/></Panel>;
    const result = query.data;
    const weekday = new Date(`${day}T12:00:00`).getDay() || 7;
    const tenant = user.role === 'tenant';
    async function toggle(meal: string) {
        setBusy(meal);
        try {
            await api('/operations/meal-skip', 'POST', { day, meal, skip: !result.skips.includes(meal) });
            await query.refetch();
            toast.success('Meal preference updated');
        } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not update meal'); }
        finally { setBusy(''); }
    }
    return <>
        <Header eyebrow="" title={tenant ? 'Food & meals' : 'Kitchen & food'} description={tenant ? 'See the menu and skip a future meal.' : 'Plan meals using resident counts.'}/>
        <Panel><Field label="Date"><input type="date" value={day} onChange={event => { if (event.target.value) setDay(event.target.value); }}/></Field>
            <div className="ops-grid">{meals.map(meal => <article className="ops-card" key={meal}><Utensils size={21}/><h3>{label(meal)}</h3><p>{result.menu.find(item => item.weekday === weekday && item.meal === meal)?.menu ?? 'Menu not set'}</p>{tenant ? <Button kind="outline" disabled={day <= today() || !!busy} onClick={() => void toggle(meal)}>{result.skips.includes(meal) ? 'Restore meal' : 'Skip meal'}</Button> : <><strong>{result.counts[meal] ?? 0}</strong><small>Plates required</small></>}</article>)}</div>
            {tenant && <p className="muted small">Meal preferences can be changed until the day before the meal. Skipping does not automatically change rent.</p>}
        </Panel>
        {user.role === 'owner' && <Panel><h2>Set weekly menu</h2><Form label="Save menu" onSave={values => save('/operations/menu', 'PUT', values, 'Menu saved', () => void query.refetch())}><div className="form-grid"><Field label="Day"><Select name="weekday">{weekdays.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}</Select></Field><Field label="Meal"><Select name="meal">{meals.map(meal => <option key={meal} value={meal}>{label(meal)}</option>)}</Select></Field></div><Field label="Menu"><input name="menu" required maxLength={250}/></Field></Form></Panel>}
        <Panel><h2>Weekly menu</h2>{tenant && <div className="resident-week-menu">{weekdays.map((name,index) => <details key={name} open={index+1===weekday}><summary>{name}</summary>{meals.map(meal => <div className="detail-line" key={meal}><span>{label(meal)}</span><b>{result.menu.find(item => item.weekday === index+1 && item.meal === meal)?.menu ?? "—"}</b></div>)}</details>)}</div>}<div className={`table-wrap ${tenant ? "resident-week-table" : ""}`}><table><thead><tr><th>Day</th>{meals.map(meal => <th key={meal}>{label(meal)}</th>)}</tr></thead><tbody>{weekdays.map((name, index) => <tr key={name}><td>{name}</td>{meals.map(meal => <td key={meal}>{result.menu.find(item => item.weekday === index + 1 && item.meal === meal)?.menu ?? '—'}</td>)}</tr>)}</tbody></table></div></Panel>
    </>;
}

export function MoveoutNotices({ user }: { user: User }) {
    const query = useQuery({ queryKey: ['moveout-notices', user.id], queryFn: () => api<{ notices: Moveout[] }>('/operations/moveout') });
    if (query.isPending) return <Loading/>;
    if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()}/>;
    const tenant = user.role === 'tenant';
    return <>
        <Header eyebrow="" title="Move-out notices" description="Notify the owner of your planned last day. Final checkout is completed separately."/>
        {tenant && !query.data.notices.some(notice => notice.status === 'pending') && <Panel><Form label="Submit notice" onSave={values => save('/operations/moveout', 'POST', values, 'Notice submitted', () => void query.refetch())}><Field label="Last day of stay"><input name="last_day" type="date" min={today()} required/></Field><Field label="Message"><textarea name="note" maxLength={500} rows={3}/></Field></Form></Panel>}
        <Panel>{query.data.notices.length ? query.data.notices.map(notice => <article className="notice-item" key={notice.id}><h3>{tenant ? 'Your notice' : notice.tenant_name}</h3><p><CalendarDays size={16}/> Last day: {notice.last_day}</p><span className="pill">{notice.status}</span><p>{notice.note}</p>{!tenant && notice.status === 'pending' && <Form label="Save decision" onSave={values => save(`/operations/moveout/${notice.id}`, 'PATCH', values, 'Notice reviewed', () => void query.refetch())}><Field label="Decision"><Select name="status"><option value="accepted">Accept notice</option><option value="rejected">Reject notice</option></Select></Field></Form>}</article>) : <Empty icon={DoorOpen} title="No move-out notices" description="Submitted notices appear here."/>}</Panel>
    </>;
}
