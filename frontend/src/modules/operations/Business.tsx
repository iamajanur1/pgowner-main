import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CircleAlert, Banknote, BedDouble, Download, Globe, IndianRupee, MessageSquare, Plus, Trash2, Wallet } from 'lucide-react';
import { api } from '../../api';
import { Brand, Button, Empty, ErrorState, Field, Form, Header, Loading, Metric, Modal, Panel, Select, save } from '../../ui';
import type { Settings, Workspace } from '../../types';
import { today } from '../../utils';
import { currentMonth, rupees, kpiRupees } from '../finance/format';
import { label } from './Complaints';

export function exportCsv(filename: string, rows: (string | number | null | undefined)[][]) {
    const escape = (value: string | number | null | undefined) => {
        let text = String(value ?? '');
        if (typeof value === 'string' && /^[\s]*[=+\-@\t\r]/.test(text)) text = "'" + text;
        return '"' + text.replaceAll('"', '""') + '"';
    };
    const blob = new Blob(['\uFEFF' + rows.map(row => row.map(escape).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface Report { billed_paise: number; paid_against_bills_paise: number; received_paise: number; expenses_paise: number; surplus_paise: number; deposit_held_paise: number; total_beds: number; occupied_beds: number; pending_payments: number; expenses: { id: number; spent_on: string; category: string; description: string; building: string | null; amount_paise: number }[] }

export function Reports({ data }: { data: Workspace }) {
    const [month, setMonth] = useState(currentMonth);
    const [add, setAdd] = useState(false);
    const [requestKey, setKey] = useState(() => crypto.randomUUID());
    const query = useQuery({ queryKey: ['reports', month], queryFn: () => api<Report>(`/business/report?month=${month}`) });
    if (query.isPending) return <Loading/>;
    if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()}/>;
    const report = query.data;
    return <>
        <Header eyebrow="" title="Expenses & reports" description="Monthly cash collections, costs and current occupancy." action={<Button icon={Plus} onClick={() => { setKey(crypto.randomUUID()); setAdd(true); }}>Record expense</Button>}/>
        <Panel><div className="toolbar"><Field label="Reporting month"><input type="month" value={month} max={currentMonth()} onChange={event => { if (event.target.value) setMonth(event.target.value); }}/></Field><Button kind="outline" icon={Download} onClick={() => exportCsv(`pg-report-${month}.csv`, [['Metric','Amount (INR)'],['Billed',report.billed_paise/100],['Received during month',report.received_paise/100],['Expenses',report.expenses_paise/100],['Operating cash surplus',report.surplus_paise/100],[],['Date','Category','Description','Building','Amount'],...report.expenses.map(row => [row.spent_on,row.category,row.description,row.building,row.amount_paise/100])])}>Export CSV</Button></div></Panel>
        <div className="metrics"><Metric icon={Wallet} label="Rent billed" value={kpiRupees(report.billed_paise)} detail={`Paid against these bills: ${rupees(report.paid_against_bills_paise)}`}/><Metric icon={Banknote} label="Payments received" value={kpiRupees(report.received_paise)} detail="During selected month"/><Metric icon={IndianRupee} label="Expenses" value={kpiRupees(report.expenses_paise)} detail="Recorded operating costs"/><Metric icon={Wallet} label="Cash surplus" value={kpiRupees(report.surplus_paise)} detail="Receipts less expenses; not accrual profit"/></div>
        <div className="resident-finance-grid"><Panel><span>Deposits currently held</span><strong>{kpiRupees(report.deposit_held_paise)}</strong></Panel><Panel><span>Occupied beds today</span><strong>{report.occupied_beds}/{report.total_beds}</strong></Panel><Panel><span>Current vacant beds</span><strong>{report.total_beds - report.occupied_beds}</strong></Panel></div>
        <Panel><h2>Expense records</h2>{report.expenses.length ? <div className="table-wrap owner-card-table"><table><thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Building</th><th>Amount</th></tr></thead><tbody>{report.expenses.map(expense => <tr key={expense.id}><td data-label="Date">{expense.spent_on}</td><td data-label="Category">{expense.category}</td><td data-label="Description">{expense.description}</td><td data-label="Building">{expense.building ?? 'General'}</td><td data-label="Amount">{rupees(expense.amount_paise)}</td></tr>)}</tbody></table></div> : <Empty title="No expenses recorded" description="Record expenses to track operating costs."/>}</Panel>
        {add && <Modal title="Record expense" description="Enter an operating expense actually paid." onClose={() => setAdd(false)}><Form label="Save expense" onClose={() => setAdd(false)} onSave={values => save('/business/expenses','POST',{...values, request_key: requestKey},'Expense recorded',() => void query.refetch(),() => setAdd(false))}><Field label="Date"><input type="date" name="spent_on" defaultValue={today()} max={today()} required/></Field><Field label="Building"><Select name="building_id"><option value="">General expense</option>{data.buildings.map(building => <option key={building.id} value={building.id}>{building.name}</option>)}</Select></Field><Field label="Category"><Select name="category">{['Electricity','Water','Food','Staff','Maintenance','Rent','Other'].map(value => <option key={value}>{value}</option>)}</Select></Field><Field label="Description"><input name="description" maxLength={200} required/></Field><Field label="Amount (₹)"><input type="number" name="amount" min="0.01" step="0.01" required/></Field></Form></Modal>}
    </>;
}

interface Listing { published: boolean | number; headline: string; description: string | null; contact: string | null }
interface Enquiry { id: number; name: string; phone: string; message: string | null; status: string }
export function ListingManager() {
    const listing = useQuery({ queryKey: ['listing-admin'], queryFn: () => api<{ listing: Listing; photos: { id: number }[] }>('/business/listing') });
    const enquiries = useQuery({ queryKey: ['enquiries'], queryFn: () => api<{ enquiries: Enquiry[] }>('/business/enquiries') });
    const [remove, setRemove] = useState<number>();
    if (listing.isPending || enquiries.isPending) return <Loading/>;
    if (listing.isError) return <ErrorState error={listing.error} retry={() => void listing.refetch()}/>;
    if (enquiries.isError) return <ErrorState error={enquiries.error} retry={() => void enquiries.refetch()}/>;
    const config = listing.data.listing;
    return <>
        <Header eyebrow="" title="Public listing & enquiries" description="Publish your own PG listing and track prospective residents." action={<a className="btn outline" href="/listing" target="_blank" rel="noreferrer"><Globe size={17}/> View listing</a>}/>
        <Panel><h2>Website settings</h2><Form label="Save listing" onSave={values => save('/business/listing','PUT',{...values,published:values.published==='1'},'Listing saved',() => void listing.refetch())}><Field label="Visibility"><Select name="published" defaultValue={Number(config.published) ? '1' : '0'}><option value="0">Private</option><option value="1">Published</option></Select></Field><Field label="Headline"><input name="headline" defaultValue={config.headline} required maxLength={140}/></Field><Field label="Property description and amenities"><textarea name="description" rows={5} defaultValue={config.description ?? ''} maxLength={5000}/></Field><Field label="Public contact"><input name="contact" defaultValue={config.contact ?? ''} maxLength={100}/></Field></Form></Panel>
        <Panel><h2>Gallery</h2><div className="listing-gallery">{listing.data.photos.map(photo => <div key={photo.id}><img loading="lazy" src={`/api/listing/photo/${photo.id}`} alt="Property"/><Button kind="outline" icon={Trash2} onClick={() => setRemove(photo.id)}>Remove</Button></div>)}</div><Form label="Upload photo" onSave={async values => { const body = new FormData(); body.append('photo',values.photo); await save('/business/listing/photos','POST',body,'Photo added',() => void listing.refetch()); }}><Field label="Public photo (no resident IDs or private information)"><input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required/></Field></Form></Panel>
        <Panel><div className="section-heading"><h2>Enquiries</h2><Button kind="outline" icon={Download} onClick={() => exportCsv('enquiries.csv',[['Name','Phone','Message','Status'],...enquiries.data.enquiries.map(row=>[row.name,row.phone,row.message,row.status])])}>Export CSV</Button></div>{enquiries.data.enquiries.length ? enquiries.data.enquiries.map(row => <article className="notice-item" key={row.id}><h3>{row.name}</h3><p>{row.phone} · {row.message}</p><span className="pill">{label(row.status)}</span><Form label="Update stage" onSave={values => save(`/business/enquiries/${row.id}`,'PATCH',values,'Enquiry updated',() => void enquiries.refetch())}><Field label="Stage"><Select name="status" defaultValue={row.status}>{['new','contacted','visit_scheduled','joined','closed'].map(value => <option value={value} key={value}>{label(value)}</option>)}</Select></Field></Form></article>) : <Empty title="No enquiries yet" description="Enquiries submitted from the public listing appear here."/>}</Panel>
        {remove && <Modal title="Remove public photo?" description="This removes the image from your gallery." onClose={() => setRemove(undefined)}><Form label="Remove" onClose={() => setRemove(undefined)} onSave={() => save(`/business/listing/photos/${remove}`,'DELETE',undefined,'Photo removed',() => void listing.refetch(),() => setRemove(undefined))}/></Modal>}
    </>;
}

export function PublicListing() {
    const query = useQuery({ queryKey: ['public-listing'], queryFn: () => api<{ listing: Listing; photos: number[]; buildings: { name: string; address: string | null; available: number }[]; branding: Partial<Settings> }>('/listing') });
    const [sent, setSent] = useState(false);
    if (query.isPending) return <Loading/>;
    if (query.isError) return <div className="public-listing"><ErrorState error={query.error} retry={() => void query.refetch()}/><Link to="/">Sign in</Link></div>;
    const { listing, photos, buildings, branding } = query.data;
    return <div className="public-listing"><header className="public-header"><Brand settings={branding}/><Link className="btn outline" to="/">Resident sign in</Link></header><main><div className="public-intro"><div><h1>{listing.headline}</h1><p>{listing.description}</p><a className="btn primary" href="#enquire">Enquire about a bed</a></div>{photos.length > 0 && <img src={`/api/listing/photo/${photos[0]}`} alt="Property accommodation"/>}</div><h2>Availability</h2><div className="ops-grid">{buildings.map((building,index) => <Panel key={index}><BedDouble size={23}/><h3>{building.name}</h3><p>{building.address}</p><b>{building.available} available beds</b></Panel>)}</div><h2>Gallery</h2><div className="listing-gallery">{photos.map(id => <img loading="lazy" key={id} src={`/api/listing/photo/${id}`} alt="PG accommodation"/>)}</div><section id="enquire"><Panel><h2>Get in touch</h2><p>{listing.contact}</p>{sent ? <p role="status">Enquiry received. The property team will review it.</p> : <Form label="Send enquiry" onSave={async values => { await api('/listing/enquiry','POST',values);setSent(true); }}><Field label="Name"><input name="name" required maxLength={120}/></Field><Field label="Mobile number"><input name="phone" inputMode="numeric" pattern="[6-9][0-9]{9}" required maxLength={10}/></Field><Field label="Message"><textarea name="message" rows={3} maxLength={1000}/></Field></Form>}</Panel></section></main></div>;
}

export function PaymentBell() {
    const query = useQuery({ queryKey: ['business-attention'], queryFn: () => api<{ overdue: number; enquiries: number; payments: number; moveout: number }>('/business/attention') });
    const count = query.data?.payments ?? 0;
    return <Link to="/finance?verify=1" className="icon-btn complaint-bell" aria-label={`${count} payments awaiting verification`} title="Verify payments"><CircleAlert size={20}/>{count > 0 && <span>{Math.min(count, 99)}</span>}</Link>;
}

export function BusinessAttention() {
    const query = useQuery({ queryKey: ['business-attention'], queryFn: () => api<{ overdue: number; enquiries: number; payments: number; moveout: number }>('/business/attention'), refetchInterval: 30000 });
    if (!query.data) return null;
    const { overdue, enquiries, payments, moveout } = query.data;
    return <div className="attention-links">{[{name:'Overdue invoices',count:overdue,to:'/finance'},{name:'New enquiries',count:enquiries,to:'/website'},{name:'Payment verification',count:payments,to:'/finance?verify=1'},{name:'Move-out notices',count:moveout,to:'/moveout'}].map(item => <Link key={item.name} to={item.to}><b>{item.count}</b><span>{item.name}</span></Link>)}</div>;
}
