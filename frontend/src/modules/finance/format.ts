import { money, today } from '../../utils';

export const rupees = (paise: number | string) => money(Number(paise) / 100);
export const currentMonth = () => today().slice(0, 7);

export function upiLink(upiId: string, business: string, invoice: number, paise: number): string {
    const params = new URLSearchParams({
        pa: upiId,
        pn: business,
        am: (paise / 100).toFixed(2),
        cu: 'INR',
        tn: `PG invoice ${invoice}`,
    });
    return `upi://pay?${params.toString()}`;
}
