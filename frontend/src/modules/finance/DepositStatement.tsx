import { useState } from 'react';
import { Printer } from 'lucide-react';
import { Button, Modal } from '../../ui';
import { rupees } from './format';
import type { DepositData } from './types';

export function DepositStatement({ data, resident, business, demo = false }: { data: DepositData; resident: string; business?: string; demo?: boolean }) {
    const [printId, setPrintId] = useState<number>();
    const item = data.transactions.find(row => row.id === printId);
    const status = !data.active ? 'Stay ended' : data.pending_paise ? (data.received_paise ? 'Partially received' : 'Pending') : data.agreed_paise ? 'Fully received' : 'Not required';
    const label = (kind: string) => (({ received:'Deposit received', refunded:'Refund paid', deduction:'Deduction retained', revision:'Agreement revised' } as Record<string,string>)[kind] ?? kind);
    return <div className="deposit-statement">
        <div className="finance-balance"><span>Refundable balance held · {status}</span><strong>{rupees(data.balance_paise)}</strong></div>
        <div className="mobile-amounts">{[['Agreed',data.agreed_paise],['Received',data.received_paise],['Pending',data.pending_paise]].map(([name,value]) => <div key={name}><small>{name}</small><b>{rupees(Number(value))}</b></div>)}</div>
        {data.balance_paise > data.agreed_paise && <p className="finance-notice">More is held than agreed. Review the existing balance and record an actual refund if needed. Existing history has not been changed.</p>}
        <div className="detail-line"><span>Refunded</span><b>{rupees(data.refunded_paise)}</b></div><div className="detail-line"><span>Deductions</span><b>{rupees(data.deducted_paise)}</b></div>
        <details><summary>Deposit transaction history ({data.transactions.length})</summary>{data.transactions.map(row => <div className="deposit-history" key={row.id}><div><b>{label(row.kind)}</b><small>{row.created_at} · {row.method?.toUpperCase()} {row.utr ?? ""} · {row.note}</small></div>{row.kind !== 'revision' && <><b>{rupees(row.amount_paise)}</b><Button kind="ghost" icon={Printer} onClick={() => setPrintId(row.id)}>Receipt</Button></>}</div>)}</details>
        {item && <Modal title="Deposit statement" description={resident} onClose={() => setPrintId(undefined)}><section className="print-receipt"><h2>{business ?? 'PG Owner'}</h2>{demo && <b>SAMPLE — NOT A VALID RECEIPT</b>}<h3>{label(item.kind)} · DEP-{item.id}</h3><p>{resident} · {item.created_at}</p><div className="detail-line"><span>Amount</span><b>{rupees(item.amount_paise)}</b></div><p>{item.method?.toUpperCase()} {item.utr ?? ""}</p><p>{item.note}</p><p>Security deposit transaction, separate from rent.</p></section><Button icon={Printer} onClick={() => window.print()}>Print / Save PDF</Button></Modal>}
    </div>;
}
