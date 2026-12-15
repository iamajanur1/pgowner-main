import { useMemo, useState, type FormEvent } from 'react';
import { ArrowRight, Building2, Check, FileArchive, FlaskConical, Globe, Lock, Search, ShieldCheck, UsersRound } from 'lucide-react';
import { admin, message } from './api';
import { ErrorNotice, Field, Modal } from './ui';
import type { Scope } from './ReleaseAudienceForm';
import './single-release.css';

type Recipient = { code: string; name: string; version: string | null };
type Preview = {
    version: string;
    from_version: string;
    signed: string[];
    sha256: string;
    active_count: number;
    compatible_count: number;
    clients: Recipient[];
    truncated: boolean;
};
const audiences = [
    { id: 'all', label: 'All businesses', icon: Globe },
    { id: 'selected', label: 'Selected businesses', icon: UsersRound },
    { id: 'exclusive', label: 'Exclusive client', icon: Building2 },
    { id: 'pilot', label: 'Pilot release', icon: FlaskConical },
] as const;
const pageSize = 12;

function readPackage(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read the ZIP file.'));
        reader.onload = () => {
            const result = String(reader.result).split(',')[1];
            if (result) resolve(result);
            else reject(new Error('Could not read the ZIP file.'));
        };
        reader.readAsDataURL(file);
    });
}

export function NewReleaseForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
    const [preview, setPreview] = useState<Preview | null>(null);
    const [encoded, setEncoded] = useState('');
    const [filename, setFilename] = useState('');
    const [category, setCategory] = useState('bugfix');
    const [scope, setScope] = useState<Scope>('all');
    const [selected, setSelected] = useState<string[]>([]);
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [verifying, setVerifying] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [draftId, setDraftId] = useState<number | null>(null);
    const blocked = busy || verifying;
    const broad = preview?.signed[0] === '*';
    const filtered = useMemo(() => {
        const term = search.trim().toLowerCase();
        return (preview?.clients ?? []).filter(client => `${client.name} ${client.code}`.toLowerCase().includes(term));
    }, [preview, search]);
    const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const bases = preview?.from_version.split(',') ?? [];
    const known = useMemo(() => new Map((preview?.clients ?? []).map(client => [client.code, client])), [preview]);
    const compatible = selected.filter(code => {
        const version = known.get(code)?.version;
        return version != null && bases.includes(version);
    }).length;
    const count = scope === 'all' ? preview?.active_count ?? 0 : selected.length;
    const valid = !!preview && !blocked && (category !== 'pilot' || scope === 'pilot') &&
        (scope === 'all' ? broad : scope === 'exclusive' ? selected.length === 1 :
            scope === 'selected' ? selected.length >= 2 : selected.length >= 1 && !broad);

    function changeScope(next: Scope) {
        setScope(next);
        setError('');
        setPage(1);
        if (next === 'exclusive') setSelected(old => old.slice(0, 1));
    }
    function changeCategory(next: string) {
        setCategory(next);
        setError('');
        if (next === 'pilot') changeScope('pilot');
        else if (scope === 'pilot' && broad) changeScope('all');
    }
    function toggle(code: string) {
        setSelected(old => scope === 'exclusive' ? [code] : old.includes(code) ? old.filter(value => value !== code) : [...old, code]);
    }
    async function verify(file: File | null) {
        setPreview(null);
        setEncoded('');
        setFilename(file?.name ?? '');
        setSelected([]);
        setSearch('');
        setPage(1);
        setError('');
        if (!file) return;
        if (file.size > 25 * 1024 * 1024 || !file.name.toLowerCase().endsWith('.zip')) {
            setError('Choose a signed ZIP package up to 25 MB.');
            return;
        }
        setVerifying(true);
        try {
            const content = await readPackage(file);
            const result = await admin<Preview>('/updates/release/preview', 'POST', { package: content });
            setPreview(result);
            setEncoded(content);
            const global = result.signed[0] === '*';
            setScope(category === 'pilot' ? 'pilot' : global ? 'all' : result.signed.length === 1 ? 'exclusive' : 'selected');
            if (!global && result.signed.length === 1) setSelected(result.signed.slice());
        } catch (e) { setError(message(e)); }
        finally { setVerifying(false); }
    }
    function close() {
        if (blocked) return;
        if (draftId !== null) onSaved();
        else onClose();
    }
    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!valid || !preview) return;
        const publish = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'publish' || draftId !== null;
        const fields = Object.fromEntries(new FormData(e.currentTarget));
        const recipients = scope === 'all' ? [] : selected;
        let id = draftId;
        setBusy(true);
        setError('');
        try {
            if (id === null) {
                const result = await admin<{ id: number }>('/updates/release', 'POST', {
                    ...fields, category, ticket_id: fields.ticket_id ? Number(fields.ticket_id) : null,
                    package: encoded, preview_sha256: preview.sha256, scope, recipients,
                });
                id = result.id;
                setDraftId(id);
                setEncoded('');
            }
            if (publish) {
                await admin(`/updates/release/${id}/status`, 'POST', { status: 'published', scope, recipients });
            }
            onSaved();
        } catch (e) {
            setError(id !== null ? `Draft saved. Publishing could not be confirmed. ${message(e)} You can retry or close and check Releases.` : message(e));
        } finally { setBusy(false); }
    }

    return <Modal title="New software release" onClose={close}>
        <form className="pg4-form pg42-dialog pg42-single-release" onSubmit={submit}>
            <fieldset disabled={blocked || draftId !== null} className="pg42-release-fields">
                <div className="pg4-two">
                    <Field label="Release title"><input name="title" required maxLength={150} placeholder="Payment improvements"/></Field>
                    <Field label="Release type"><select value={category} onChange={e => changeCategory(e.target.value)}>
                        <option value="bugfix">Bug fix</option><option value="feature">New feature</option><option value="security">Security</option><option value="major">Major upgrade</option><option value="pilot">Pilot</option>
                    </select></Field>
                </div>
                <Field label="What's new"><textarea required name="notes" rows={3} maxLength={4000} placeholder="Describe the changes for the owner."/></Field>
                <Field label="Signed update package"><input type="file" accept=".zip,application/zip" onChange={e => void verify(e.target.files?.[0] ?? null)}/></Field>
            </fieldset>
            {verifying && <div className="pg42-package-status" role="status"><FileArchive size={22}/><div><strong>Verifying package…</strong><p>{filename}</p></div></div>}
            {preview && <div className="pg42-package-status verified" role="status"><ShieldCheck size={26}/><div><strong>Verified package · v{preview.version}</strong><p>From v{preview.from_version.split(',').join(' / v')}</p></div><Check size={20}/></div>}
            {!preview && !verifying && <p className="pg42-hint"><Lock size={15}/> Choose a signed ZIP to unlock business selection.</p>}
            {preview && <section className="pg42-release-audience" aria-label="Release audience">
                <h3>Release audience</h3>
                <div className="pg42-options" role="group" aria-label="Distribution type">
                    {audiences.map(({ id, label, icon: Icon }) => {
                        const disabled = blocked || (id === 'all' && !broad) || (id === 'pilot' && broad) || (category === 'pilot' && id !== 'pilot') || (id === 'selected' && preview.active_count < 2);
                        return <button key={id} type="button" disabled={disabled} aria-pressed={scope === id} className={`pg42-choice ${scope === id ? 'chosen' : ''}`} onClick={() => changeScope(id)}>
                            <Icon size={21}/><div><strong>{label}</strong></div>{scope === id && <Check size={17}/>}</button>;
                    })}
                </div>
                {category === 'pilot' && broad ? <p className="pg42-hint">Pilot releases need a ZIP signed for specific businesses. Choose a different release type or package.</p> : <p className="pg42-hint"><Lock size={15}/>{broad ? 'General-purpose package. Exclusive confidential code must use a specifically signed ZIP.' : 'Only signed businesses can be selected.'}</p>}
                {scope !== 'all' && <>
                    <div className="pg42-inline"><h3>Choose businesses</h3><span>{selected.length} selected</span></div>
                    <label className="pg42-search"><Search size={18}/><input aria-label="Search eligible businesses" placeholder="Search name or business code" value={search} disabled={blocked} onChange={e => {setSearch(e.target.value);setPage(1);}}/></label>
                    {preview.truncated && <p className="pg42-hint">Showing the first 5,000 eligible businesses. For a different business, generate a specifically signed package.</p>}
                    <div className="pg42-recipients">
                        {filtered.slice((page - 1) * pageSize, page * pageSize).map(client => <label key={client.code} className="pg42-recipient">
                            <input type={scope === 'exclusive' ? 'radio' : 'checkbox'} checked={selected.includes(client.code)} disabled={blocked} onChange={() => toggle(client.code)}/>
                            <div><strong>{client.name}</strong><p>{client.code}{client.version ? ` · v${client.version}` : ''}</p></div>
                            <span className={client.version && bases.includes(client.version) ? 'pg42-green' : 'pg42-muted'}>{!client.version ? 'Not reported' : bases.includes(client.version) ? 'Compatible' : 'Other version'}</span>
                        </label>)}
                        {!filtered.length && <p className="pg42-empty">No matching businesses.</p>}
                    </div>
                    {pages > 1 && <div className="pg4-actions"><button type="button" className="button secondary" disabled={blocked || page === 1} onClick={() => setPage(v => v - 1)}>Previous</button><span>{page} / {pages}</span><button type="button" className="button secondary" disabled={blocked || page === pages} onClick={() => setPage(v => v + 1)}>Next</button></div>}
                    {!!selected.length && <div className="pg42-chips">{selected.map(code => <button type="button" key={code} disabled={blocked} aria-label={`Remove ${known.get(code)?.name ?? code}`} onClick={() => setSelected(old => old.filter(item => item !== code))}>{known.get(code)?.name ?? code} ×</button>)}</div>}
                </>}
                <div className="pg42-count"><div><strong>{count}</strong><span> {count === 1 ? 'target business' : 'target businesses'}</span></div><p>{scope === 'all' ? preview.compatible_count : compatible} reported a compatible version.</p></div>
            </section>}
            <fieldset disabled={blocked || draftId !== null} className="pg42-release-fields"><Field label="Support ticket ID (optional)"><input name="ticket_id" type="number" min="1"/></Field></fieldset>
            <ErrorNotice text={error}/>
            <div className="pg4-actions pg42-single-actions">
                <button type="button" className="button secondary pg42-cancel" disabled={blocked} onClick={close}>{draftId === null ? 'Cancel' : 'Close'}</button>
                {draftId === null && <button type="submit" value="draft" className="button secondary" disabled={!valid}>Save draft</button>}
                <button type="submit" value="publish" className="button primary" disabled={!valid}>{busy ? 'Saving…' : draftId !== null ? 'Retry publish' : 'Publish release'}<ArrowRight size={17}/></button>
            </div>
        </form>
    </Modal>;
}
