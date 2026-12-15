import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Banknote, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../api';
import { Button, Field, Form, Modal } from '../../ui';
import { rupees } from './format';
import type { DepositClaim, DepositData } from './types';

export function DepositReview({ claim, refresh }: { claim: DepositClaim; refresh: () => void }) {
    const [busy, setBusy] = useState(false);
    const [reject, setReject] = useState(false);
    const submit = async (decision: 'confirmed' | 'rejected', note?: string) => {
        await api(`/finance/deposit-payments/${claim.id}/review`, 'POST', { decision, note });
        toast.success(decision === 'confirmed' ? 'Deposit confirmed · Receipt available' : 'Deposit claim rejected');
        refresh();
    };
    async function confirm() {
        if (busy) return;
        setBusy(true);
        try { await submit('confirmed'); } catch (error) { toast.error(error instanceof Error ? error.message : 'Unable to confirm'); } finally { setBusy(false); }
    }
    return <article className="mobile-invoice"><div className="mobile-invoice-head"><div><b>{claim.tenant_name ?? 'Security deposit'}</b><small>Deposit · {claim.method.toUpperCase()} {claim.utr ? `· ${claim.utr}` : ''}</small></div><b>{rupees(claim.amount_paise)}</b></div><p className="muted small">Verify the funds actually arrived before confirming.</p>{reject ? <Form label="Reject claim" onClose={() => setReject(false)} onSave={values => submit('rejected', String(values.note))}><Field label="Reason"><textarea name="note" required maxLength={200}/></Field></Form> : <div className="action-wrap"><Button kind="outline" disabled={busy} onClick={() => setReject(true)}>Reject</Button><Button disabled={busy} onClick={() => void confirm()}>{busy ? 'Confirming…' : 'Confirm deposit'}</Button></div>}</article>;
}

export function DepositPayment({ data, refresh }: { data: DepositData; refresh: () => void }) {
    const [open, setOpen] = useState(false);
    const [method, setMethod] = useState<'cash' | 'upi'>('upi');
    const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
    const [qr, setQr] = useState<string>();
    const pending = data.claims.find(claim => claim.status === 'pending');
    const link = !data.payment_demo && data.upi_id && data.pending_paise > 0 && method === 'upi' && open && !pending ? `upi://pay?${new URLSearchParams({pa:data.upi_id,pn:data.business_name,am:(data.pending_paise/100).toFixed(2),cu:'INR',tn:`Security deposit ${data.tenant_id}`,tr:`PGDEP${data.tenant_id}`})}` : null;
    const sample = data.payment_demo && open && method === 'upi' && !pending ? `PG Owner SAMPLE ONLY: security deposit ${data.tenant_id}, ${rupees(data.pending_paise)}. Not a payment QR.` : null;
    useEffect(() => {
        let active = true; setQr(undefined);
        const value = sample ?? link;
        if (value) QRCode.toDataURL(value,{width:220,margin:2}).then(value => { if (active) setQr(value); }).catch(() => {});
        return () => { active = false; };
    },[link,sample]);
    return <>{pending ? <p className="finance-notice">Deposit payment of {rupees(pending.amount_paise)} is awaiting owner verification.</p> : data.pending_paise > 0 && <Button onClick={() => { setRequestKey(crypto.randomUUID()); setOpen(true); }}>Pay security deposit</Button>}
    {data.claims.filter(c => c.status === 'rejected').slice(0,1).map(c => <p className="finance-notice" key={c.id}>Previous deposit claim rejected: {c.review_note ?? 'Contact your owner.'}</p>)}
    {open && !pending && data.pending_paise > 0 && <Modal title="Pay security deposit" description="Separate from monthly rent." onClose={() => setOpen(false)}><div className="finance-balance"><span>Remaining deposit</span><strong>{rupees(data.pending_paise)}</strong></div><div className="pay-methods"><Button icon={Smartphone} kind={method === 'upi' ? 'primary' : 'outline'} onClick={() => setMethod('upi')}>UPI / QR</Button><Button icon={Banknote} kind={method === 'cash' ? 'primary' : 'outline'} onClick={() => setMethod('cash')}>Cash</Button></div>
    {method === 'upi' && (data.payment_demo ? <div className="finance-notice"><b>Sample QR — not a payment code</b>{qr && <div className="upi-qr"><img src={qr} alt="Non-payment demonstration QR" width={160} height={160}/></div>}<p>Fictional test only. Do not send money.</p></div> : link ? <div className="upi-card"><b>{data.upi_id}</b><div className="upi-qr">{qr && <img src={qr} width={180} height={180} alt="Security deposit payment QR"/>}</div><a className="btn primary" href={link}>Open UPI app · {rupees(data.pending_paise)}</a></div> : <p className="finance-notice">UPI not configured. Contact your owner or pay cash.</p>)}
    {method === 'cash' && <p className="finance-notice">Pay your owner in person before submitting.</p>}
    {(method === 'cash' || data.payment_demo || link) && <Form key={method} label="I've paid · Submit" onSave={async values => { await api('/finance/deposit-submit','POST',{...values,method,request_key:requestKey}); toast.success('Deposit submitted for verification'); setOpen(false); refresh(); }}><Field label="Amount (₹)"><input name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" max={data.pending_paise/100} defaultValue={(data.pending_paise/100).toFixed(2)} readOnly={method === 'upi'} required/></Field>{method === 'upi' && <Field label="Transaction reference (UTR)"><input name="utr" minLength={6} maxLength={80} required/></Field>}</Form>}
    </Modal>}</>;
}
