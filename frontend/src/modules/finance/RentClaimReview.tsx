import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '../../api';
import { Button, Field, Form } from '../../ui';
import { rupees } from './format';
import type { Invoice, Payment } from './types';

export function RentClaimReview({ invoice, payment, refresh }: { invoice: Invoice; payment: Payment; refresh: () => void }) {
    const [busy, setBusy] = useState(false);
    const [reject, setReject] = useState(false);
    const submit = async (decision: 'confirmed' | 'rejected', note?: string) => {
        await api(`/finance/payments/${payment.id}/review`, 'POST', { decision, note });
        toast.success(decision === 'confirmed' ? 'Payment confirmed · Receipt available' : 'Payment rejected');
        refresh();
    };
    async function confirm() {
        if (busy) return;
        setBusy(true);
        try { await submit('confirmed'); } catch (error) { toast.error(error instanceof Error ? error.message : 'Unable to confirm'); } finally { setBusy(false); }
    }
    return <article className="mobile-invoice"><div className="mobile-invoice-head"><div><b>{invoice.tenant_name}</b><small>Invoice payment · #{invoice.id} · {invoice.month.slice(0,7)}</small></div><b>{rupees(payment.amount_paise)}</b></div><div className="detail-line"><span>Payment method</span><b>{payment.method.toUpperCase()}</b></div>{payment.utr && <div className="detail-line"><span>Reference</span><b>{payment.utr}</b></div>}<div className="detail-line"><span>Outstanding</span><b>{rupees(invoice.balance_paise)}</b></div><p className="muted small">Check your bank account or cash received before confirming.</p>{reject ? <Form label="Reject payment" onClose={() => setReject(false)} onSave={values => submit('rejected', String(values.note))}><Field label="Reason"><textarea name="note" required maxLength={250}/></Field></Form> : <div className="action-wrap"><Button kind="outline" disabled={busy} onClick={() => setReject(true)}>Reject</Button><Button disabled={busy || payment.amount_paise > invoice.balance_paise} onClick={() => void confirm()}>{busy ? 'Confirming…' : 'Confirm paid'}</Button></div>}</article>;
}
