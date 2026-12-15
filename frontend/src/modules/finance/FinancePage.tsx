import { exportCsv } from '../operations/Business';
import { ScheduledCharges } from '../operations/Charges';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Banknote, CalendarDays, CircleAlert, IndianRupee, Settings2, Wallet, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../api';
import type { Workspace } from '../../types';
import { Button, Empty, ErrorState, Field, Form, Header, Loading, Metric, Modal, Panel, SearchBox, Select, save } from '../../ui';
import { currentMonth, rupees, kpiRupees } from './format';
import type { FinanceData } from './types';
import { RentClaimReview } from './RentClaimReview';
import { DepositReview } from './DepositPayments';
import { InvoiceDetail } from './InvoiceDetail';
import { invoiceBalance } from './invoiceBalance';

export function FinancePage({ data, refresh: refreshWorkspace }: { data: Workspace; refresh: () => void }) {
    const [params, setParams] = useSearchParams();
    const [month, setMonth] = useState(currentMonth);
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('all');
    const [selected, setSelected] = useState<number>();
    const [verifying, setVerifying] = useState(params.get('verify') === '1');
    const [modal, setModal] = useState<'settings' | 'electricity'>();
    const [busy, setBusy] = useState(false);
    const client = useQueryClient();
    const query = useQuery({ queryKey: ['finance', month], queryFn: () => api<FinanceData>(`/finance/invoices?month=${month}`) });
    useEffect(() => { if (params.get('verify') === '1') setVerifying(true); }, [params]);
    const closeQueue = () => { setVerifying(false); if (params.has('verify')) { const next = new URLSearchParams(params); next.delete('verify'); setParams(next, { replace:true }); } };
    const queue = useQuery({ queryKey: ['finance', 'verification'], queryFn: () => api<FinanceData>('/finance/invoices?pending=1'), enabled: verifying });
    const refresh = () => {
        void client.invalidateQueries({ queryKey: ['business-attention'] });
        void client.invalidateQueries({ queryKey: ['scheduled-charges'] });
        void client.invalidateQueries({ queryKey: ['finance'] });
        refreshWorkspace();
    };
    const generate = async () => {
        setBusy(true);
        try {
            const result = await api<{ count: number }>('/finance/generate', 'POST', { month });
            toast.success(`${result.count} bills updated`);
            refresh();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Unable to generate bills');
        } finally { setBusy(false); }
    };
    if (query.isPending) return <Loading/>;
    if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()}/>;
    const finance = query.data;
    const demo = finance.payment_demo;
    const bills = finance.invoices;
    const tenantId = Number(params.get('tenant'));
    const active = bills.find(bill => bill.id === selected);
    const rows = bills.filter(bill => (!tenantId || bill.tenant_id === tenantId) && bill.tenant_name.toLowerCase().includes(search.toLowerCase()) && (status === 'all' || (status === 'pending' ? bill.payments.some(payment => payment.status === 'pending') : bill.status === status)));
    const billed = bills.reduce((sum, bill) => sum + bill.total_paise, 0);
    const collected = bills.reduce((sum, bill) => sum + bill.paid_paise, 0);
    const due = bills.reduce((sum, bill) => sum + bill.balance_paise, 0);
    const pending = finance.pending_count;
    return <>
        <Header eyebrow="FINANCE" title="Rent & payments" description="Invoices, collections and payment verification." action={<div className="action-wrap"><Button kind="outline" icon={Settings2} onClick={() => setModal('settings')}>Settings</Button><Button icon={CalendarDays} onClick={generate} disabled={busy}>{busy ? 'Updating…' : 'Generate bills'}</Button></div>}/>
        <div className="metrics"><Metric icon={IndianRupee} label="Billed" value={kpiRupees(billed)} detail={month}/><Metric icon={Banknote} label="Collected" value={kpiRupees(collected)} detail="Against selected month bills"/><Metric icon={Wallet} label="Outstanding" value={kpiRupees(due)} detail="Unpaid balances" tone="amber"/><button type="button" className="verify-metric panel metric" onClick={() => setVerifying(true)}><span className="metric-top"><span className="metric-icon blue"><CircleAlert size={21}/></span></span><span className="verify-label">To verify</span><strong>{pending}</strong><small>All months · Tap to review</small></button></div>
        <Panel>
            <div className="finance-toolbar owner-filter-bar"><Field label="Billing month"><input type="month" value={month} max={currentMonth()} onChange={event => { if (event.target.value) setMonth(event.target.value); }}/></Field><SearchBox value={search} onChange={setSearch} placeholder="Find resident"/><Select aria-label="Invoice status" value={status} onChange={event => setStatus(event.target.value)}><option value="all">All statuses</option><option value="pending">To verify</option><option value="due">Due</option><option value="late">Late</option><option value="paid">Paid</option></Select><Button kind="outline" icon={Zap} onClick={() => setModal('electricity')}>Electricity</Button><Button kind="outline" onClick={() => exportCsv(`bills-${month}.csv`,[['Resident','Due date','Billed','Paid','Outstanding'],...rows.map(bill => [bill.tenant_name,bill.due_on,bill.total_paise/100,bill.paid_paise/100,bill.balance_paise/100])])}>Export CSV</Button></div>
            {tenantId > 0 && <p className="muted small">Showing selected resident. <a href="/finance">Show all</a></p>}
            {rows.length ? <><div className="finance-mobile-list">{rows.map(bill => <article className="mobile-invoice" key={bill.id}><div className="mobile-invoice-head"><div><b>{bill.tenant_name}</b><small>Invoice #{bill.id} · {bill.due_on}</small></div><span className={`finance-status ${invoiceBalance(bill).pending ? "due" : bill.status}`}>{invoiceBalance(bill).status}</span></div>{invoiceBalance(bill).rentPaid && bill.balance_paise > 0 && <small className="muted">Rent paid · {invoiceBalance(bill).otherLabel} {bill.status === "late" ? "overdue" : "remaining"}</small>}<div className="mobile-amounts"><div><small>Bill</small><b>{rupees(bill.total_paise)}</b></div><div><small>Received</small><b>{rupees(bill.paid_paise)}</b></div><div><small>Due</small><b>{rupees(bill.balance_paise)}</b></div></div><Button kind={bill.balance_paise ? "primary" : "outline"} onClick={() => setSelected(bill.id)}>{invoiceBalance(bill).ownerAction}</Button>{!demo && bill.balance_paise > 0 && data.tenants.find(tenant => tenant.id === bill.tenant_id)?.phone && <a className="btn outline" target="_blank" rel="noreferrer" href={`https://wa.me/91${data.tenants.find(tenant => tenant.id === bill.tenant_id)?.phone}?text=${encodeURIComponent(`Hello ${bill.tenant_name}, your ${bill.month.slice(0,7)} invoice balance is ${rupees(bill.balance_paise)}, due ${bill.due_on}. Please contact ${finance.business_name} if already paid.`)}`}>Send reminder</a>}</article>)}</div><div className="table-wrap finance-desktop-list"><table><thead><tr><th>Resident</th><th>Bill</th><th>Paid</th><th>Due</th><th>Status</th><th>Action</th></tr></thead><tbody>{rows.map(bill => <tr key={bill.id}><td><b>{bill.tenant_name}</b><small>#{bill.id} · {bill.due_on}</small></td><td>{rupees(bill.total_paise)}</td><td>{rupees(bill.paid_paise)}</td><td><b>{rupees(bill.balance_paise)}</b></td><td><span className={`finance-status ${invoiceBalance(bill).pending ? "due" : bill.status}`}>{invoiceBalance(bill).status}</span>{invoiceBalance(bill).rentPaid && bill.balance_paise > 0 && <small>Rent paid · {bill.status === 'late' ? 'Overdue' : 'Outstanding'}</small>}</td><td><div className="action-wrap"><Button kind="outline" onClick={() => setSelected(bill.id)}>{invoiceBalance(bill).ownerAction}</Button>{!demo && bill.balance_paise > 0 && data.tenants.find(tenant => tenant.id === bill.tenant_id)?.phone && <a className="btn outline" target="_blank" rel="noreferrer" href={`https://wa.me/91${data.tenants.find(tenant => tenant.id === bill.tenant_id)?.phone}?text=${encodeURIComponent(`Hello ${bill.tenant_name}, your ${bill.month.slice(0,7)} invoice balance is ${rupees(bill.balance_paise)}, due ${bill.due_on}. Please contact ${finance.business_name} if already paid.`)}`}>WhatsApp</a>}</div></td></tr>)}</tbody></table></div></> : <Empty icon={Wallet} title="No matching bills" description="Generate bills for this month or adjust the filters."/>}
        </Panel>
        <ScheduledCharges data={data}/>
        {verifying && <Modal title="Verify payments" description="All billing months. Confirm only money actually received." onClose={closeQueue}>
            {queue.isPending ? <Loading/> : queue.isError ? <ErrorState error={queue.error} retry={() => void queue.refetch()}/> : (queue.data.invoices.length || queue.data.deposit_claims.length) ? <>{queue.data.deposit_claims.map(claim => <DepositReview key={claim.id} claim={claim} refresh={refresh}/>)}{queue.data.invoices.flatMap(bill => bill.payments.filter(payment => payment.status === 'pending').map(payment => <RentClaimReview key={payment.id} invoice={bill} payment={payment} refresh={refresh}/>))}</> : <Empty icon={CircleAlert} title="All caught up" description="No payments awaiting verification."/>}
        </Modal>}
        {active && <InvoiceDetail key={active.id} invoice={active} data={finance} owner initialMode={active.payments.some(p => p.status === "pending") ? "payment" : "view"} refresh={refresh} onClose={() => setSelected(undefined)}/>}
        {modal === 'settings' && <Modal title="Billing settings" description="Set the business UPI ID for direct payments. New invoices use these late-fee rules." onClose={() => setModal(undefined)}><Form onClose={() => setModal(undefined)} onSave={values => save('/finance/settings', 'PUT', values, 'Billing settings saved', refresh, () => setModal(undefined))}><Field label="Business UPI ID"><input name="upi_id" defaultValue={finance.upi_id ?? ''} placeholder="business@bank" maxLength={120}/></Field><div className="form-grid"><Field label="Late fee per day (₹)"><input name="late_daily" type="number" min="0" step="0.01" defaultValue={finance.late_daily_paise / 100} required/></Field><Field label="Maximum late fee (₹)" hint="0 disables late fees."><input name="late_cap" type="number" min="0" step="0.01" defaultValue={finance.late_cap_paise / 100} required/></Field><Field label="Grace days"><input name="late_grace_days" type="number" min="0" max="60" defaultValue={finance.late_grace_days} required/></Field></div></Form></Modal>}
        {modal === 'electricity' && <Modal title="Finalize electricity" description="Split a completed month's meter charges by occupied days." onClose={() => setModal(undefined)}><Form label="Finalize charges" onClose={() => setModal(undefined)} onSave={values => save('/finance/electricity', 'POST', values, 'Electricity allocated', refresh, () => setModal(undefined))}><Field label="Building"><Select name="building_id" required><option value="">Select building</option>{data.buildings.map(building => <option key={building.id} value={building.id}>{building.name}</option>)}</Select></Field><Field label="Completed month"><input name="month" type="month" required/></Field><div className="form-grid"><Field label="Previous reading (kWh)"><input name="previous_reading" type="number" min="0" step="0.001" required/></Field><Field label="Current reading (kWh)"><input name="current_reading" type="number" min="0" step="0.001" required/></Field><Field label="Rate per unit (₹)"><input name="rate" type="number" min="0.01" step="0.01" required/></Field></div><p className="finance-notice">Check readings before finalizing. This operation cannot be repeated for the same building and month.</p></Form></Modal>}
    </>;
}
