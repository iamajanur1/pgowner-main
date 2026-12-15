import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DoorOpen } from 'lucide-react';
import { api } from '../../api';
import type { Tenant } from '../../types';
import { Button, ErrorState, Field, Form, Loading, Modal, Select, save } from '../../ui';
import { today } from '../../utils';
import type { DepositData } from './types';
import { DepositReview } from './DepositPayments';
import { DepositStatement } from './DepositStatement';

export function ResidentFinance({ tenant, onClose, refresh, mode }: { tenant: Tenant; onClose: () => void; refresh: () => void; mode: 'deposit' | 'checkout' }) {
    const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
    const [kind, setKind] = useState('');
    const [method, setMethod] = useState('cash');
    const query = useQuery({ queryKey: ['deposits', tenant.id], queryFn: () => api<DepositData>(`/finance/tenants/${tenant.id}/deposits`) });
    const path = `/finance/tenants/${tenant.id}`;
    const change = (next: string) => { setKind(next); setRequestKey(crypto.randomUUID()); };
    return <Modal title={mode === 'checkout' ? 'Move out resident' : 'Security deposit'} description={tenant.name} onClose={onClose}>
        {query.isPending ? <Loading/> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()}/> : <>
            <DepositStatement data={query.data} resident={tenant.name} business={query.data.business_name} demo={query.data.payment_demo}/>
            <>{query.data.claims.filter(c => c.status === "pending").map(c => <DepositReview claim={c} key={c.id} refresh={() => { refresh(); void query.refetch(); }}/>)}</><div className="action-wrap">{query.data.pending_paise > 0 && !query.data.claims.some(c => c.status === "pending") && <Button onClick={() => change('received')}>Collect deposit</Button>}{query.data.balance_paise > 0 && <Button kind="outline" onClick={() => change('refunded')}>Refund / deduction</Button>}{query.data.active && !query.data.claims.some(c => c.status === "pending") && <Button kind="ghost" onClick={() => change('revise')}>Revise agreement</Button>}</div>
            {kind && <Form key={kind} label={kind === 'revise' ? 'Save agreed amount' : 'Record transaction'} onClose={() => change('')} onSave={values => save(`${path}/deposits`, 'POST', { ...values, kind, method: kind === "received" ? method : undefined, request_key: requestKey }, 'Deposit updated', () => { refresh(); void query.refetch(); change(''); })}>
                {['refunded','deduction'].includes(kind) && <Field label="Settlement action"><Select value={kind} onChange={event => change(event.target.value)}><option value="refunded">Refund actually paid</option><option value="deduction">Agreed deduction retained</option></Select></Field>}
                <Field label={kind === 'revise' ? 'New agreed deposit (₹)' : 'Amount (₹)'}><input name="amount" type="number" inputMode="decimal" min={kind === 'revise' ? 0 : 0.01} max={kind === 'received' ? query.data.pending_paise / 100 : kind === 'revise' ? 10000000 : query.data.balance_paise / 100} defaultValue={kind === 'received' ? query.data.pending_paise / 100 : kind === 'revise' ? query.data.agreed_paise / 100 : undefined} step="0.01" required/></Field>
                {kind === 'received' && <><Field label="Payment method"><Select value={method} onChange={event => setMethod(event.target.value)}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank transfer</option></Select></Field>{method !== 'cash' && <Field label="Transaction reference (UTR)"><input name="utr" minLength={6} maxLength={80} required/></Field>}</>}
                <Field label="Reason / method / reference" hint="Visible to the resident. Do not include private bank details."><textarea name="note" rows={2} maxLength={180} required placeholder={kind === 'received' ? 'Cash or verified UPI reference' : 'Explain this adjustment'}/></Field>
                <p className="muted small">{kind === 'revise' ? 'Changes the agreement only, not money held. Set zero for no deposit.' : kind === 'deduction' ? 'Record only an agreed deduction. This does not automatically settle any rent invoice.' : 'Record only money actually transferred or received.'}</p>
            </Form>}
            {mode === 'checkout' && !kind && <Form label="Confirm move-out" onClose={onClose} onSave={values => save(`${path}/checkout`, 'POST', values, 'Resident moved out; bed is available', refresh, onClose)}>
                <Field label="Vacant from" hint="First day the resident is no longer staying."><input type="date" name="vacant_from" defaultValue={today()} max={today()} required/></Field><p className="finance-notice"><DoorOpen size={18}/> Rent is recalculated. Any remaining deposit stays accessible for settlement; no money is automatically refunded.</p>
            </Form>}
        </>}
    </Modal>;
}
