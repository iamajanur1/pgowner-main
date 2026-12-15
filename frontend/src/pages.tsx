import { ResidentProfile, ProfileAttention } from './modules/profile/ResidentProfile';
import { BulkImport } from './modules/operations/BulkImport';
import { exportCsv } from './modules/operations/Business';
import { LocationPicker } from './components/LocationPicker';
import { ResidentFinance } from './modules/finance/ResidentFinance';
import { FinanceSummary } from './modules/finance/FinanceSummary';
import { useState } from 'react';
import { OwnerTenantCards } from './modules/owner/OwnerTenantCards';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { Activity, ArrowRight, ArrowRightLeft, BedDouble, BedSingle, Building2, CalendarDays, CheckCircle2, ChevronRight, DoorOpen, IndianRupee, KeyRound, Layers3, LockKeyhole, MapPin, Palette, Pencil, Plus, Search, ShieldCheck, Trash2, UserPlus, UsersRound, Wallet, Wifi, ImagePlus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from './api';
import type { Bed, Tenant, User, Workspace, Tenancy } from './types';
import { AddButton, Button, Empty, Field, Form, Header, Metric, Modal, Panel, SearchBox, Select, save, ErrorState } from './ui';
import { filterBeds, initials, money, occupancy, today } from './utils';
type DataProps = {
    data: Workspace;
    refresh: () => void;
};
function BedTile({ bed, onClick }: {
    bed: Bed;
    onClick: () => void;
}) { return <button onClick={onClick} className={`bed-tile ${bed.tenant_id !== null ? (bed.billing_status || 'occupied') : 'vacant'}`}><div className="bed-top"><BedSingle size={24} strokeWidth={1.7}/><span className="status-dot"/></div><strong>{bed.name}</strong><small>{bed.tenant_name || 'Available'}</small><span className="bed-status">{bed.tenant_id !== null ? (bed.billing_status === 'paid' ? 'Paid' : bed.billing_status === 'late' ? 'Late' : bed.billing_status === 'due' ? 'Due' : 'Occupied') : 'Vacant'}</span></button>; }
export function Dashboard({ data, user, refresh }: DataProps & {
    user: User;
}) { const [admit, setAdmit] = useState(false); const stats = occupancy(data.beds); return <><Header eyebrow="PROPERTY OVERVIEW" title={`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${user.name.split(' ')[0]}.`} description="Property occupancy and rent overview." action={<AddButton onClick={() => setAdmit(true)}>Add tenant</AddButton>}/>{user.role === 'owner' && <><ProfileAttention/><FinanceSummary /></>}<div className="metrics"><Metric icon={Building2} label="Buildings" value={data.buildings.length} detail={`${data.rooms.length} rooms across properties`}/><Metric icon={BedDouble} label="Total beds" value={stats.total} detail="Configured capacity" tone="blue"/><Metric icon={UsersRound} label="Occupied beds" value={stats.occupied} detail={`${stats.percent}% occupancy`} tone="purple"/><Metric icon={DoorOpen} label="Vacant beds" value={stats.empty} detail="Available for admission" tone="amber"/></div><div className="dashboard-grid"><Panel><div className="section-heading"><div><h2>Occupancy overview</h2><p>Live capacity by building</p></div><span className="pill"><Activity size={14}/> Live</span></div><div className="occupancy-body"><div className="ring" style={{ background: `conic-gradient(var(--brand) ${stats.percent}%, var(--soft) 0)` }}><div><strong>{stats.percent}%</strong><span>Occupied</span></div></div><div className="occupancy-list"><div><span><i className="dot filled"/> Occupied</span><b>{stats.occupied}</b></div><div><span><i className="dot vacant-dot"/> Vacant</span><b>{stats.empty}</b></div><div><span>Total capacity</span><b>{stats.total}</b></div></div></div>{data.buildings.map(b => { const s = occupancy(data.beds.filter(x => x.building_id === b.id)); return <div className="building-progress" key={b.id}><div><span>{b.name}</span><b>{s.occupied}/{s.total}</b></div><div className="progress"><i style={{ width: `${s.percent}%` }}/></div></div>; })}{!data.buildings.length && <p className="muted">Create a building to begin tracking occupancy.</p>}</Panel><Panel><div className="section-heading"><div><h2>Quick actions</h2><p>Everyday operations, one tap away</p></div></div><div className="quick-grid"><button onClick={() => setAdmit(true)}><span><UserPlus /></span><b>Add tenant</b><ChevronRight size={17}/></button><Link to="/beds"><span><BedDouble /></span><b>Bed map</b><ChevronRight size={17}/></Link><Link to="/tenants"><span><UsersRound /></span><b>Tenant directory</b><ChevronRight size={17}/></Link>{user.role === 'owner' && <><Link to="/finance"><span><Wallet/></span><b>Rent & payments</b><ChevronRight size={17}/></Link><Link to="/food"><span><CalendarDays/></span><b>Today’s kitchen</b><ChevronRight size={17}/></Link></>}{user.role === 'owner' && <Link to="/properties"><span><Building2 /></span><b>Manage properties</b><ChevronRight size={17}/></Link>}</div></Panel></div><Panel><div className="section-heading"><div><h2>Tenant directory</h2><p>Current residents</p></div><Link className="text-link" to="/tenants">View all <ArrowRight size={16}/></Link></div>{data.tenants.length ? <div className="resident-grid">{data.tenants.slice(0, 4).map(t => <div key={t.id} className="resident"><span className="avatar">{initials(t.name)}</span><div><b>{t.name}</b><small>{t.building} · {t.room}/{t.bed}</small></div></div>)}</div> : <Empty icon={UsersRound} title="No tenants yet" description="Add your first resident after setting up a vacant bed." action={<AddButton onClick={() => setAdmit(true)}>Add tenant</AddButton>}/>}</Panel>{admit && <Admission data={data} refresh={refresh} onClose={() => setAdmit(false)}/>}</>; }
export function Admission({ data, refresh, onClose, bed, initial }: {
    data: Workspace;
    refresh: () => void;
    onClose: () => void;
    bed?: Bed;
    initial?: { id: number; name: string; phone: string; address: string | null; emergency_phone: string | null };
}) {
    const vacant = data.beds.filter(item => item.tenant_id === null);
    const [rent, setRent] = useState(String(bed?.monthly_rent ?? 0));
    const [mode, setMode] = useState('new');
    return (
        <Modal title="Add resident" description="Assign a vacant bed and set the billing start." onClose={onClose}>
            {!vacant.length ? <Empty icon={BedDouble} title="No vacant beds" description="Create an available bed first."/> : (
                <Form onClose={onClose} label="Save resident" onSave={values => save('/tenants', 'POST', { ...values, admission_type: mode, checkin_id: initial?.id }, 'Resident added', refresh, onClose)}>
                    <div className="segment">
                        <button type="button" className={mode === 'new' ? 'active' : ''} onClick={() => setMode('new')}>New resident</button>
                        <button type="button" className={mode === 'existing' ? 'active' : ''} onClick={() => setMode('existing')}>Existing resident</button>
                    </div>
                    <div className="form-grid">
                        <Field label="Full name"><input name="name" defaultValue={initial?.name} required maxLength={120}/></Field>
                        <Field label="Mobile number"><input name="phone" defaultValue={initial?.phone} readOnly={Boolean(initial)} required inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10}/></Field>
                    </div>
                    <LocationPicker data={data} level="bed" vacantOnly initialId={bed?.id} onBedChange={selected => setRent(String(selected?.monthly_rent ?? 0))}/>
                    <div className="form-grid">
                        <Field label="Original joining date"><input type="date" name="started_on" defaultValue={today()} max={today()} required/></Field>
                        <Field label="Monthly rent (₹)"><input name="monthly_rent" type="number" min={0} step="0.01" value={rent} onChange={event => setRent(event.target.value)} required/></Field>
                        {mode === 'existing' && <>
                            <Field label="Next unpaid month's due date" hint="Previous months are not billed again. The same day (or month end) is used for future bills."><input type="date" name="next_due_on" min={today().slice(0, 7) + '-01'} required/></Field>
                            <Field label="Previous outstanding rent (₹)" hint="0 if all previous rent is settled."><input name="opening_balance" type="number" min={0} step="0.01" defaultValue={0} required/></Field>
                        </>}
                        <Field label="Agreed deposit (₹)" hint="Enter 0 if no deposit is required."><input name="agreed_deposit" type="number" min={0} step="0.01" defaultValue={data.settings.default_deposit} required/></Field>
                        <Field label={mode === 'existing' ? 'Deposit already held (₹)' : 'Deposit received (₹)'} hint="Separate from monthly rent."><input name="deposit_held" type="number" min={0} step="0.01" defaultValue={0} required/></Field>
                        <Field label="Temporary 4-digit PIN"><input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required/></Field>
                        <Field label="Emergency phone (optional)"><input name="emergency_phone" defaultValue={initial?.emergency_phone ?? ''} type="tel" maxLength={20}/></Field>
                    </div>
                    <Field label="Address (optional)"><textarea name="address" defaultValue={initial?.address ?? ''} rows={2} maxLength={1000}/></Field>
                </Form>
            )}
        </Modal>
    );
}
export function BedMap({ data, refresh, owner = false }: DataProps & {
    owner?: boolean;
}) { const [building, setBuilding] = useState(''); const [floor, setFloor] = useState(''); const [search, setSearch] = useState(''); const [status, setStatus] = useState('all'); const [selected, setSelected] = useState<Bed | null>(null); const [admit, setAdmit] = useState<Bed | null>(null); const [tenant, setTenant] = useState<Tenant | null>(null); const beds = filterBeds(data.beds, building, floor, search, status); const groups = Array.from(new Set(beds.map(b => b.room_id))).map(id => beds.filter(b => b.room_id === id)); const stats = occupancy(data.beds); return <><Header eyebrow="LIVE OCCUPANCY" title="Bed map" description="Every room and every bed, at a glance."/><div className="mini-stats"><div><BedDouble /><b>{stats.total}</b><span>Total beds</span></div><div><CheckCircle2 /><b>{stats.occupied}</b><span>Occupied</span></div><div><DoorOpen /><b>{stats.empty}</b><span>Vacant</span></div></div><Panel><div className="toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Find room, bed or tenant"/><Select aria-label="Building" value={building} onChange={e => { setBuilding(e.target.value); setFloor(''); }}><option value="">All buildings</option>{data.buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</Select><Select aria-label="Floor" value={floor} onChange={e => setFloor(e.target.value)}><option value="">All floors</option>{data.floors.filter(f => !building || String(f.building_id) === building).map(f => <option key={f.id} value={f.id}>{data.buildings.find(b => b.id === f.building_id)?.name} · {f.name}</option>)}</Select></div><div className="map-options"><div className="filter-tabs">{['all', 'occupied', 'vacant', 'paid', 'due', 'late'].map(x => <button key={x} onClick={() => setStatus(x)} className={status === x ? 'active' : ''}>{x === 'all' ? 'All beds' : x}</button>)}</div><small>{beds.length} beds shown</small></div></Panel><div className="room-grid">{groups.map(g => <Panel key={g[0].room_id}><div className="section-heading"><div><h2><DoorOpen size={19}/> Room {g[0].room}</h2><p>{g[0].building} · {g[0].floor}</p></div><span className="pill">{g.length} shown</span></div><div className="beds">{g.map(b => <BedTile key={b.id} bed={b} onClick={() => setSelected(b)}/>)}</div></Panel>)}</div>{!groups.length && <Panel><Empty icon={Search} title="No beds found" description="Change filters or configure your property first."/></Panel>}<p className="muted small">Rent status refers to the current billing month. Occupied without an invoice is shown as occupied.</p>{selected && <Modal title={`Bed ${selected.name}`} description={`${selected.building} · ${selected.floor} · Room ${selected.room}`} onClose={() => setSelected(null)}><div className="bed-modal"><div className={`bed-tile ${selected.tenant_id !== null ? 'occupied' : 'vacant'}`}><div className="bed-top"><BedSingle size={24}/><span className="status-dot"/></div><strong>{selected.name}</strong><small>{selected.tenant_name || 'Available'}</small></div><div><div className="detail-line"><span>Default monthly rent</span><b>{money(selected.monthly_rent)}</b></div><div className="detail-line"><span>Occupancy</span><b>{selected.tenant_name || 'Vacant'}</b></div></div></div><div className="form-actions">{selected.tenant_id === null ? <Button icon={UserPlus} onClick={() => { setAdmit(selected); setSelected(null); }}>Add tenant</Button> : <Button icon={UsersRound} onClick={() => { setTenant(data.tenants.find(t => t.id === selected.tenant_id) || null); setSelected(null); }}>View tenant</Button>}{owner && selected.tenant_id !== null && <Link className="btn primary" to={`/finance?tenant=${selected.tenant_id}`}><Wallet size={17}/> Collect rent</Link>}</div></Modal>}{admit && <Admission data={data} refresh={refresh} bed={admit} onClose={() => setAdmit(null)}/>} {tenant && <TenantDetail tenant={tenant} data={data} refresh={refresh} owner={owner} onClose={() => setTenant(null)}/>}</>; }
type Kind = 'buildings' | 'floors' | 'rooms' | 'beds';
type Property = {
    id: number;
    name: string;
    address?: string | null;
    building_id?: number;
    floor_id?: number;
    room_id?: number;
    monthly_rent?: string | number;
};
const propertyInfo = { buildings: { label: 'Building', icon: Building2, parent: null }, floors: { label: 'Floor', icon: Layers3, parent: 'building_id' }, rooms: { label: 'Room', icon: DoorOpen, parent: 'floor_id' }, beds: { label: 'Bed', icon: BedDouble, parent: 'room_id' } } as const;
export function Properties({ data, refresh }: DataProps) {
    const [kind, setKind] = useState<Kind>('buildings');
    const [search, setSearch] = useState('');
    const [edit, setEdit] = useState<Property | null | undefined>(undefined);
    const [remove, setRemove] = useState<Property | null>(null);
    const [bulk, setBulk] = useState(false);
    const info = propertyInfo[kind];
    const list: Property[] = data[kind];

    function selectKind(next: Kind) {
        setKind(next);
        setSearch('');
    }

    function parentLabel(property: Property) {
        switch (kind) {
            case 'floors': return data.buildings.find(item => item.id === property.building_id)?.name;
            case 'rooms': return data.floors.find(item => item.id === property.floor_id)?.name;
            case 'beds': return data.rooms.find(item => item.id === property.room_id)?.name;
            default: return null;
        }
    }

    const rows = list.filter(property => [property.name, property.address, parentLabel(property)]
        .join(' ').toLowerCase().includes(search.toLowerCase()));

    return (
        <>
            <Header eyebrow="" title="Properties" description="Buildings, floors, rooms and beds." action={<Button kind="outline" icon={BedDouble} onClick={() => setBulk(true)}>Add multiple beds</Button>}/>
            <div className="property-quick-grid">
                {(Object.keys(propertyInfo) as Kind[]).map(key => {
                    const item = propertyInfo[key];
                    const Icon = item.icon;
                    return (
                        <section key={key} className={`property-quick-card ${kind === key ? 'selected' : ''}`}>
                            <button className="property-quick-view" onClick={() => selectKind(key)} aria-pressed={kind === key}>
                                <span className="record-icon"><Icon size={22}/></span>
                                <span><small>{item.label}s</small><strong>{data[key].length}</strong></span>
                                <ChevronRight size={18}/>
                            </button>
                            <button className="property-quick-add" onClick={() => { selectKind(key); setEdit(null); }}><Plus size={17}/> Add {item.label.toLowerCase()}</button>
                        </section>
                    );
                })}
            </div>
            <Panel>
                <div className="section-heading"><div><h2>{info.label}s</h2><p>{rows.length} records</p></div><SearchBox value={search} onChange={setSearch}/></div>
                {rows.length ? <div className="record-list">
                    {rows.map(property => <div className="record" key={property.id}>
                        <span className="record-icon"><info.icon size={22}/></span>
                        <div className="record-main"><strong>{property.name}</strong><small>{kind === 'buildings' ? property.address || 'No address' : `${parentLabel(property) || '—'}${kind === 'beds' ? ` · ${money(property.monthly_rent)}` : ''}`}</small></div>
                        <button className="icon-btn" aria-label={`Edit ${property.name}`} onClick={() => setEdit(property)}><Pencil size={17}/></button>
                        <button className="icon-btn danger-text" aria-label={`Delete ${property.name}`} onClick={() => setRemove(property)}><Trash2 size={17}/></button>
                    </div>)}
                </div> : <Empty icon={info.icon} title={`No ${kind} found`} description="" action={<AddButton onClick={() => setEdit(null)}>Add {info.label.toLowerCase()}</AddButton>}/>}
            </Panel>
            {edit !== undefined && <PropertyForm kind={kind} item={edit} data={data} refresh={refresh} onClose={() => setEdit(undefined)}/>}
            {remove && <Modal title={`Delete ${remove.name}?`} description="Linked records prevent deletion." onClose={() => setRemove(null)}>
                <Form label="Delete record" onClose={() => setRemove(null)} onSave={() => save(`/properties/${kind}/${remove.id}`, 'DELETE', undefined, 'Record deleted', refresh, () => setRemove(null))}/>
            </Modal>}
            {bulk && <Modal title="Add multiple beds" description="Create beds in one room." onClose={() => setBulk(false)}>
                {!data.rooms.length ? <Empty title="Create a room first" description=""/> : <Form label="Create beds" onClose={() => setBulk(false)} onSave={async values => {
                    await save('/properties/bulk-beds', 'POST', values, 'Beds created', refresh, () => setBulk(false));
                    selectKind('beds');
                }}>
                    <LocationPicker data={data} level="room"/>
                    <div className="form-grid">
                        <Field label="Bed name prefix"><input name="prefix" defaultValue="Bed" required maxLength={60}/></Field>
                        <Field label="Start number"><input name="first_number" type="number" min={1} max={9999} defaultValue={1} required/></Field>
                        <Field label="Number of beds"><input name="count" type="number" min={1} max={50} defaultValue={4} required/></Field>
                        <Field label="Monthly rent per bed (₹)"><input name="monthly_rent" type="number" min={0} step="0.01" required defaultValue={0}/></Field>
                    </div>
                </Form>}
            </Modal>}
        </>
    );
}
function PropertyForm({ kind, item, data, refresh, onClose }: {
    kind: Kind;
    item: Property | null;
    data: Workspace;
    refresh: () => void;
    onClose: () => void;
}) { const info = propertyInfo[kind]; const parent = info.parent; const options = kind === 'floors' ? data.buildings.map(x => ({ id: x.id, label: x.name })) : kind === 'rooms' ? data.floors.map(x => ({ id: x.id, label: `${data.buildings.find(b => b.id === x.building_id)?.name} / ${x.name}` })) : kind === 'beds' ? data.rooms.map(x => { const f = data.floors.find(f => f.id === x.floor_id); return { id: x.id, label: `${data.buildings.find(b => b.id === f?.building_id)?.name} / ${f?.name} / ${x.name}` }; }) : []; return <Modal title={`${item ? 'Edit' : 'Add'} ${info.label.toLowerCase()}`} description="Select the location and enter the details." onClose={onClose}>{parent && !options.length ? <Empty title="Parent record required" description="Create the preceding level of your property first."/> : <Form onClose={onClose} onSave={d => save(`/properties/${kind}${item ? `/${item.id}` : ''}`, item ? 'PUT' : 'POST', d, 'Property saved', refresh, onClose)}><Field label={`${info.label} name`}><input name="name" defaultValue={item?.name} required maxLength={kind === 'buildings' ? 100 : 80}/></Field>{parent && <LocationPicker data={data} level={kind === 'floors' ? 'building' : kind === 'rooms' ? 'floor' : 'room'} initialId={item?.[parent]} locked={Boolean(item)}/>}{kind === 'buildings' && <Field label="Address"><textarea name="address" defaultValue={item?.address ?? ''} rows={3} maxLength={255}/></Field>}{kind === 'beds' && <Field label="Default monthly rent (₹)"><input name="monthly_rent" type="number" min={0} step="0.01" defaultValue={item?.monthly_rent ?? 0} required/></Field>}</Form>}</Modal>; }
export function Tenants({ data, user, refresh }: DataProps & {
    user: User;
}) { const [search, setSearch] = useState(''); const [admit, setAdmit] = useState(false); const [importOpen, setImportOpen] = useState(false); const [selected, setSelected] = useState<number | null>(null); const t = data.tenants.find(x => x.id === selected); const [params] = useSearchParams(); const [residentStatus, setResidentStatus] = useState(params.get('profile') === 'incomplete' && user.role === 'owner' ? 'incomplete' : 'all'); const rows = data.tenants.filter(t => (residentStatus === 'all' || (residentStatus === 'incomplete' ? t.bed_id !== null && t.profile_incomplete : residentStatus === 'current' ? t.bed_id !== null : t.bed_id === null)) && [t.name, t.phone, t.building, t.room, t.bed].join(' ').toLowerCase().includes(search.toLowerCase())); return <><Header eyebrow="RESIDENT MANAGEMENT" title="Tenants" description="Current and former residents." action={<div className="action-wrap">{user.role === 'owner' && <Button kind="outline" onClick={() => setImportOpen(true)}>Import residents</Button>}<AddButton onClick={() => setAdmit(true)}>Add tenant</AddButton></div>}/><Panel><div className="section-heading"><div><h2>All residents</h2><p>{rows.length} tenants</p></div><div className="action-wrap owner-directory-filters"><Button kind="outline" onClick={() => exportCsv('residents.csv', [['Name','Mobile','Building','Floor','Room','Bed','Monthly rent'],...rows.map(item => [item.name,item.phone,item.building,item.floor,item.room,item.bed,item.monthly_rent])])}>Export CSV</Button><SearchBox value={search} onChange={setSearch} placeholder="Name, phone or room"/><Select aria-label="Resident status" value={residentStatus} onChange={event => setResidentStatus(event.target.value)}><option value="all">All residents</option><option value="current">Current</option><option value="former">Moved out</option>{user.role === 'owner' && <option value="incomplete">Incomplete profiles</option>}</Select></div></div>{rows.length ? <><OwnerTenantCards residents={rows} open={setSelected}/><div className="table-wrap owner-tenant-table"><table><thead><tr><th>Resident</th><th>Location</th><th>Monthly rent</th><th>Check-in</th><th><span className="sr-only">Action</span></th></tr></thead><tbody>{rows.map(t => <tr key={t.id}><td><div className="person"><span className="avatar">{initials(t.name)}</span><div><b>{t.name}</b><small>{t.phone}</small>{t.profile_incomplete && t.bed_id !== null && <small className={t.profile_overdue ? 'danger-text' : 'muted'}>{t.profile_overdue ? 'Profile overdue' : 'Profile incomplete'}</small>}</div></div></td><td><b>{t.room ? `${t.room} / ${t.bed}` : 'Moved out'}</b><small>{t.building || '—'}</small></td><td>{money(t.monthly_rent)}</td><td>{t.started_on || '—'}</td><td><button className="icon-btn" aria-label={`View ${t.name}`} onClick={() => setSelected(t.id)}><ChevronRight /></button></td></tr>)}</tbody></table></div></> : <Empty icon={UsersRound} title="No matching residents" description="Add a resident or try another search."/>}</Panel>{importOpen && <BulkImport data={data} refresh={refresh} close={() => setImportOpen(false)}/>} {admit && <Admission data={data} refresh={refresh} onClose={() => setAdmit(false)}/>} {t && <TenantDetail tenant={t} data={data} refresh={refresh} onClose={() => setSelected(null)} owner={user.role === 'owner'}/>}</>; }
function TenantDetail({ tenant: t, data, refresh, onClose, owner = false }: {
    tenant: Tenant;
    data: Workspace;
    refresh: () => void;
    onClose: () => void;
    owner?: boolean;
}) { const [mode, setMode] = useState<'view' | 'edit' | 'transfer' | 'reset'>('view'); const vacant = data.beds.filter(b => b.tenant_id === null); const [rent, setRent] = useState('0'); const [financeMode, setFinanceMode] = useState<'deposit' | 'checkout'>(); const q = useQuery({ queryKey: ['history', t.id], queryFn: () => api<Tenancy[]>(`/tenants/${t.id}/history`) }); if (financeMode)
    return <ResidentFinance tenant={t} mode={financeMode} refresh={refresh} onClose={onClose}/>; return <Modal title={t.name} description="Resident profile and occupancy history" onClose={onClose}>{mode === 'edit' ? <Form onClose={() => setMode('view')} onSave={d => save(`/tenants/${t.id}`, 'PUT', d, 'Profile updated', refresh, onClose)}><Field label="Name"><input name="name" defaultValue={t.name} required maxLength={120}/></Field><Field label="Emergency phone"><input name="emergency_phone" defaultValue={t.emergency_phone ?? ''}/></Field><Field label="Address"><textarea name="address" defaultValue={t.address ?? ''}/></Field></Form> : mode === 'transfer' ? <Form label="Transfer bed" onClose={() => setMode('view')} onSave={d => save(`/tenants/${t.id}/transfer`, 'POST', d, 'Bed transferred', refresh, onClose)}><LocationPicker data={data} level="bed" vacantOnly onBedChange={selected => setRent(String(selected?.monthly_rent ?? 0))}/><Field label="New monthly agreed rent"><input name="monthly_rent" type="number" min={0} step="0.01" value={rent} onChange={e => setRent(e.target.value)} required/></Field><p className="muted small">Transfer takes effect today; current-month rent is recalculated.</p></Form> : mode === 'reset' ? <Form label="Reset PIN" onClose={() => setMode('view')} onSave={d => save(`/tenants/${t.id}/reset-pin`, 'POST', d, 'Temporary PIN set; existing sessions revoked', refresh, onClose)}><Field label="New temporary PIN" hint="Verify the tenant's identity in person before resetting."><input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required/></Field></Form> : <><div className="profile-head"><span className="avatar large">{initials(t.name)}</span><div><h3>{t.name}</h3><p>{t.phone}</p><span className="pill">{t.bed_id ? 'Current resident' : 'Moved out'}</span></div></div><div className="detail-line"><span>Property</span><b>{t.building || '—'}</b></div><div className="detail-line"><span>Room / Bed</span><b>{t.room || '—'} / {t.bed || '—'}</b></div><div className="detail-line"><span>Monthly agreed rent</span><b>{money(t.monthly_rent)}</b></div><div className="detail-line"><span>Agreed deposit</span><b>{money(t.agreed_deposit)}</b></div>{t.billing_starts_on && <div className="detail-line"><span>Billing starts</span><b>{t.billing_starts_on}</b></div>}{t.billing_due_day && <div className="detail-line"><span>Monthly due day</span><b>{t.billing_due_day}</b></div>}<div className="detail-line"><span>Emergency phone</span><b>{t.emergency_phone || '—'}</b></div><div className="detail-line"><span>Address</span><b>{t.address || '—'}</b></div><div className="action-wrap"><Button kind="outline" icon={Pencil} onClick={() => setMode('edit')}>Edit</Button><Button kind="outline" icon={ArrowRightLeft} disabled={!t.bed_id || !vacant.length} onClick={() => setMode('transfer')}>Transfer</Button>{owner && <><Button kind="outline" icon={KeyRound} onClick={() => setMode('reset')}>Reset PIN</Button><Button kind="outline" icon={Wallet} onClick={() => setFinanceMode('deposit')}>Deposit</Button><Link className="btn outline" to={`/finance?tenant=${t.id}`}>Bills</Link>{t.bed_id && <Button kind="danger" icon={DoorOpen} onClick={() => setFinanceMode('checkout')}>Move out</Button>}</>}</div>{owner && <ResidentProfile tenantId={t.id}/>}<h3 className="subheading">Occupancy history</h3>{q.isPending ? <p className="muted">Loading history…</p> : q.isError ? <ErrorState error={q.error} retry={() => void q.refetch()}/> : q.data?.map(x => <div className="history" key={x.id}><CalendarDays size={19}/><div><b>{x.building} / {x.room} / {x.bed}</b><small>{x.started_on} — {x.ended_on || 'Present'}</small></div></div>)}</>}</Modal>; }
export function Team({ data, refresh }: DataProps) { const [add, setAdd] = useState(false); const [selected, setSelected] = useState<User | null>(null); return <><Header eyebrow="ACCESS CONTROL" title="Team & access" description="Give your managers access to their assigned building." action={<AddButton onClick={() => setAdd(true)}>Add manager</AddButton>}/><Panel><div className="section-heading"><div><h2>Managers</h2><p>Building-scoped access</p></div><span className="pill"><ShieldCheck size={15}/> Restricted</span></div>{data.staff.length ? <div className="record-list">{data.staff.map(s => <div key={s.id} className="record"><span className="avatar">{initials(s.name)}</span><div className="record-main"><b>{s.name}</b><small>{s.email} · {data.buildings.find(b => b.id === s.building_id)?.name || 'Unassigned'}</small></div><span className={`pill ${s.active ? '' : 'inactive'}`}>{s.active ? 'Active' : 'Disabled'}</span><Button kind="outline" onClick={() => setSelected(s)}>{s.active ? 'Disable' : 'Enable'}</Button></div>)}</div> : <Empty icon={ShieldCheck} title="No managers yet" description="Add a warden or manager with building-level permissions."/>}</Panel><Panel><div className="section-heading"><div><h2>Recent activity</h2><p>Last 30 recorded actions</p></div><Activity size={20}/></div><div className="record-list">{data.audit.map(a => <div className="record" key={a.id}><span className="record-icon"><Activity size={17}/></span><div className="record-main"><b>{a.action.replaceAll('_', ' ')} {a.entity || ''}</b><small>{a.actor || 'System'} · {a.created_at}</small></div></div>)}</div></Panel>{add && <Modal title="Add manager" description="Set an initial password and assign one building." onClose={() => setAdd(false)}>{!data.buildings.length ? <Empty title="Create a building first" description="Every manager requires an assigned building."/> : <Form label="Create manager" onClose={() => setAdd(false)} onSave={d => save('/staff', 'POST', d, 'Manager created', refresh, () => setAdd(false))}><Field label="Name"><input name="name" required maxLength={120}/></Field><Field label="Email"><input name="email" type="email" required/></Field><Field label="Password (at least 12 characters)"><input name="password" type="password" minLength={12} maxLength={72} required/></Field><Field label="Assigned building"><Select name="building_id" required>{data.buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field></Form>}</Modal>}{selected && <Modal title={`${selected.active ? 'Disable' : 'Enable'} ${selected.name}?`} description="Existing sessions will be revoked." onClose={() => setSelected(null)}><Form label="Confirm" onClose={() => setSelected(null)} onSave={() => save(`/staff/${selected.id}`, 'PATCH', { active: !selected.active }, 'Access updated', refresh, () => setSelected(null))}/></Modal>}</>; }
export function SettingsPage({ data, refresh }: DataProps) { const s = data.settings; const [color, setColor] = useState(s.accent); return <><Header eyebrow="YOUR BRAND" title="Business settings" description="Make the workspace yours, without changing code."/><div className="settings-grid"><Panel><div className="section-heading"><div><h2><Palette size={20}/> Branding & policies</h2><p>Applied across your independent deployment</p></div></div><Form onSave={d => save('/settings', 'PUT', { ...d, food_enabled: d.food_enabled === '1' }, 'Settings saved', refresh)}><Field label="Business name"><input name="name" defaultValue={s.name} required maxLength={100}/></Field><Field label="Tagline"><input name="tagline" defaultValue={s.tagline} required maxLength={160}/></Field><Field label="Brand colour"><div className="color-row"><input type="color" name="accent" value={color} onChange={e => setColor(e.target.value)}/><span>{color}</span></div></Field><Field label="Default rent due day" hint="Applied to new monthly invoices."><input type="number" name="rent_due_day" defaultValue={s.rent_due_day} min={1} max={28} required/></Field><Field label="Default agreed deposit (₹)" hint="Set 0 if you do not require a deposit."><input name="default_deposit" type="number" min={0} step="0.01" defaultValue={s.default_deposit} required/></Field><Field label="Food service"><Select name="food_enabled" defaultValue={Number(s.food_enabled) ? '1' : '0'}><option value="1">Enabled</option><option value="0">Disabled</option></Select></Field></Form></Panel><div><Panel><div className="section-heading"><div><h2><ImagePlus size={20}/> Business logo</h2><p>PNG, JPEG or WebP · up to 2 MB</p></div></div><div className="logo-preview" style={{ borderColor: color }}>{s.logo_path ? <img alt="Current business logo" src={s.logo_path}/> : <Building2 size={52} style={{ color }}/>}</div><Form label="Upload logo" onSave={async (d) => { const f = new FormData(); f.append('logo', d.logo); await save('/settings/logo', 'POST', f, 'Logo updated', refresh); }}><Field label="Select image"><input type="file" name="logo" accept="image/png,image/jpeg,image/webp" required/></Field></Form></Panel><Panel className="settings-note"><LockKeyhole size={24}/><div><h3>Independent deployment</h3><p>This installation belongs to one business. No shared tenant database or subscription platform.</p></div></Panel></div></div></>; }
