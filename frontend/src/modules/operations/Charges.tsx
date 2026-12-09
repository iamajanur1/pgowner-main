import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../api';
import { Button, Empty, ErrorState, Field, Form, Modal, Panel, Select, save } from '../../ui';
import type { Workspace } from '../../types';
import { rupees, currentMonth } from '../finance/format';

interface Charge {
    id: number;
    tenant_id: number;
    tenant_name: string;
    month: string;
    description: string;
    amount_paise: number;
}

function nextMonth() {
    const [year, month] = currentMonth().split('-').map(Number);
    return `${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, '0')}`;
}

export function ScheduleChargeForm({ tenantId, complaintId, data, onComplete }: { tenantId?: number; complaintId?: number; data?: Workspace; onComplete: () => void }) {
    const client = useQueryClient();
    const [key] = useState(() => crypto.randomUUID());
    return (
        <Form label="Schedule charge" onSave={values => save('/operations/charges', 'POST', { ...values, tenant_id: tenantId ?? values.tenant_id, complaint_id: complaintId, request_key: key }, 'Charge scheduled', () => { void client.invalidateQueries({ queryKey: ['scheduled-charges'] }); }, onComplete)}>
            {!tenantId && <Field label="Resident"><Select name="tenant_id" required><option value="">Select resident</option>{data?.tenants.filter(tenant => tenant.bed_id).map(tenant => <option key={tenant.id} value={tenant.id}>{tenant.name} · {tenant.room}/{tenant.bed}</option>)}</Select></Field>}
            <Field label="Billing month"><input type="month" name="month" min={nextMonth()} defaultValue={nextMonth()} required/></Field>
            <Field label="Charge description"><input name="description" required maxLength={160} placeholder="e.g. Additional meal charges"/></Field>
            <Field label="Amount (₹)"><input type="number" name="amount" min="0.01" max="1000000" step="0.01" required/></Field>
            <p className="muted small">Only charge legitimate, agreed expenses. The amount appears as a separate invoice line in the selected month.</p>
        </Form>
    );
}

export function ScheduledCharges({ data, tenant = false }: { data?: Workspace; tenant?: boolean }) {
    const [open, setOpen] = useState(false);
    const [cancel, setCancel] = useState<Charge>();
    const query = useQuery({ queryKey: ['scheduled-charges'], queryFn: () => api<{ charges: Charge[] }>('/operations/charges') });
    return (
        <Panel>
            <div className="section-heading"><div><h2>Upcoming additional charges</h2><p>Not included in current outstanding dues</p></div>{!tenant && <Button icon={CalendarPlus} kind="outline" onClick={() => setOpen(true)}>Add charge</Button>}</div>
            {query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()}/> : query.isPending ? <p>Loading…</p> : query.data.charges.length ? query.data.charges.map(charge => <div className="detail-line" key={charge.id}><div><b>{charge.description}</b><small className="block muted">{charge.month.slice(0, 7)}{!tenant && ` · ${charge.tenant_name}`}</small></div><b>{rupees(charge.amount_paise)}</b>{!tenant && <button className="icon-btn" aria-label="Cancel charge" onClick={() => setCancel(charge)}><Trash2 size={17}/></button>}</div>) : <p className="muted small">No additional charges scheduled.</p>}
            {open && <Modal title="Schedule a charge" description="Add to a future monthly bill." onClose={() => setOpen(false)}><ScheduleChargeForm data={data} onComplete={() => { setOpen(false); void query.refetch(); }}/></Modal>}
            {cancel && <Modal title="Cancel scheduled charge?" description={cancel.description} onClose={() => setCancel(undefined)}><Form label="Cancel charge" onClose={() => setCancel(undefined)} onSave={() => save(`/operations/charges/${cancel.id}`, 'DELETE', undefined, 'Charge cancelled', () => void query.refetch(), () => setCancel(undefined))}/></Modal>}
        </Panel>
    );
}
