import { PaymentBell } from './modules/operations/Business';
import { LoginPage as Login } from './modules/auth/LoginPage';
import SupportPage, { SupportBell } from './modules/support/SupportPage';
import { Headset } from 'lucide-react';
import { InstallApp } from './modules/pwa/InstallApp';
import { CheckinManager, PublicCheckin } from './modules/operations/Checkin';
import { ClipboardList } from 'lucide-react';
import { BusinessAttention, ListingManager, PublicListing, Reports } from './modules/operations/Business';
import { ChartNoAxesCombined, Globe } from 'lucide-react';
import { TenantWorkspace } from './modules/operations/TenantWorkspace';
import { Attention, ComplaintBell, Complaints } from './modules/operations/Complaints';
import { OwnerMeals } from './modules/owner/OwnerMeals';
import { Notices, MoveoutNotices } from './modules/operations/ResidentServices';
import { MessageSquare, Utensils, Megaphone, DoorOpen } from 'lucide-react';
import { Wallet } from 'lucide-react';
import { FinancePage } from './modules/finance/FinancePage';
import SoftwareUpdates, { UpdateNotice } from './modules/updates/SoftwareUpdates';
import { Download as UpdateIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { BedDouble, Building2, CalendarDays, ChevronRight, LayoutDashboard, LogOut, Menu, Moon, ShieldCheck, Sun, UsersRound, Settings2, X } from 'lucide-react';
import { api, ApiError } from './api';
import type { Settings, User, Workspace } from './types';
import { AnimatedPage, Brand, ErrorState, Loading, useTheme } from './ui';
import { Dashboard, BedMap, Properties, Tenants, Team, SettingsPage } from './pages';
import { initials } from './utils';
import { toast } from 'sonner';
const ownerNav = [{ to: '/', label: 'Overview', icon: LayoutDashboard }, { to: '/properties', label: 'Properties', icon: Building2, owner: true }, { to: '/beds', label: 'Bed map', icon: BedDouble }, { to: '/tenants', label: 'Tenants', icon: UsersRound }, { to: '/finance', label: 'Rent & payments', icon: Wallet, owner: true }, { to: '/complaints', label: 'Complaints', icon: MessageSquare }, { to: '/food', label: 'Food & kitchen', icon: Utensils }, { to: '/notices', label: 'Notices', icon: Megaphone }, { to: '/moveout', label: 'Move-out notices', icon: DoorOpen, owner: true }, { to: '/reports', label: 'Expenses & reports', icon: ChartNoAxesCombined, owner: true }, { to: '/website', label: 'Website & enquiries', icon: Globe, owner: true }, { to: '/checkins', label: 'Online check-in', icon: ClipboardList, owner: true }, { to: '/team', label: 'Team & access', icon: ShieldCheck, owner: true }, { to: '/support', label: 'Help & support', icon: Headset, owner: true }, { to: '/updates', label: 'Software updates', icon: UpdateIcon, owner: true }, { to: '/settings', label: 'Settings', icon: Settings2, owner: true }];
export default function App() {
    const qc = useQueryClient();
    const location = useLocation();
    const { theme, toggle } = useTheme();
    const brand = useQuery({ queryKey: ['branding'], queryFn: () => api<Partial<Settings>>('/branding') });
    const session = useQuery({ queryKey: ['me'], queryFn: () => api<User>('/me') });
    const [signingOut, setSigningOut] = useState(false);
    useEffect(() => { if (brand.data?.name)
        document.title = brand.data.name; if (brand.data?.accent)
        document.documentElement.style.setProperty('--brand', brand.data.accent); }, [brand.data]);
    const onLogin = (u: User) => { qc.removeQueries({ predicate: q => !['me', 'branding'].includes(String(q.queryKey[0])) }); qc.setQueryData(['me'], u); void qc.invalidateQueries({ queryKey: ['branding'] }); };
    const logout = async () => { setSigningOut(true); try {
        await api('/logout', 'POST');
        qc.clear();
        qc.setQueryData(['me'], null);
        window.location.replace('/');
    }
    catch (e) {
        toast.error(e instanceof Error ? e.message : 'Logout failed.');
    }
    finally {
        setSigningOut(false);
    } };
    const checkinMatch = location.pathname.match(/^\/check-in\/([A-Za-z0-9]{64})$/);
    if (checkinMatch) return <PublicCheckin token={checkinMatch[1]}/>;
    if (location.pathname === '/listing') return <PublicListing/>;
    if (session.isPending)
        return <div className="boot"><Brand settings={brand.data}/><Loading /></div>;
    if (session.isError && !(session.error instanceof ApiError && [401, 403].includes(session.error.status)))
        return <div className="boot"><ErrorState error={session.error} retry={() => void session.refetch()}/></div>;
    const user = session.isError ? undefined : session.data;
    if (!user)
        return <Login settings={brand.data} onLogin={onLogin} theme={theme} toggle={toggle}/>;
    if (user.role === 'tenant')
        return <TenantWorkspace key={user.id} user={user} settings={brand.data} theme={theme} toggle={toggle} logout={logout} signingOut={signingOut} changed={u => qc.setQueryData(['me'], u)}/>;
    return <StaffPortal key={user.id} user={user} settings={brand.data} theme={theme} toggle={toggle} logout={logout} signingOut={signingOut}/>;
}
function StaffPortal({ user, settings, theme, toggle, logout, signingOut }: {
    user: User;
    settings?: Partial<Settings>;
    theme: string;
    toggle: () => void;
    logout: () => void;
    signingOut: boolean;
}) {
    const query = useQuery({ queryKey: ['workspace', user.id], queryFn: () => api<Workspace>('/workspace') });
    const qc = useQueryClient();
    const loc = useLocation();
    const [drawer, setDrawer] = useState(false);
    const links = ownerNav.filter(x => !x.owner || user.role === 'owner');
    const primaryRoutes = user.role === 'owner' ? ['/', '/tenants', '/finance', '/beds'] : ['/', '/tenants', '/beds', '/complaints'];
    const primaryLinks = primaryRoutes.flatMap(route => links.filter(link => link.to === route));
    const mobileNames: Record<string,string> = { '/': 'Home', '/tenants': 'Tenants', '/finance': 'Rent', '/beds': 'Beds', '/complaints': 'Issues' };
    useEffect(() => { setDrawer(false); }, [loc.pathname]);
    useEffect(() => {
        if (!drawer) return;
        const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setDrawer(false); };
        window.addEventListener('keydown', close);
        return () => window.removeEventListener('keydown', close);
    }, [drawer]);
    const refresh = () => { void qc.invalidateQueries({ queryKey: ['workspace', user.id] }); void qc.invalidateQueries({ queryKey: ['branding'] }); void qc.invalidateQueries({ queryKey: ['finance'] }); };
    const data = query.data;
    const selected = links.find(x => x.to === loc.pathname) || links[0];
    const side = <><Brand settings={data?.settings || settings}/><div className="nav-label">WORKSPACE</div><nav>{links.map(x => <NavLink end={x.to === '/'} key={x.to} to={x.to} onClick={() => setDrawer(false)}><x.icon size={20}/><span>{x.label}</span><ChevronRight size={15} className="nav-arrow"/></NavLink>)}</nav><div className="side-bottom"><InstallApp/><div className="account"><span className="avatar">{initials(user.name)}</span><div><strong>{user.name}</strong><small>{user.role}</small></div><button className="icon-btn" disabled={signingOut} onClick={logout} aria-label="Sign out"><LogOut size={19}/></button></div></div></>;
    return <div className="shell owner-shell"><aside className="sidebar">{side}</aside>{drawer && <><button className="drawer-scrim" aria-label="Close menu" onClick={() => setDrawer(false)}/><aside className="sidebar mobile-drawer"><button className="icon-btn drawer-close" aria-label="Close navigation" onClick={() => setDrawer(false)}><X /></button>{side}</aside></>}<div className="shell-body"><header className="topbar"><div className="crumb"><button className="icon-btn mobile-only" aria-label="Open navigation" onClick={() => setDrawer(true)}><Menu /></button><span className="desktop-only">Workspace</span><ChevronRight size={15} className="desktop-only"/><strong>{selected.label}</strong></div><div className="top-actions"><ComplaintBell user={user}/>{user.role === 'owner' && <PaymentBell/>}{user.role === 'owner' && <SupportBell/>}<span className="date-label"><CalendarDays size={16}/>{new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}</span><button className="icon-btn" onClick={toggle} aria-label="Toggle theme">{theme === 'dark' ? <Sun size={20}/> : <Moon size={20}/>}</button><span className="avatar small-avatar">{initials(user.name)}</span></div></header><main className="main-content">{query.isPending ? <Loading /> : query.isError ? <ErrorState error={query.error} retry={refresh}/> : data && <AnimatedPage key={loc.pathname}><Routes><Route path="/" element={<><Attention user={user}/>{user.role === 'owner' && <><BusinessAttention/><UpdateNotice/></>}<Dashboard data={data} user={user} refresh={refresh}/></>}/><Route path="/complaints" element={<Complaints user={user}/>}/><Route path="/food" element={<OwnerMeals user={user}/>}/><Route path="/notices" element={<Notices user={user} data={data}/>}/>{user.role === 'owner' && <Route path="/moveout" element={<MoveoutNotices user={user}/>}/>}<Route path="/beds" element={<BedMap data={data} refresh={refresh} owner={user.role === 'owner'}/>}/><Route path="/tenants" element={<Tenants data={data} user={user} refresh={refresh}/>}/>{user.role === 'owner' && <><Route path="/checkins" element={<CheckinManager data={data} refresh={refresh}/>}/><Route path="/reports" element={<Reports data={data}/>}/><Route path="/website" element={<ListingManager/>}/><Route path="/finance" element={<FinancePage data={data} refresh={refresh}/>}/><Route path="/properties" element={<Properties data={data} refresh={refresh}/>}/><Route path="/team" element={<Team data={data} refresh={refresh}/>}/><Route path="/support" element={<SupportPage/>}/><Route path="/updates" element={<SoftwareUpdates/>}/><Route path="/settings" element={<SettingsPage data={data} refresh={refresh}/>}/></>}<Route path="*" element={<Navigate to="/" replace/>}/></Routes></AnimatedPage>}</main><footer className="desktop-footer">{data?.settings.name || settings?.name || 'PG Manager'} <span>Built by BrightForge Labs</span></footer></div><nav className="bottom-nav">{primaryLinks.map(x => <NavLink end={x.to === '/'} key={x.to} to={x.to}><x.icon size={22}/><span>{mobileNames[x.to] ?? x.label}</span></NavLink>)}<button onClick={() => setDrawer(true)} aria-expanded={drawer} className={!primaryRoutes.includes(loc.pathname) ? 'active' : ''}><Menu size={22}/><span>More</span></button></nav></div>;
}
