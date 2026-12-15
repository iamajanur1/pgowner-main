import { money, today } from '../../utils';

export const rupees = (paise: number | string) => money(Number(paise) / 100);
// Summary cards omit only a zero fractional part; transactions retain exact paise.
export function kpiRupees(paise: number | string): string {
    const amount = Number(paise);
    const digits = amount % 100 === 0 ? 0 : 2;
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount / 100);
}
export const currentMonth = () => today().slice(0, 7);

export function upiLink(upiId: string, business: string, invoice: number, paise: number): string {
    const params = new URLSearchParams({
        pa: upiId,
        pn: business,
        am: (paise / 100).toFixed(2),
        cu: 'INR',
        tn: `PG invoice ${invoice}`,
        tr: `PGINV${invoice}`,
    });
    return `upi://pay?${params.toString()}`;
}
