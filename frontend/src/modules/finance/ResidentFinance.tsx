import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DoorOpen, Wallet } from 'lucide-react';
import { api } from '../../api';
import type { Tenant } from '../../types';
import { Button, ErrorState, Field, Form, Loading, Modal, Select, save } from '../../ui';
import { today } from '../../utils';
import { rupees } from './format';
import type { DepositData } from './types';

export function ResidentFinance({ tenant, onClose, refresh, mode }: { tenant: Tenant; onClose: () => void; refresh: () => void; mode: 'deposit' | 'checkout' }) {
    const [requestKey] = useState(() => crypto.randomUUID());
    const [kind, setKind] = useState('received');
    const query = useQuery({ queryKey: ['deposits', tenant.id], queryFn: () => api<DepositData>(`/finance/tenants/${tenant.id}/deposits`) });
    const path = `/finance/tenants/${tenant.id}`;
    return <Modal title={mode === 'checkout' ? 'Move out resident' : 'Security deposit'} description={tenant.name} onClose={onClose}>
        {query.isPending ? <Loading/> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()}/> : <>
            <div className="finance-balance"><Wallet size={20}/><span>Deposit actually held</span><strong>{rupees(query.data.balance_paise)}</strong></div>
            {mode === 'checkout' ? <Form label="Confirm move-out" onClose={onClose} onSave={values => save(`${path}/checkout`, 'POST', values, 'Resident moved out; bed is available', refresh, onClose)}>
                <Field label="Vacant from" hint="First day the resident is no longer staying. The last occupied day is the day before."><input type="date" name="vacant_from" defaultValue={today()} max={today()} required/></Field>
                <p className="finance-notice"><DoorOpen size={18}/> The bed becomes available immediately. Rent is recalculated; outstanding dues and deposit remain accessible. No money is automatically refunded.</p>
            </Form> : <>
                <Form label="Record deposit transaction" onClose={onClose} onSave={values => save(`${path}/deposits`, 'POST', { ...values, kind, request_key: requestKey }, 'Deposit transaction recorded', refresh, onClose)}>
                    <Field label="Transaction"><Select value={kind} onChange={event => setKind(event.target.value)}><option value="received">Deposit received</option><option value="refunded">Refund paid</option><option value="deduction">Deduction retained</option></Select></Field>
                    <Field label="Amount (₹)"><input name="amount" type="number" min="0.01" max={kind === 'received' ? undefined : query.data.balance_paise / 100} step="0.01" required/></Field>
                    <Field label="Note / reference"><textarea name="note" rows={2} maxLength={250} required/></Field>
                </Form>
                <h3 className="subheading">Deposit history</h3>
                {query.data.transactions.map(item => <div className="detail-line" key={item.id}><span>{item.kind}<small className="muted"> · {item.note}</small></span><b>{rupees(item.amount_paise)}</b></div>)}
            </>}
        </>}
    </Modal>;
}
