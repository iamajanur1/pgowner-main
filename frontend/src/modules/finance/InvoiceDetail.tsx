import { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { Banknote, CheckCircle2, Clock3, Copy, Plus, Printer, Smartphone, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Field, Form, Modal, Select, save } from '../../ui';
import { rupees, upiLink } from './format';
import { RentClaimReview } from './RentClaimReview';
import { invoiceBalance } from './invoiceBalance';
import type { FinanceData, Invoice, Payment } from './types';

type Mode = 'view' | 'payment' | 'extra' | 'receipt' | 'reverse';

interface Props {
    invoice: Invoice;
    data: FinanceData;
    owner: boolean;
    refresh: () => void;
    onClose: () => void;
    initialMode?: Mode;
}

export function InvoiceDetail({ invoice, data, owner, refresh, onClose, initialMode = 'view' }: Props) {
    const demo = data.payment_demo;
    const balance = invoiceBalance(invoice);
    const [mode, setMode] = useState<Mode>(initialMode);
    const [selected, setSelected] = useState<Payment>();
    const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
    const [method, setMethod] = useState(owner ? 'cash' : 'upi');
    const [qr, setQr] = useState<string>();
    const [qrError, setQrError] = useState(false);
    const pending = invoice.payments.filter(payment => payment.status === 'pending');
    const sampleQr = demo && !owner && method === 'upi' && mode === 'payment' && pending.length === 0 ? `PG Owner SAMPLE ONLY: invoice ${invoice.id}, ${rupees(invoice.balance_paise)}. Not a payment QR.` : null;
    const paymentUrl = !demo && data.upi_id && invoice.balance_paise > 0 && method === 'upi' && pending.length === 0 ? upiLink(data.upi_id, data.business_name, invoice.id, invoice.balance_paise) : null;
    useEffect(() => {
        const qrContent = sampleQr ?? paymentUrl;
        if (!qrContent || owner || mode !== 'payment') return;
        let active = true;
        setQr(undefined);
        setQrError(false);
        QRCode.toDataURL(qrContent, { width: 220, margin: 2 })
            .then(url => { if (active) setQr(url); })
            .catch(() => { if (active) setQrError(true); });
        return () => { active = false; };
    }, [paymentUrl, sampleQr, owner, mode]);
    const changeMode = (next: Mode) => {
        setRequestKey(crypto.randomUUID());
        setMode(next);
    };
    const complete = () => {
        refresh();
        changeMode('view');
    };
    const print = () => window.print();
    const pendingPanel = pending.length > 0 && <section className="payment-review-panel"><h3>Awaiting verification</h3>{pending.map(payment => owner ? <RentClaimReview key={payment.id} invoice={invoice} payment={payment} refresh={refresh}/> : <article key={payment.id} className="mobile-invoice"><div className="mobile-invoice-head"><div><b>{rupees(payment.amount_paise)}</b><small>{payment.method.toUpperCase()} {payment.utr ? `· ${payment.utr}` : '· cash claim'}</small></div><Clock3 size={20}/></div><small>Submitted. Your owner will verify the payment before a receipt is issued.</small></article>)}</section>;

    const balanceBreakdown = <div className="invoice-lines">
        {balance.rent > 0 && <div className="detail-line"><span>Monthly rent</span><b>{balance.rentPaid ? 'Paid' : `${rupees(balance.rentDue)} due`}</b></div>}
        {balance.otherDue > 0 && <div className="detail-line"><span>{balance.otherLabel} remaining</span><b>{rupees(balance.otherDue)}</b></div>}
    </div>;

    return (
        <Modal title={mode === 'receipt' ? 'Payment receipt' : `Invoice #${invoice.id}`} description={`${invoice.tenant_name} · ${invoice.month.slice(0, 7)}`} onClose={onClose}>
            {mode === 'view' && <>
                <div className="finance-balance"><span>{balance.onlyOtherDue ? `${balance.otherLabel} outstanding` : 'Outstanding'}</span><strong>{rupees(invoice.balance_paise)}</strong><small>Due {invoice.due_on}</small></div>
                {balanceBreakdown}
                {invoice.credit_paise > 0 && <p className="finance-notice">Overpayment credit: {rupees(invoice.credit_paise)}. Owner reconciliation required.</p>}
                <div className="invoice-lines">
                    {invoice.items.map(item => <div className="detail-line" key={item.id}><span>{item.description}</span><b>{rupees(item.amount_paise)}</b></div>)}
                    <div className="detail-line"><span>Total</span><b>{rupees(invoice.total_paise)}</b></div>
                    <div className="detail-line"><span>Confirmed payments</span><b>{rupees(invoice.paid_paise)}</b></div>
                    <div className="detail-line"><span>Remaining payable</span><b>{rupees(invoice.balance_paise)}</b></div>
                </div>
                {pendingPanel}
                <div className="action-wrap">
                    {invoice.balance_paise > 0 && (owner || pending.length === 0) && <Button icon={owner ? Banknote : Smartphone} onClick={() => changeMode('payment')}>{owner ? balance.ownerAction : balance.tenantAction}</Button>}
                    {owner && <Button kind="outline" icon={Plus} onClick={() => changeMode('extra')}>Add charge</Button>}
                </div>
                <h3 className="subheading">Payment history</h3>
                {invoice.payments.length === 0 && <p className="muted small">No payments recorded.</p>}
                {invoice.payments.map(payment => <div className="finance-payment" key={payment.id}>
                    <span className={`payment-symbol ${payment.status}`}>{payment.status === 'confirmed' ? <CheckCircle2 size={19}/> : payment.status === 'pending' ? <Clock3 size={19}/> : <XCircle size={19}/>}</span>
                    <div><b>{rupees(payment.amount_paise)}</b><small>{payment.method.toUpperCase()} · {payment.status}{payment.utr ? ` · ${payment.utr}` : ''}</small>{payment.note && <small>{payment.note}</small>}</div>
                    {payment.status === 'confirmed' && <Button kind="ghost" icon={Printer} onClick={() => { setSelected(payment); changeMode('receipt'); }}>Receipt</Button>}
                    {owner && payment.status === 'confirmed' && <Button kind="ghost" onClick={() => { setSelected(payment); changeMode('reverse'); }}>Reverse</Button>}
                </div>)}
            </>}
            {mode === 'payment' && <>
                <div className="finance-balance"><span>{balance.onlyOtherDue ? `${balance.otherLabel} outstanding` : 'Outstanding'}</span><strong>{rupees(invoice.balance_paise)}</strong></div>
                {balanceBreakdown}
                {pendingPanel}
                {pending.length === 0 && invoice.balance_paise > 0 && <>
                    {!owner && <div className="pay-methods" role="group" aria-label="Payment method"><Button kind={method === 'upi' ? 'primary' : 'outline'} icon={Smartphone} onClick={() => setMethod('upi')}>UPI / QR</Button><Button kind={method === 'cash' ? 'primary' : 'outline'} icon={Banknote} onClick={() => setMethod('cash')}>Cash</Button></div>}
                    {!owner && method === 'upi' && (demo ? <div className="finance-notice"><b>Sample QR — not a payment code</b>{qr && <div className="upi-qr"><img src={qr} alt="Non-payment demonstration QR" width={160} height={160}/></div>}<p>Do not transfer money. Enter a fictional reference to test verification.</p></div> : data.upi_id ? <div className="upi-card"><Smartphone size={24}/><div><b>Pay {data.business_name}</b><small>{data.upi_id}</small></div><button className="icon-btn" aria-label="Copy UPI ID" onClick={async () => { try { await navigator.clipboard.writeText(data.upi_id!); toast.success('UPI ID copied'); } catch { toast.error('Copy the UPI ID manually.'); } }}><Copy size={18}/></button><div className="upi-qr">{qr ? <img src={qr} alt="UPI payment QR code" width={180} height={180}/> : <small>{qrError ? 'QR unavailable; use UPI ID.' : 'Preparing QR…'}</small>}</div>{paymentUrl && <a className="btn primary" href={paymentUrl}>Open UPI app · {rupees(invoice.balance_paise)}</a>}<small>Use the exact amount shown. After paying, submit the real transaction reference.</small></div> : <p className="finance-notice">UPI is not configured. Pay cash or contact your owner.</p>)}
                    {!owner && method === 'cash' && <p className="finance-notice">Pay your owner in person first, then submit a cash payment claim. This does not mark the bill paid.</p>}
                    {(owner || method === 'cash' || demo || data.upi_id) && <Form key={method} label={owner ? 'Record payment' : "I've paid · Submit"} onClose={() => changeMode('view')} onSave={values => save(`/finance/invoices/${invoice.id}/${owner ? 'payments' : 'submit'}`, 'POST', { ...values, method, request_key: requestKey }, owner ? 'Payment recorded' : 'Submitted for verification', complete)}>
                        <Field label="Amount (₹)"><input type="number" inputMode="decimal" name="amount" defaultValue={(invoice.balance_paise / 100).toFixed(2)} readOnly={!owner && method === 'upi'} min="0.01" max={invoice.balance_paise / 100} step="0.01" required/></Field>
                        {owner && <Field label="Payment method"><Select value={method} onChange={event => setMethod(event.target.value)}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank transfer</option></Select></Field>}
                        {method !== 'cash' && <Field label="Transaction reference (UTR)"><input name="utr" minLength={6} maxLength={80} required/></Field>}
                        {owner && <Field label="Payment note"><input name="note" maxLength={250} placeholder="Optional"/></Field>}
                        {owner && <p className="muted small">Record only a payment you actually received.</p>}
                    </Form>}
                </>}
                {pending.length > 0 && owner && <p className="muted small">Review the existing claim before recording a separate payment.</p>}
                <Button kind="ghost" onClick={() => changeMode('view')}>View invoice & history</Button>
            </>}
            {mode === 'extra' && <Form label="Add charge" onClose={() => changeMode('view')} onSave={values => save(`/finance/invoices/${invoice.id}/extra`, 'POST', { ...values, request_key: requestKey }, 'Charge added', complete)}>
                <Field label="Charge description"><input name="description" maxLength={160} required placeholder="Food, cleaning, maintenance…"/></Field>
                <Field label="Amount (₹)"><input name="amount" type="number" min="0.01" step="0.01" required/></Field>
            </Form>}
            {mode === 'reverse' && selected && <Form label="Reverse record" onClose={() => changeMode('view')} onSave={values => save(`/finance/payments/${selected.id}/reverse`, 'POST', values, 'Payment reversed', complete)}>
                <p className="finance-notice">This reverses the accounting record, not the bank transfer. The receipt is no longer valid. Keep the original bank reference for audit.</p>
                <Field label="Reason for reversal"><textarea name="note" maxLength={250} required rows={3}/></Field>
            </Form>}
            {mode === 'receipt' && selected && <>
                <section className="print-receipt">
                    <h2>{data.business_name}</h2>{demo && <p><strong>SAMPLE — NOT A VALID RECEIPT</strong></p>}<p>Payment receipt · PG-{selected.id}</p>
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
                    {!demo && owner && invoice.tenant_phone && <a className="btn outline" target="_blank" rel="noreferrer" href={`https://wa.me/91${invoice.tenant_phone}?text=${encodeURIComponent(`${data.business_name} | Receipt PG-${selected.id}\nResident: ${invoice.tenant_name}\nInvoice: #${invoice.id} (${invoice.month.slice(0,7)})\nReceived: ${rupees(selected.amount_paise)}\nMethod: ${selected.method.toUpperCase()}${selected.receipt_snapshot ? `\nBalance at receipt time: ${rupees(selected.receipt_snapshot.remaining_paise)}` : ''}`)}`}>Share receipt summary</a>}
                </div>
            </>}
        </Modal>
    );
}
