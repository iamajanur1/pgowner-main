import { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { Banknote, CheckCircle2, Clock3, Copy, IndianRupee, Plus, Printer, Smartphone, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Field, Form, Modal, Select, save } from '../../ui';
import { rupees, upiLink } from './format';
import type { FinanceData, Invoice, Payment } from './types';

type Mode = 'view' | 'payment' | 'extra' | 'review' | 'receipt' | 'reverse';

interface Props {
    invoice: Invoice;
    data: FinanceData;
    owner: boolean;
    refresh: () => void;
    onClose: () => void;
    initialMode?: Mode;
}

export function InvoiceDetail({ invoice, data, owner, refresh, onClose, initialMode = 'view' }: Props) {
    const [mode, setMode] = useState<Mode>(initialMode);
    const [selected, setSelected] = useState<Payment>();
    const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
    const [method, setMethod] = useState(owner ? 'cash' : 'upi');
    const [decision, setDecision] = useState('confirmed');
    const [qr, setQr] = useState<string>();
    const [qrError, setQrError] = useState(false);
    const paymentUrl = data.upi_id ? upiLink(data.upi_id, data.business_name, invoice.id, invoice.balance_paise) : null;
    useEffect(() => {
        if (!paymentUrl || owner || mode !== 'payment') return;
        let active = true;
        setQr(undefined);
        setQrError(false);
        QRCode.toDataURL(paymentUrl, { width: 220, margin: 2 })
            .then(url => { if (active) setQr(url); })
            .catch(() => { if (active) setQrError(true); });
        return () => { active = false; };
    }, [paymentUrl, owner, mode]);
    const changeMode = (next: Mode) => {
        setRequestKey(crypto.randomUUID());
        setMode(next);
    };
    const complete = () => {
        refresh();
        changeMode('view');
    };
    const print = () => window.print();

    return (
        <Modal title={mode === 'receipt' ? 'Payment receipt' : `Invoice #${invoice.id}`} description={`${invoice.tenant_name} · ${invoice.month.slice(0, 7)}`} onClose={onClose}>
            {mode === 'view' && <>
                <div className="finance-balance"><span>Outstanding</span><strong>{rupees(invoice.balance_paise)}</strong><small>Due {invoice.due_on}</small></div>
                {invoice.credit_paise > 0 && <p className="finance-notice">Overpayment credit: {rupees(invoice.credit_paise)}. Owner reconciliation required.</p>}
                <div className="invoice-lines">
                    {invoice.items.map(item => <div className="detail-line" key={item.id}><span>{item.description}</span><b>{rupees(item.amount_paise)}</b></div>)}
                    <div className="detail-line"><span>Total</span><b>{rupees(invoice.total_paise)}</b></div>
                    <div className="detail-line"><span>Confirmed payments</span><b>{rupees(invoice.paid_paise)}</b></div>
                    <div className="detail-line"><span>Remaining payable</span><b>{rupees(invoice.balance_paise)}</b></div>
                </div>
                <div className="action-wrap">
                    {invoice.balance_paise > 0 && <Button icon={owner ? Banknote : Smartphone} onClick={() => changeMode('payment')}>{owner ? 'Collect rent' : 'Pay / submit UTR'}</Button>}
                    {owner && <Button kind="outline" icon={Plus} onClick={() => changeMode('extra')}>Add charge</Button>}
                </div>
                <h3 className="subheading">Payment history</h3>
                {invoice.payments.length === 0 && <p className="muted small">No payments recorded.</p>}
                {invoice.payments.map(payment => <div className="finance-payment" key={payment.id}>
                    <span className={`payment-symbol ${payment.status}`}>{payment.status === 'confirmed' ? <CheckCircle2 size={19}/> : payment.status === 'pending' ? <Clock3 size={19}/> : <XCircle size={19}/>}</span>
                    <div><b>{rupees(payment.amount_paise)}</b><small>{payment.method.toUpperCase()} · {payment.status}{payment.utr ? ` · ${payment.utr}` : ''}</small>{payment.note && <small>{payment.note}</small>}</div>
                    {payment.status === 'confirmed' && <Button kind="ghost" icon={Printer} onClick={() => { setSelected(payment); changeMode('receipt'); }}>Receipt</Button>}
                    {owner && payment.status === 'confirmed' && <Button kind="ghost" onClick={() => { setSelected(payment); changeMode('reverse'); }}>Reverse</Button>}
                    {owner && (payment.status === 'pending' || payment.status === 'rejected') && <Button kind="outline" onClick={() => { setSelected(payment); changeMode('review'); }}>Review</Button>}
                </div>)}
            </>}
            {mode === 'payment' && <>
                {!owner && (data.upi_id ? <div className="upi-card">
                    <Smartphone size={24}/><div><b>Pay directly to the PG</b><small>{data.upi_id}</small></div>
                    <button className="icon-btn" aria-label="Copy UPI ID" onClick={async () => { try { await navigator.clipboard.writeText(data.upi_id!); toast.success('UPI ID copied'); } catch { toast.error('Copy the UPI ID manually.'); } }}><Copy size={18}/></button>
                    <div className="upi-qr">{qr ? <img src={qr} alt="UPI payment QR code" width={180} height={180}/> : <small>{qrError ? "QR unavailable; use the UPI link or ID." : "Preparing QR…"}</small>}</div><a className="btn primary" href={paymentUrl ?? undefined}>Open UPI app · {rupees(invoice.balance_paise)}</a>
                    <small>After payment, submit the actual UTR below. Payment is pending until the owner verifies it.</small>
                </div> : <p className="finance-notice">UPI ID is not configured. Contact the owner before paying.</p>)}
                <Form label={owner ? 'Record payment' : 'Submit for verification'} onClose={() => changeMode('view')} onSave={values => save(`/finance/invoices/${invoice.id}/${owner ? 'payments' : 'submit'}`, 'POST', { ...values, method, request_key: requestKey }, owner ? 'Payment recorded' : 'Submitted for verification', complete)}>
                    <Field label="Amount (₹)"><input type="number" name="amount" defaultValue={(invoice.balance_paise / 100).toFixed(2)} min="0.01" max={invoice.balance_paise / 100} step="0.01" required/></Field>
                    {owner && <Field label="Payment method"><Select value={method} onChange={event => setMethod(event.target.value)}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank transfer</option></Select></Field>}
                    {method !== 'cash' && <Field label="Transaction reference (UTR)"><input name="utr" minLength={6} maxLength={80} required/></Field>}
                    {owner && <Field label="Payment note"><input name="note" maxLength={250} placeholder="Optional"/></Field>}
                    {owner && <p className="muted small">Record only a payment you have actually received.</p>}
                </Form>
            </>}
            {mode === 'extra' && <Form label="Add charge" onClose={() => changeMode('view')} onSave={values => save(`/finance/invoices/${invoice.id}/extra`, 'POST', { ...values, request_key: requestKey }, 'Charge added', complete)}>
                <Field label="Charge description"><input name="description" maxLength={160} required placeholder="Food, cleaning, maintenance…"/></Field>
                <Field label="Amount (₹)"><input name="amount" type="number" min="0.01" step="0.01" required/></Field>
            </Form>}
            {mode === 'review' && selected && <Form label={decision === 'confirmed' ? 'Confirm payment' : 'Reject payment'} onClose={() => changeMode('view')} onSave={values => save(`/finance/payments/${selected.id}/review`, 'POST', { ...values, decision }, 'Payment reviewed', complete)}>
                <p className="finance-notice">{rupees(selected.amount_paise)} · UTR {selected.utr}. Verify against your bank statement, not a screenshot alone.</p>
                <Field label="Decision"><Select value={decision} onChange={event => setDecision(event.target.value)}><option value="confirmed">Confirmed in bank</option><option value="rejected">Reject submission</option></Select></Field>
                <Field label="Verification note"><textarea name="note" maxLength={250} required rows={2}/></Field>
            </Form>}
            {mode === 'reverse' && selected && <Form label="Reverse record" onClose={() => changeMode('view')} onSave={values => save(`/finance/payments/${selected.id}/reverse`, 'POST', values, 'Payment reversed', complete)}>
                <p className="finance-notice">This reverses the accounting record, not the bank transfer. The receipt is no longer valid. Keep the original bank reference for audit.</p>
                <Field label="Reason for reversal"><textarea name="note" maxLength={250} required rows={3}/></Field>
            </Form>}
            {mode === 'receipt' && selected && <>
                <section className="print-receipt">
                    <h2>{data.business_name}</h2><p>Payment receipt · PG-{selected.id}</p>
                    <div className="detail-line"><span>Resident</span><b>{invoice.tenant_name}</b></div>
                    <div className="detail-line"><span>Invoice</span><b>#{invoice.id} · {invoice.month.slice(0, 7)}</b></div>
                    <div className="detail-line"><span>Received</span><b>{selected.confirmed_at}</b></div>
                    <div className="detail-line"><span>Payment method</span><b>{selected.method.toUpperCase()}</b></div>
                    {selected.utr && <div className="detail-line"><span>Reference</span><b>{selected.utr}</b></div>}
                    <h3 className="subheading">Charge breakdown</h3>
                    {(selected.receipt_snapshot?.items ?? invoice.items).map(item => (
                        <div className="detail-line" key={item.id}><span>{item.description}</span><b>{rupees(item.amount_paise)}</b></div>
                    ))}
                    <div className="detail-line"><span>Invoice total</span><b>{rupees(selected.receipt_snapshot?.total_paise ?? invoice.total_paise)}</b></div>
                    {selected.receipt_snapshot ? <>
                        <div className="detail-line"><span>Previously received</span><b>{rupees(selected.receipt_snapshot.previous_paid_paise)}</b></div>
                        <div className="detail-line"><span>Remaining at receipt time</span><b>{rupees(selected.receipt_snapshot.remaining_paise)}</b></div>
                    </> : <p className="muted small">Historical payment: breakdown reflects the current invoice, not an archived receipt snapshot.</p>}
                    <div className="receipt-total"><span>Amount received</span><b>{rupees(selected.amount_paise)}</b></div>
                    <p>Confirmed payment record. This receipt is not a tax invoice.</p>
                </section>
                <div className="action-wrap">
                    <Button kind="outline" onClick={() => changeMode('view')}>Back</Button>
                    <Button icon={Printer} onClick={print}>Print / Save PDF</Button>
                    {owner && invoice.tenant_phone && <a className="btn outline" target="_blank" rel="noreferrer" href={`https://wa.me/91${invoice.tenant_phone}?text=${encodeURIComponent(`${data.business_name} | Receipt PG-${selected.id}\nResident: ${invoice.tenant_name}\nInvoice: #${invoice.id} (${invoice.month.slice(0,7)})\nReceived: ${rupees(selected.amount_paise)}\nMethod: ${selected.method.toUpperCase()}${selected.receipt_snapshot ? `\nBalance at receipt time: ${rupees(selected.receipt_snapshot.remaining_paise)}` : ''}`)}`}>Share receipt summary</a>}
                </div>
            </>}
        </Modal>
    );
}
