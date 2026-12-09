import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Download, IdCard, MapPin, Phone, Plus, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../api';
import { Button, ErrorState, Field, Form, Panel, Select } from '../../ui';

export type Kind = 'identity' | 'address_proof' | 'photo';
type DocumentRecord = {
    kind: Kind;
    status: 'submitted' | 'verified' | 'rejected' | 'external_received';
    source: string;
    note: string | null;
    has_file: boolean;
};
export type Profile = {
    name: string;
    phone: string;
    address: string | null;
    emergency_name: string | null;
    emergency_phone: string | null;
    emergency_relation: string | null;
    occupation: string | null;
    institution: string | null;
    due_on: string;
    overdue: boolean;
    missing: string[];
    documents: DocumentRecord[];
};

export const documentKinds: { kind: Kind; label: string; recommended: boolean }[] = [
    { kind: 'identity', label: 'Identity proof', recommended: true },
    { kind: 'address_proof', label: 'Address proof', recommended: false },
    { kind: 'photo', label: 'Profile photograph', recommended: false },
];
export const statusLabels = {
    submitted: 'Awaiting review', verified: 'Verified', rejected: 'Needs replacement', external_received: 'Received separately',
};

function profilePath(tenantId?: number) {
    return tenantId === undefined ? '/tenant/profile' : `/tenants/${tenantId}/profile`;
}

export function useProfile(tenantId?: number) {
    const path = profilePath(tenantId);
    return useQuery({ queryKey: ['resident-profile', path], queryFn: () => api<Profile>(path) });
}

export function ProfileReminder({ userId, open }: { userId: number; open: () => void }) {
    const query = useProfile();
    const [dismissed, setDismissed] = useState(() => sessionStorage.getItem(`profile-dismissed-${userId}`) === new Date().toDateString());
    const profile = query.data;
    if (!profile || !profile.missing.length || dismissed) return null;
    const completed = 4 - profile.missing.length;
    return (
        <section className={`profile-reminder ${profile.overdue ? 'overdue' : ''}`}>
            <div className="profile-reminder-icon"><IdCard size={23}/></div>
            <div className="profile-reminder-body">
                <strong>{profile.overdue ? 'Profile details overdue' : 'Complete your profile'}</strong>
                <small>{completed} of 4 recommended details provided · Due {profile.due_on}</small>
                <progress value={completed} max={4} aria-label="Recommended details completed"/>
            </div>
            <div className="action-wrap">
                <Button type="button" onClick={open}>Complete details</Button>
                <Button type="button" kind="ghost" onClick={() => {
                    sessionStorage.setItem(`profile-dismissed-${userId}`, new Date().toDateString());
                    setDismissed(true);
                }}>Later</Button>
            </div>
        </section>
    );
}

export function ResidentProfile({ tenantId }: { tenantId?: number }) {
    const query = useProfile(tenantId);
    const client = useQueryClient();
    const path = profilePath(tenantId);
    const owner = tenantId !== undefined;
    const [editing, setEditing] = useState(!owner);
    const [uploadKind, setUploadKind] = useState<Kind | null>(null);
    const [reviewKind, setReviewKind] = useState<Kind | null>(null);
    const [reviewStatus, setReviewStatus] = useState('verified');

    function updateCache(data: Profile) {
        client.setQueryData(['resident-profile', path], data);
        void client.invalidateQueries({ queryKey: ['profile-attention'] });
        void client.invalidateQueries({ queryKey: ['workspace'] });
        void client.invalidateQueries({ queryKey: ['tenant-home'] });
    }

    if (query.isPending) return <p className="muted">Loading profile…</p>;
    if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()}/>;
    const profile = query.data;
    return (
        <div className="profile-section">
            <div className="section-heading">
                <div><h3><UserRound size={18}/> Resident details</h3><small className="muted">{profile.missing.length ? `${profile.missing.length} recommended details missing · Due ${profile.due_on}` : 'Recommended details received'}</small></div>
                {owner && !editing && <Button kind="outline" onClick={() => setEditing(true)}>Edit details</Button>}
            </div>
            {profile.overdue && <div className="profile-warning"><AlertCircle size={17}/> Profile details overdue. Portal access remains available.</div>}
            {editing ? (
                <Form key={`${path}-${profile.address ?? ''}-${profile.emergency_phone ?? ''}`} label="Save details" onClose={owner ? () => setEditing(false) : undefined} onSave={async values => {
                    updateCache(await api<Profile>(path, 'PUT', values));
                    toast.success('Profile details saved');
                    if (owner) setEditing(false);
                }}>
                    <Field label="Permanent address · Recommended"><textarea name="address" rows={3} maxLength={1000} defaultValue={profile.address ?? ''}/></Field>
                    <div className="form-grid">
                        <Field label="Emergency contact name · Recommended"><input name="emergency_name" maxLength={120} defaultValue={profile.emergency_name ?? ''}/></Field>
                        <Field label="Emergency phone · Recommended"><input name="emergency_phone" type="tel" maxLength={20} defaultValue={profile.emergency_phone ?? ''}/></Field>
                        <Field label="Relationship"><input name="emergency_relation" maxLength={60} defaultValue={profile.emergency_relation ?? ''}/></Field>
                        <Field label="Occupation"><input name="occupation" maxLength={120} defaultValue={profile.occupation ?? ''}/></Field>
                        <Field label="Workplace / institution"><input name="institution" maxLength={160} defaultValue={profile.institution ?? ''}/></Field>
                    </div>
                </Form>
            ) : (
                <div className="profile-info-list">
                    <div><MapPin size={17}/><span>Permanent address</span><b>{profile.address || 'Not provided'}</b></div>
                    <div><UserRound size={17}/><span>Emergency contact</span><b>{[profile.emergency_name, profile.emergency_relation].filter(Boolean).join(' · ') || 'Not provided'}</b></div>
                    <div><Phone size={17}/><span>Emergency phone</span>{profile.emergency_phone ? <a href={`tel:${profile.emergency_phone.replace(/[^0-9+]/g, '')}`}>{profile.emergency_phone}</a> : <b>Not provided</b>}</div>
                    <div><span>Occupation / institution</span><b>{[profile.occupation, profile.institution].filter(Boolean).join(' · ') || '—'}</b></div>
                </div>
            )}
            <h3 className="subheading"><IdCard size={18}/> Documents</h3>
            {!owner && <p className="muted small">Submit recommended details within seven days. You can do this later or arrange submission directly with the owner. Use masked Aadhaar or another accepted ID; avoid unnecessary personal information.</p>}
            <div className="record-list">
                {documentKinds.map(({ kind, label, recommended }) => {
                    const document = profile.documents.find(item => item.kind === kind);
                    return (
                        <div key={kind} className="profile-document">
                            <div className="record-main"><b>{label}{recommended && <span className="recommended-label"> · Recommended</span>}</b><small>{document ? statusLabels[document.status] : 'Not submitted'}{document?.note ? ` · ${document.note}` : ''}</small></div>
                            {document?.status === 'verified' && <CheckCircle2 size={18} className="profile-verified"/>}
                            <div className="action-wrap">
                                {document?.has_file && <a className="icon-btn" aria-label={`Download ${label}`} href={`/api${path}/document/${kind}`}><Download size={17}/></a>}
                                <Button kind="outline" icon={Plus} onClick={() => { setUploadKind(kind); setReviewKind(null); }}>{document?.has_file ? 'Replace' : 'Upload'}</Button>
                                {owner && <Button kind="ghost" onClick={() => { setReviewKind(kind); setUploadKind(null); setReviewStatus(document?.has_file ? 'verified' : 'external_received'); }}>{document?.has_file ? 'Review' : 'Record receipt'}</Button>}
                            </div>
                        </div>
                    );
                })}
            </div>
            {uploadKind && <Panel><Form label="Upload document" onClose={() => setUploadKind(null)} onSave={async values => {
                const body = new FormData();
                body.append('kind', uploadKind);
                body.append('document', values.document);
                body.append('consent', '1');
                updateCache(await api<Profile>(`${path}/document`, 'POST', body));
                setUploadKind(null);
                toast.success('Document submitted');
            }}>
                <Field label={documentKinds.find(item => item.kind === uploadKind)?.label ?? 'Document'} hint="Maximum 5 MB"><input name="document" type="file" accept={uploadKind === 'photo' ? 'image/jpeg,image/png,image/webp' : 'application/pdf,image/jpeg,image/png,image/webp'} required/></Field>
                <label className="profile-consent"><input type="checkbox" required/> {owner ? 'I have the resident’s permission to store this document.' : 'I agree to share this document with the authorized property owner for tenancy records.'}</label>
            </Form></Panel>}
            {owner && reviewKind && <Panel><Form label="Save review" onClose={() => setReviewKind(null)} onSave={async values => {
                updateCache(await api<Profile>(`${path}/document/${reviewKind}`, 'PATCH', values));
                setReviewKind(null);
                toast.success('Review recorded');
            }}>
                <Field label="Status"><Select name="status" value={reviewStatus} onChange={event => setReviewStatus(event.target.value)}>
                    {profile.documents.find(item => item.kind === reviewKind)?.has_file ? <><option value="verified">Verified by owner</option><option value="rejected">Needs replacement</option></> : <option value="external_received">Received separately (not verified)</option>}
                </Select></Field>
                <Field label="Note" hint="For external submissions, record the channel or receipt date; do not paste ID numbers."><input name="note" maxLength={250} required={reviewStatus !== 'verified'}/></Field>
            </Form></Panel>}
        </div>
    );
}

export function ProfileAttention() {
    const query = useQuery({ queryKey: ['profile-attention'], queryFn: () => api<{ pending: number; overdue: number }>('/profile-attention'), refetchInterval: 60000 });
    if (!query.data?.pending) return null;
    return <div className="profile-reminder"><IdCard size={23}/><div className="profile-reminder-body"><strong>{query.data.pending} resident profiles incomplete</strong><small>{query.data.overdue} overdue · Review in Tenants</small></div><Link className="btn outline" to="/tenants?profile=incomplete">View tenants</Link></div>;
}
