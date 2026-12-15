import { describe, expect, it } from 'vitest';
import { invoiceBalance } from './invoiceBalance';
import type { Invoice, Payment } from './types';

function bill(rent: number, extra: number, paid: number, pending = false, kind = 'extra'): Invoice {
    const total = rent + extra;
    return {
        id: 1, tenant_id: 1, tenant_name: 'Resident', month: '2026-12-01', due_on: '2026-12-10',
        items: [{ id: 1, kind: 'rent', description: 'Rent', amount_paise: rent }, { id: 2, kind, description: 'Other', amount_paise: extra }],
        payments: pending ? [{ id: 1, amount_paise: total - paid, method: 'upi', status: 'pending', utr: '123456', note: null, confirmed_at: null } satisfies Payment] : [],
        total_paise: total, paid_paise: paid, balance_paise: Math.max(0, total - paid), credit_paise: Math.max(0, paid - total), status: paid >= total ? 'paid' : 'late',
    };
}

describe('Rent-first invoice display', () => {
    it('shows only charges due after rent is covered', () => {
        expect(invoiceBalance(bill(450000, 100000, 450000))).toMatchObject({ rentPaid: true, rentDue: 0, otherDue: 100000, ownerAction: 'Collect charges', tenantAction: 'Pay charges' });
    });
    it('shows both amounts when rent is partially paid', () => {
        expect(invoiceBalance(bill(450000, 100000, 225000))).toMatchObject({ rentPaid: false, rentDue: 225000, otherDue: 100000, ownerAction: 'Collect rent & charges' });
    });
    it('shows paid only when the entire invoice is settled', () => {
        expect(invoiceBalance(bill(450000, 100000, 550000))).toMatchObject({ status: 'Paid', ownerAction: 'View invoice', rentDue: 0, otherDue: 0 });
    });
    it('does not count pending submissions as paid', () => {
        expect(invoiceBalance(bill(450000, 100000, 450000, true))).toMatchObject({ status: 'To verify', ownerAction: 'Verify payment', otherDue: 100000 });
    });
    it('handles rent-only, previous balance, and charge-only invoices', () => {
        expect(invoiceBalance(bill(450000, 0, 0))).toMatchObject({ ownerAction: 'Collect rent', rentDue: 450000 });
        expect(invoiceBalance(bill(450000, 100000, 450000, false, 'opening'))).toMatchObject({ ownerAction: 'Collect other dues' });
        expect(invoiceBalance(bill(0, 100000, 0))).toMatchObject({ rentPaid: false, ownerAction: 'Collect charges' });
    });
});
