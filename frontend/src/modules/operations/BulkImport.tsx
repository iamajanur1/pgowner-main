import { useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { api } from '../../api';
import { Button, Field, Modal, Panel } from '../../ui';
import type { Workspace } from '../../types';
import { exportCsv } from './Business';

const columns = ['name', 'phone', 'bed_id', 'started_on', 'monthly_rent', 'agreed_deposit', 'deposit_held', 'next_due_on', 'opening_balance'] as const;
type Column = typeof columns[number];
type ResidentRow = Record<Column, string>;
interface Outcome { line: number; name: string; success: boolean; detail: string }

export function parseCsv(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = '';
    let quoted = false;
    const source = text.replace(/^\uFEFF/, '');
    for (let index = 0; index < source.length; index++) {
        const character = source[index];
        if (quoted) {
            if (character === '"' && source[index + 1] === '"') {
                field += '"';
                index++;
            } else if (character === '"') quoted = false;
            else field += character;
        } else if (character === '"' && field === '') {
            quoted = true;
        } else if (character === ',') {
            row.push(field);
            field = '';
        } else if (character === '\n' || character === '\r') {
            if (character === '\r' && source[index + 1] === '\n') index++;
            row.push(field);
            if (row.some(value => value.trim())) rows.push(row);
            row = [];
            field = '';
        } else field += character;
    }
    if (quoted) throw new Error('CSV contains an unclosed quotation mark.');
    row.push(field);
    if (row.some(value => value.trim())) rows.push(row);
    return rows;
}

export function BulkImport({ data, refresh, close }: { data: Workspace; refresh: () => void; close: () => void }) {
    const [rows, setRows] = useState<ResidentRow[]>([]);
    const [outcomes, setOutcomes] = useState<Outcome[]>([]);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    async function load(file: File | undefined) {
        setRows([]);
        setOutcomes([]);
        setError('');
        if (!file) return;
        try {
            if (file.size > 1024 * 1024) throw new Error('Choose a CSV file smaller than 1 MB.');
            const [head, ...body] = parseCsv(await file.text());
            if (!head || columns.some(column => !head.includes(column))) throw new Error('Required headers are missing. Use the supplied CSV template.');
            if (!body.length || body.length > 250) throw new Error('Import between 1 and 250 residents at a time.');
            const mapped = body.map(values => Object.fromEntries(columns.map(column => [column, (values[head.indexOf(column)] ?? '').trim()])) as ResidentRow);
            const phones = new Set<string>();
            const beds = new Set<string>();
            const vacant = new Set(data.beds.filter(bed => !bed.tenant_id).map(bed => String(bed.id)));
            for (const [index, value] of mapped.entries()) {
                const line = index + 2;
                if (!value.name || !/^[6-9][0-9]{9}$/.test(value.phone)) throw new Error(`Row ${line}: enter a valid name and mobile.`);
                if (!vacant.has(value.bed_id) || beds.has(value.bed_id)) throw new Error(`Row ${line}: bed ID is not vacant or appears twice.`);
                if (phones.has(value.phone) || data.tenants.some(tenant => tenant.phone === value.phone)) throw new Error(`Row ${line}: duplicate mobile number.`);
                if (!/^\d{4}-\d{2}-\d{2}$/.test(value.started_on) || !/^\d{4}-\d{2}-\d{2}$/.test(value.next_due_on)) throw new Error(`Row ${line}: use YYYY-MM-DD dates.`);
                for (const key of ['monthly_rent','agreed_deposit','deposit_held','opening_balance'] as const) {
                    if (!/^\d+(\.\d{1,2})?$/.test(value[key])) throw new Error(`Row ${line}: ${key} must be a non-negative amount (0 if none).`);
                }
                if (Number(value.deposit_held) > Number(value.agreed_deposit)) throw new Error(`Row ${line}: deposit held exceeds agreed deposit.`);
                phones.add(value.phone);
                beds.add(value.bed_id);
            }
            setRows(mapped);
        } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to read CSV.'); }
    }

    async function run() {
        setBusy(true);
        const result: Outcome[] = [];
        for (const [index, row] of rows.entries()) {
            const random = crypto.getRandomValues(new Uint32Array(1))[0];
            const pin = String(1000 + random % 9000);
            try {
                await api('/tenants','POST',{...row, pin, admission_type:'existing'});
                result.push({ line:index+2, name:row.name, success:true, detail:`Temporary PIN: ${pin}` });
            } catch (failure) {
                result.push({ line:index+2, name:row.name, success:false, detail:failure instanceof Error ? failure.message : 'Import failed' });
            }
            setOutcomes([...result]);
        }
        setRows([]);
        setBusy(false);
        refresh();
    }

    return <Modal title="Import existing residents" description="Use Excel to complete the CSV template, then save it as CSV (UTF-8). Each resident is validated and saved individually." onClose={() => { if (!busy) close(); }}>
        <div className="action-wrap"><Button kind="outline" icon={Download} onClick={() => exportCsv('resident-import-template.csv',[[...columns]])}>Template</Button><Button kind="outline" icon={Download} onClick={() => exportCsv('vacant-beds.csv',[['bed_id','Building','Floor','Room','Bed'],...data.beds.filter(bed=>!bed.tenant_id).map(bed=>[bed.id,bed.building,bed.floor,bed.room,bed.name])])}>Vacant bed IDs</Button></div>
        <p className="muted small">The next due date identifies the first unpaid billing month. Enter 0 for settled opening dues. Previously paid months will not be regenerated.</p>
        <Field label="Select CSV file"><input type="file" accept=".csv,text/csv" disabled={busy} onChange={event=>void load(event.target.files?.[0])}/></Field>
        {error && <p role="alert" className="form-error">{error}</p>}
        {rows.length > 0 && <Panel><h3>{rows.length} residents ready to import</h3><div className="table-wrap owner-card-table"><table><thead><tr><th>Name</th><th>Bed ID</th><th>Next due</th></tr></thead><tbody>{rows.slice(0,10).map(row=><tr key={row.phone}><td data-label="Resident">{row.name}</td><td data-label="Bed ID">{row.bed_id}</td><td data-label="Next due">{row.next_due_on}</td></tr>)}</tbody></table></div>{rows.length>10 && <p>Showing first 10 rows.</p>}</Panel>}
        {rows.length > 0 && <Button icon={FileSpreadsheet} disabled={busy} onClick={()=>void run()}>{busy ? `Importing ${outcomes.length}/${rows.length}…` : 'Import residents'}</Button>}
        {outcomes.length > 0 && <><h3>Import results</h3><p className="muted small">Successful rows are saved. Correct and retry only failed rows. Share temporary PINs privately; they disappear when you close this dialog.</p><div className="table-wrap owner-card-table"><table><thead><tr><th>Row</th><th>Resident</th><th>Result</th></tr></thead><tbody>{outcomes.map(row=><tr key={row.line}><td data-label="Row">{row.line}</td><td data-label="Resident">{row.name}</td><td data-label="Result"><span>{row.success?'Imported: ':'Failed: '}{row.detail}</span></td></tr>)}</tbody></table></div></>}
    </Modal>;
}
