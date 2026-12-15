import type { Invoice } from './types';

// The ledger stores payments against the invoice, not individual items.
// For display only, confirmed payments cover current-month rent first.
export function invoiceBalance(invoice: Invoice) {
    const rent = Math.max(0, invoice.items.filter(item => item.kind === 'rent')
        .reduce((total, item) => total + Number(item.amount_paise), 0));
    const due = Math.max(0, Number(invoice.balance_paise));
    const paid = Math.max(0, Number(invoice.paid_paise));
    const rentDue = Math.min(due, Math.max(0, rent - paid));
    const otherDue = due - rentDue;
    const hasPreviousDues = invoice.items.some(item => item.kind === 'opening' && Number(item.amount_paise) > 0);
    const otherLabel = hasPreviousDues ? 'Other dues' : 'Charges';
    const rentPaid = rent > 0 && rentDue === 0;
    const pending = invoice.payments.some(payment => payment.status === 'pending');
    const onlyOtherDue = due > 0 && rentDue === 0;
    const status = pending ? 'To verify' : due === 0 ? 'Paid' : onlyOtherDue ? `${otherLabel} due` : otherDue > 0 ? 'Balance due' : 'Rent due';
    const purpose = onlyOtherDue ? otherLabel.toLowerCase() : otherDue > 0 ? `rent & ${otherLabel.toLowerCase()}` : 'rent';
    return {
        rent, rentDue, otherDue, otherLabel, rentPaid, pending, onlyOtherDue,
        status,
        ownerAction: pending ? 'Verify payment' : due === 0 ? 'View invoice' : `Collect ${purpose}`,
        tenantAction: pending ? 'Track payment' : due === 0 ? 'View receipts' : `Pay ${purpose}`,
    };
}
