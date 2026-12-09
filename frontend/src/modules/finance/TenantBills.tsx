import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Receipt, Wallet } from 'lucide-react';
import { api } from '../../api';
import { Button, Empty, ErrorState, Header, Loading, Panel } from '../../ui';
import { rupees } from './format';
import { InvoiceDetail } from './InvoiceDetail';
import type { FinanceData } from './types';

export function TenantBills({ userId }: { userId: number }) {
    const [selected, setSelected] = useState<number>();
    const query = useQuery({ queryKey: ['my-invoices', userId], queryFn: () => api<FinanceData>('/finance/my-invoices') });
    if (query.isPending) return <Loading/>;
    if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()}/>;
    const data = query.data;
    const active = data.invoices.find(invoice => invoice.id === selected);
    const balance = data.invoices.reduce((sum, invoice) => sum + invoice.balance_paise, 0);
    return <>
        <Header eyebrow="MY ACCOUNT" title="Rent & receipts" description="View your bills and confirmed payments."/>
        <div className="resident-finance-grid"><Panel><Wallet size={22}/><span>Total billed</span><strong>{rupees(data.invoices.reduce((sum, invoice) => sum + invoice.total_paise, 0))}</strong></Panel><Panel><span>Confirmed payments</span><strong>{rupees(data.invoices.reduce((sum, invoice) => sum + invoice.paid_paise, 0))}</strong></Panel><Panel><span>Outstanding</span><strong>{rupees(balance)}</strong></Panel></div>
        <Panel>{data.invoices.length ? data.invoices.map(invoice => <div className="finance-payment" key={invoice.id}><span className="record-icon"><Receipt size={20}/></span><div><b>{invoice.month.slice(0, 7)}</b><small>{rupees(invoice.total_paise)} billed · {rupees(invoice.paid_paise)} paid · {rupees(invoice.balance_paise)} remaining</small></div><Button kind="outline" onClick={() => setSelected(invoice.id)}>View</Button></div>) : <Empty icon={Receipt} title="No bills yet" description="Your monthly rent bills will appear here."/>}</Panel>
        {active && <InvoiceDetail key={active.id} invoice={active} data={data} owner={false} refresh={() => void query.refetch()} onClose={() => setSelected(undefined)}/>}
    </>;
}
