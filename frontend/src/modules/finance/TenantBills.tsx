import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronRight, Receipt, ShieldCheck, Wallet } from 'lucide-react';
import { api } from '../../api';
import { Button, Empty, ErrorState, Header, Loading, Panel } from '../../ui';
import { rupees } from './format';
import { InvoiceDetail } from './InvoiceDetail';
import { invoiceBalance } from './invoiceBalance';
import type { FinanceData } from './types';
import { DepositPayment } from './DepositPayments';
import { DepositStatement } from './DepositStatement';

export function TenantBills({ userId }: { userId: number }) {
    const [selected, setSelected] = useState<number>();
    const [history, setHistory] = useState(false);
    const query = useQuery({ queryKey: ['my-invoices', userId], queryFn: () => api<FinanceData>('/finance/my-invoices') });
    if (query.isPending) return <Loading/>;
    if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()}/>;
    const data = query.data;
    const active = data.invoices.find(invoice => invoice.id === selected);
    const balance = data.invoices.reduce((sum, invoice) => sum + invoice.balance_paise, 0);
    const rows = history ? data.invoices : data.invoices.filter(invoice => invoice.balance_paise > 0 || invoice.payments.some(payment => payment.status === 'pending'));
    return <>
        <Header eyebrow="" title="Rent & receipts" description="Pay rent and track confirmed payments."/>
        <section className="resident-rent-hero"><div className="rent-hero-label"><Wallet size={20}/> Total outstanding</div><strong>{rupees(balance)}</strong><p>{data.pending_count ? `${data.pending_count} payment awaiting verification` : balance ? 'Review your open bills below.' : 'You are up to date.'}</p></section>
        <div className="resident-filter" role="group" aria-label="Invoice filter"><Button kind={!history ? 'primary' : 'outline'} onClick={() => setHistory(false)}>Open bills</Button><Button kind={history ? 'primary' : 'outline'} onClick={() => setHistory(true)}>All bills & receipts</Button></div>
        <div className="resident-bills-list">{rows.length ? rows.map(invoice => {
            const balanceState = invoiceBalance(invoice);
            const pending = balanceState.pending;
            return <Panel key={invoice.id} className="resident-invoice-card"><div className="mobile-invoice-head"><span className="record-icon"><Receipt size={21}/></span><div><b>{new Date(`${invoice.month.slice(0,7)}-01T12:00:00`).toLocaleDateString('en-IN', {month:'long',year:'numeric'})}</b><small>Invoice #{invoice.id}</small></div><span className={`finance-status ${pending ? 'due' : invoice.status}`}>{balanceState.status}</span></div>{balanceState.rentPaid && invoice.balance_paise > 0 && <small className="muted">Rent paid · {balanceState.otherLabel} remaining</small>}<div className="mobile-amounts"><div><small>Billed</small><b>{rupees(invoice.total_paise)}</b></div><div><small>Paid</small><b>{rupees(invoice.paid_paise)}</b></div><div><small>Due</small><b>{rupees(invoice.balance_paise)}</b></div></div><p className="bill-due"><CalendarDays size={15}/> Due {invoice.due_on}</p><Button kind={invoice.balance_paise && !pending ? 'primary' : 'outline'} onClick={() => setSelected(invoice.id)}>{balanceState.tenantAction}<ChevronRight size={16}/></Button></Panel>;
        }) : <Panel><Empty icon={Receipt} title={history ? 'No bills yet' : 'No open bills'} description={history ? 'Your monthly rent bills will appear here.' : 'See all bills for your payment history.'}/></Panel>}</div>
        {data.deposit && (data.deposit.agreed_paise > 0 || data.deposit.transactions.length > 0 || data.deposit.claims.length > 0) && <Panel><h2 className="deposit-heading"><ShieldCheck size={20}/> Security deposit</h2><DepositStatement data={data.deposit} resident={data.deposit.resident_name} business={data.business_name} demo={data.payment_demo}/><DepositPayment data={data.deposit} refresh={() => void query.refetch()}/><p className="muted small">Deposit is separate from rent. Your owner verifies receipt and handles refunds.</p></Panel>}
        {active && <InvoiceDetail key={active.id} invoice={active} data={data} owner={false} refresh={() => void query.refetch()} onClose={() => setSelected(undefined)}/>}
    </>;
}
