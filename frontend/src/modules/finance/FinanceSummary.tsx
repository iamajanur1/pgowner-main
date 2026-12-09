import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Banknote, ChevronRight, Wallet } from 'lucide-react';
import { api } from '../../api';
import { Panel } from '../../ui';
import { currentMonth, rupees } from './format';
import type { FinanceData } from './types';

export function FinanceSummary() {
    const month = currentMonth();
    const query = useQuery({ queryKey: ['finance', month], queryFn: () => api<FinanceData>(`/finance/invoices?month=${month}`) });
    const bills = query.data?.invoices ?? [];
    const received = bills.reduce((sum, bill) => sum + bill.paid_paise, 0);
    const outstanding = bills.reduce((sum, bill) => sum + bill.balance_paise, 0);
    return (
        <Panel className="finance-summary">
            <div className="section-heading"><div><h2>Current-month invoices</h2><p>{month}</p></div><Link className="text-link" to="/finance">View bills <ChevronRight size={16}/></Link></div>
            {query.isPending ? <div className="skeleton sk-card"/> : query.isError ? <p className="muted">Unable to load rent totals. <button className="btn outline" onClick={() => void query.refetch()}>Retry</button></p> : <div className="finance-summary-grid">
                <div><span className="record-icon"><Banknote size={22}/></span><section><small>Collected</small><strong>{rupees(received)}</strong></section></div>
                <div><span className="record-icon"><Wallet size={22}/></span><section><small>Outstanding</small><strong>{rupees(outstanding)}</strong></section></div>
            </div>}
        </Panel>
    );
}
