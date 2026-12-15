import { ResidentAccount } from '../profile/ResidentAccount';
import { ProfileReminder } from '../profile/ResidentProfile';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BedDouble, ChevronRight, DoorOpen, House, LogOut, Menu, Megaphone, MessageSquare, Moon, Sun, UserRound, Utensils, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../api';
import type { Settings, TenantHome, User } from '../../types';
import { AnimatedPage, Brand, Button, ErrorState, Field, Form, Header, Loading, Modal, Panel } from '../../ui';
import { initials, money } from '../../utils';
import { currentMonth, rupees } from '../finance/format';
import type { FinanceData } from '../finance/types';
import { TenantBills } from '../finance/TenantBills';
import { Complaints, useComplaints } from './Complaints';
import { Meals, MoveoutNotices, Notices } from './ResidentServices';
import { ScheduledCharges } from './Charges';

const navigation = [
    { id: 'home', name: 'Overview', icon: House },
    { id: 'bills', name: 'Rent & receipts', icon: Wallet },
    { id: 'complaints', name: 'Complaints', icon: MessageSquare },
    { id: 'food', name: 'Food', icon: Utensils },
    { id: 'notices', name: 'Notices', icon: Megaphone },
    { id: 'moveout', name: 'Move-out notice', icon: DoorOpen },
    { id: 'profile', name: 'My account', icon: UserRound },
] as const;
type Tab = typeof navigation[number]['id'];
interface Props { user: User; settings?: Partial<Settings>; theme: string; toggle: () => void; logout: () => void; signingOut: boolean; changed: (user: User) => void }

export function TenantWorkspace({ user, settings, theme, toggle, logout, signingOut, changed }: Props) {
    const [tab, changeTab] = useState<Tab>('home');
    const [more, setMore] = useState(false);
    const setTab = (next: Tab) => { changeTab(next); setMore(false); window.scrollTo({top:0, behavior:'instant'}); };
    const location = useQuery({ queryKey: ['tenant-home', user.id], queryFn: () => api<TenantHome>('/tenant/home'), enabled: !user.must_change_pin });
    const pinForm = <Form label="Update PIN" onSave={async values => {
        const result = await api<{ user: User }>('/pin', 'POST', values);
        changed(result.user);
        toast.success('PIN updated');
        setTab('home');
    }}>
        <Field label="Current PIN"><input name="current_pin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required/></Field>
        <Field label="New PIN"><input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required/></Field>
        <Field label="Confirm PIN"><input name="pin_confirmation" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required/></Field>
    </Form>;
    const links = navigation.filter(item => item.id !== 'food' || location.data?.food_enabled !== false);
    const content = () => {
        if (user.must_change_pin) return <Panel><Header eyebrow="" title="Set your own PIN" description="Change the temporary PIN before continuing."/>{pinForm}</Panel>;
        switch (tab) {
            case 'bills': return <><TenantBills userId={user.id}/><ScheduledCharges tenant/></>;
            case 'complaints': return <Complaints user={user}/>;
            case 'food': return <Meals user={user}/>;
            case 'notices': return <Notices user={user}/>;
            case 'moveout': return <MoveoutNotices user={user}/>;
            case 'profile':
                return <ResidentAccount user={user} stay={location.data} pinForm={pinForm}/>;
            default: return location.isPending ? <Loading/> : location.isError ? <ErrorState error={location.error} retry={() => void location.refetch()}/> : <><ProfileReminder userId={user.id} open={() => setTab('profile')}/><ResidentHome user={user} data={location.data} navigate={setTab}/></>;
        }
    };
    return <div className="resident-shell">
        <aside className="resident-sidebar">
            <Brand settings={settings}/>
            {!user.must_change_pin && <nav aria-label="Resident navigation">{links.map(item => <button key={item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}><item.icon size={20}/><span>{item.name}</span></button>)}</nav>}
            <div className="resident-account"><span className="avatar">{initials(user.name)}</span><div><b>{user.name}</b><small>Resident</small></div><button className="icon-btn" aria-label="Sign out" disabled={signingOut} onClick={logout}><LogOut size={20}/></button></div>
        </aside>
        <div className="resident-body">
            <header className="resident-topbar"><div className="resident-mobile-brand"><Brand settings={settings}/></div><strong className="resident-desktop-title">{user.must_change_pin ? 'Security' : navigation.find(item => item.id === tab)?.name}</strong><div className="top-actions"><button className="icon-btn" onClick={toggle} aria-label="Toggle theme">{theme === 'dark' ? <Sun size={20}/> : <Moon size={20}/>}</button><button className="icon-btn" disabled={signingOut} onClick={logout} aria-label="Sign out"><LogOut size={20}/></button></div></header>
            <main className="resident-main"><AnimatedPage key={user.must_change_pin ? 'pin' : tab}>{content()}</AnimatedPage></main>
        </div>
        {!user.must_change_pin && <nav className="resident-bottom" aria-label="Resident navigation">{links.filter(item => ['home', 'bills', 'complaints', 'profile'].includes(item.id)).map(item => <button key={item.id} aria-current={tab === item.id ? 'page' : undefined} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}><item.icon size={21}/><span>{item.id === 'bills' ? 'Rent' : item.id === 'profile' ? 'Account' : item.id === 'home' ? 'Home' : 'Issues'}</span></button>)}<button aria-expanded={more} className={['food','notices','moveout'].includes(tab) ? 'active' : ''} onClick={() => setMore(true)}><Menu size={21}/><span>More</span></button></nav>}
        {more && <Modal title="Property services" description="Choose a service" onClose={() => setMore(false)}><div className="resident-services">{links.filter(item => ['food','notices','moveout'].includes(item.id)).map(item => <button key={item.id} onClick={() => setTab(item.id)}><span className="record-icon"><item.icon size={20}/></span><div><b>{item.name}</b></div><ChevronRight size={18}/></button>)}</div></Modal>}
    </div>;
}

function ResidentHome({ user, data, navigate }: { user: User; data: TenantHome; navigate: (tab: Tab) => void }) {
    const bills = useQuery({ queryKey: ['my-invoices', user.id], queryFn: () => api<FinanceData>('/finance/my-invoices') });
    const issues = useComplaints(user);
    const invoices = bills.data?.invoices ?? [];
    const active = invoices.find(invoice => invoice.month.slice(0, 7) === currentMonth());
    const pending = invoices.reduce((sum, invoice) => sum + invoice.balance_paise, 0);
    const nextDue = invoices.filter(invoice => invoice.balance_paise > 0).sort((a, b) => a.due_on.localeCompare(b.due_on))[0]?.due_on;
    return <>
        <Header eyebrow="" title={`Hello, ${user.name.split(' ')[0]}`} description="Your rent, stay and property services."/>
        {bills.isError ? <ErrorState error={bills.error} retry={() => void bills.refetch()}/> : <section className="resident-rent-hero"><div className="rent-hero-label"><Wallet size={20}/> Total outstanding</div><strong>{bills.isPending ? '…' : rupees(pending)}</strong><p>{nextDue ? `Oldest unpaid due: ${nextDue}` : bills.isPending ? 'Loading bills…' : 'No unpaid invoices'}</p><div className="resident-hero-actions"><Button onClick={() => navigate('bills')}>{pending ? 'View & pay rent' : 'Rent & receipts'}<ChevronRight size={16}/></Button></div><div className="resident-hero-summary"><div><small>This month paid</small><b>{bills.isPending ? '…' : rupees(active?.paid_paise ?? 0)}</b></div><div><small>This month due</small><b>{bills.isPending ? '…' : rupees(active?.balance_paise ?? 0)}</b></div></div></section>}
        <div className="resident-content-grid">
            <Panel><div className="section-heading"><div><h2><BedDouble size={20}/> My room</h2><p>{data.bed ? `${data.bed.building} / ${data.bed.floor}` : 'No active assignment'}</p></div></div>
                <div className="room-label">{data.bed ? `Room ${data.bed.room} · ${data.bed.name}` : 'Moved out / not assigned'}</div>
                <div className="detail-line"><span>Monthly agreed rent</span><b>{money(data.tenancy?.monthly_rent)}</b></div>
                <div className="detail-line"><span>Check-in</span><b>{data.tenancy?.started_on ?? '—'}</b></div>
                {(Number(data.tenancy?.agreed_deposit ?? 0) > 0 || (data.deposit_held_paise ?? 0) > 0) && <div className="detail-line"><span>Security deposit held</span><b>{rupees(data.deposit_held_paise ?? 0)}</b></div>}
                {data.next_billing_due && <div className="detail-line"><span>Next scheduled due</span><b>{data.next_billing_due}</b></div>}
                <Button kind="outline" icon={Wallet} onClick={() => navigate('bills')}>View rent and receipts</Button>
            </Panel>
            <Panel><h2>Property services</h2><div className="resident-services">{navigation.filter(item => ['complaints', 'food', 'notices', 'moveout'].includes(item.id) && (item.id !== 'food' || data.food_enabled !== false)).map(item => <button key={item.id} onClick={() => navigate(item.id)}><span className="record-icon"><item.icon size={22}/></span><div><b>{item.name}</b><small>{item.id === 'complaints' ? `${issues.data?.complaints.filter(issue => ['open', 'in_progress'].includes(issue.status)).length ?? 0} active issues` : item.id === 'food' ? 'Menu and meal preferences' : item.id === 'notices' ? 'Property announcements' : 'Submit your planned departure'}</small></div><ChevronRight size={18}/></button>)}</div></Panel>
        </div>
    </>;
}
