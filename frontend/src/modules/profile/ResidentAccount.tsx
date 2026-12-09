import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
    ArrowRight, BedDouble, BriefcaseBusiness, Camera, CheckCircle2, Clock3,
    CircleAlert, Download, FileText, IdCard, LockKeyhole, MapPin, Pencil,
    Phone, ShieldCheck, Smartphone, Upload, UserRound, UsersRound,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../api';
import type { TenantHome, User } from '../../types';
import { Button, ErrorState, Field, Form, Header, Modal, Panel } from '../../ui';
import { initials } from '../../utils';
import { InstallApp } from '../pwa/InstallApp';
import { documentKinds, statusLabels, useProfile, type Kind, type Profile } from './ResidentProfile';
import './resident-account.css';

const PROFILE_PATH = '/tenant/profile';
const sections = [
    { id: 'details', label: 'Personal details', icon: UserRound },
    { id: 'documents', label: 'Documents', icon: IdCard },
    { id: 'security', label: 'Security', icon: ShieldCheck },
] as const;
type Section = typeof sections[number]['id'];
const recommendedFields = [
    { key: 'address', label: 'Permanent address' },
    { key: 'emergency_name', label: 'Emergency contact name' },
    { key: 'emergency_phone', label: 'Emergency phone' },
    { key: 'identity', label: 'Identity proof' },
];

interface Props {
    user: User;
    stay?: TenantHome;
    pinForm: ReactNode;
}

function formatDate(value: string) {
    const date = new Date(`${value.slice(0, 10)}T00:00:00`);
    return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric',
    }).format(date);
}

function Detail({ label, value }: { label: string; value?: string | null }) {
    return (
        <div className="ra-detail">
            <dt>{label}</dt>
            <dd className={value ? '' : 'ra-missing'}>{value || 'Not provided'}</dd>
        </div>
    );
}

function PersonalDetails({ profile, onEdit }: { profile: Profile; onEdit: () => void }) {
    return <>
        <div className="ra-section-heading">
            <div><h2>Personal details</h2><p>Keep your information up to date.</p></div>
            <Button type="button" kind="outline" icon={Pencil} onClick={onEdit}>Edit</Button>
        </div>
        <dl className="ra-detail-grid ra-contact-details">
            <Detail label="Full name" value={profile.name}/>
            <Detail label="Mobile number" value={profile.phone}/>
        </dl>
        <div className="ra-detail-group">
            <h3><MapPin size={18}/> Permanent address</h3>
            <dl><Detail label="Residential address" value={profile.address}/></dl>
        </div>
        <div className="ra-detail-group">
            <h3><UsersRound size={18}/> Emergency contact</h3>
            <dl className="ra-detail-grid">
                <Detail label="Contact name" value={profile.emergency_name}/>
                <Detail label="Phone number" value={profile.emergency_phone}/>
                <Detail label="Relationship" value={profile.emergency_relation}/>
            </dl>
        </div>
        <div className="ra-detail-group">
            <h3><BriefcaseBusiness size={18}/> Work & education</h3>
            <dl className="ra-detail-grid">
                <Detail label="Occupation" value={profile.occupation}/>
                <Detail label="Workplace / institution" value={profile.institution}/>
            </dl>
        </div>
        <div className="ra-privacy"><LockKeyhole size={16}/><span>Visible to authorized property staff according to their permissions.</span></div>
    </>;
}

function Documents({ profile, onUpload }: { profile: Profile; onUpload: (kind: Kind) => void }) {
    return <>
        <div className="ra-section-heading"><div><h2>Documents</h2><p>Upload and track your submitted files.</p></div></div>
        <div className="ra-doc-list">
            {documentKinds.map(({ kind, label, recommended }) => {
                const document = profile.documents.find(item => item.kind === kind);
                const Icon = kind === 'identity' ? IdCard : kind === 'photo' ? Camera : FileText;
                return (
                    <article className="ra-doc" key={kind}>
                        <span className="ra-icon-tile"><Icon size={22}/></span>
                        <div className="ra-doc-info">
                            <h3>{label}</h3>
                            <small>{recommended ? 'Recommended' : 'Optional'}</small>
                            <span className={`ra-doc-status ${document?.status || 'missing'}`}>
                                {document ? statusLabels[document.status] : 'Not submitted'}
                            </span>
                            {document?.note && <p>{document.note}</p>}
                        </div>
                        <div className="ra-doc-actions">
                            {document?.has_file && <a className="ra-download" aria-label={`Download ${label}`} href={`/api${PROFILE_PATH}/document/${kind}`}><Download size={18}/></a>}
                            <Button type="button" kind="outline" icon={Upload} onClick={() => onUpload(kind)}>{document?.has_file ? 'Replace' : 'Upload'}</Button>
                        </div>
                    </article>
                );
            })}
        </div>
        <div className="ra-privacy"><ShieldCheck size={18}/><span>Use masked Aadhaar or another accepted ID. Documents are private and reviewed by the owner.</span></div>
    </>;
}

function Security({ pinForm }: { pinForm: ReactNode }) {
    const [changingPin, setChangingPin] = useState(false);
    return <>
        <div className="ra-section-heading"><div><h2>Security</h2><p>Manage sign-in and app access.</p></div></div>
        <div className="ra-security-row">
            <span className="ra-icon-tile"><LockKeyhole size={22}/></span>
            <div><h3>Sign-in PIN</h3><p>Change your four-digit PIN.</p></div>
            <Button type="button" kind="outline" onClick={() => setChangingPin(value => !value)}>{changingPin ? 'Cancel' : 'Change PIN'}</Button>
        </div>
        {changingPin && <div className="ra-pin-form">{pinForm}</div>}
        <div className="ra-security-row ra-install-row">
            <span className="ra-icon-tile"><Smartphone size={22}/></span>
            <div><h3>App access</h3><p>Use PG Manager from your home screen.</p></div>
        </div>
        <div className="ra-install-action"><InstallApp/></div>
    </>;
}

export function ResidentAccount({ user, stay, pinForm }: Props) {
    const query = useProfile();
    const client = useQueryClient();
    const [section, setSection] = useState<Section>('details');
    const [editing, setEditing] = useState(false);
    const [uploadKind, setUploadKind] = useState<Kind | null>(null);

    function updateProfile(profile: Profile) {
        client.setQueryData(['resident-profile', PROFILE_PATH], profile);
        void client.invalidateQueries({ queryKey: ['profile-attention'] });
        void client.invalidateQueries({ queryKey: ['workspace'] });
        void client.invalidateQueries({ queryKey: ['tenant-home'] });
    }

    async function saveDetails(values: Record<string, FormDataEntryValue>) {
        updateProfile(await api<Profile>(PROFILE_PATH, 'PUT', values));
        setEditing(false);
        toast.success('Profile details saved');
    }

    async function uploadDocument(values: Record<string, FormDataEntryValue>) {
        if (!uploadKind) return;
        const file = values.document;
        if (!(file instanceof File) || file.size === 0) throw new Error('Choose a document first.');
        if (file.size > 5 * 1024 * 1024) throw new Error('Choose a file no larger than 5 MB.');
        const body = new FormData();
        body.append('kind', uploadKind);
        body.append('document', file);
        body.append('consent', '1');
        updateProfile(await api<Profile>(`${PROFILE_PATH}/document`, 'POST', body));
        setUploadKind(null);
        toast.success('Document submitted for review');
    }

    if (query.isPending) return <div role="status" aria-busy="true">
        <Header eyebrow="" title="My account" description="Manage your resident profile."/>
        <div className="skeleton ra-skeleton"/><span className="sr-only">Loading account</span>
    </div>;
    if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()}/>;
    const profile = query.data;
    const missing = recommendedFields.filter(field => profile.missing.includes(field.key));
    const complete = recommendedFields.length - missing.length;
    const percent = complete * 25;
    const uploadLabel = documentKinds.find(item => item.kind === uploadKind)?.label;

    function continueProfile() {
        if (missing.some(field => field.key !== 'identity')) {
            setSection('details');
            setEditing(true);
        } else {
            setSection('documents');
            setUploadKind('identity');
        }
    }

    return (
        <div className="resident-account-page">
            <Header eyebrow="" title="My account" description="Personal information, documents and security."/>
            <div className="ra-layout">
                <aside className="ra-summary" aria-label="Profile summary">
                    <Panel className="ra-identity">
                        <div className="ra-identity-top">
                            <div className="ra-avatar-wrap">
                                <span className="ra-avatar">{initials(profile.name || user.name)}</span>
                            </div>
                            <span className="ra-resident-tag"><UserRound size={13}/> Resident</span>
                        </div>
                        <h2>{profile.name || user.name}</h2>
                        <p className="ra-phone"><Phone size={14}/>{profile.phone || user.phone || 'No mobile number'}</p>
                        <div className="ra-room">
                            <span className="ra-icon-tile"><BedDouble size={19}/></span>
                            <div>
                                <span className="ra-caption">Current stay</span>
                                <strong>{stay?.bed ? `Room ${stay.bed.room} · ${stay.bed.name}` : stay ? 'No active room' : 'Room information unavailable'}</strong>
                                {stay?.bed && <small>{stay.bed.building} / {stay.bed.floor}</small>}
                            </div>
                        </div>
                        {stay?.tenancy?.started_on && <div className="ra-member-since"><span>Check-in date</span><strong>{formatDate(stay.tenancy.started_on)}</strong></div>}
                    </Panel>
                    <Panel className="ra-progress-card">
                        <div className="ra-progress-heading">
                            <div><h2>Profile completion</h2><p>{complete} of 4 recommended details</p></div>
                            <span className="ra-progress-ring" style={{ background: `conic-gradient(var(--ra-accent) ${percent}%, var(--soft) 0)` }}><span>{percent}%</span></span>
                        </div>
                        <div className="ra-checklist">
                            {recommendedFields.map(field => {
                                const done = !profile.missing.includes(field.key);
                                return <div key={field.key} className={done ? 'ra-check-done' : 'ra-check-missing'}>
                                    {done ? <CheckCircle2 size={17}/> : <CircleAlert size={17}/>}
                                    <span>{field.label}</span>
                                </div>;
                            })}
                        </div>
                        {missing.length > 0 ? <>
                            <div className={`ra-deadline ${profile.overdue ? 'ra-overdue' : ''}`}><Clock3 size={15}/>{profile.overdue ? 'Overdue since' : 'Please submit by'} {formatDate(profile.due_on)}</div>
                            <Button type="button" kind="outline" className="ra-continue" onClick={continueProfile}>Complete details <ArrowRight size={16}/></Button>
                            <p className="ra-footnote">Complete later or submit directly to your owner. Portal access remains available.</p>
                        </> : <p className="ra-footnote">All recommended details received. Verification is shown separately.</p>}
                    </Panel>
                </aside>
                <Panel className="ra-content">
                    <nav className="ra-tabs" aria-label="Account sections">
                        {sections.map(item => <button key={item.id} type="button" aria-current={section === item.id ? 'page' : undefined} className={section === item.id ? 'ra-tab active' : 'ra-tab'} onClick={() => setSection(item.id)}>
                            <item.icon size={18}/><span>{item.label}</span>
                        </button>)}
                    </nav>
                    <div className="ra-tab-content" key={section}>
                        {section === 'details' && <PersonalDetails profile={profile} onEdit={() => setEditing(true)}/>}
                        {section === 'documents' && <Documents profile={profile} onUpload={setUploadKind}/>}
                        {section === 'security' && <Security pinForm={pinForm}/>}
                    </div>
                </Panel>
            </div>
            {editing && <Modal title="Edit personal details" description="Recommended details are helpful in emergencies. You may save a partial profile." onClose={() => setEditing(false)}>
                <Form label="Save details" onClose={() => setEditing(false)} onSave={saveDetails}>
                    <Field label="Permanent address · Recommended"><textarea name="address" rows={3} maxLength={1000} defaultValue={profile.address ?? ''}/></Field>
                    <div className="form-grid">
                        <Field label="Emergency contact · Recommended"><input name="emergency_name" maxLength={120} defaultValue={profile.emergency_name ?? ''}/></Field>
                        <Field label="Emergency phone · Recommended"><input name="emergency_phone" type="tel" maxLength={20} defaultValue={profile.emergency_phone ?? ''}/></Field>
                        <Field label="Relationship"><input name="emergency_relation" maxLength={60} defaultValue={profile.emergency_relation ?? ''}/></Field>
                        <Field label="Occupation"><input name="occupation" maxLength={120} defaultValue={profile.occupation ?? ''}/></Field>
                        <Field label="Workplace / institution"><input name="institution" maxLength={160} defaultValue={profile.institution ?? ''}/></Field>
                    </div>
                </Form>
            </Modal>}
            {uploadKind && <Modal title={`Upload ${uploadLabel ?? 'document'}`} description="Your file will be shared privately with your property owner for review." onClose={() => setUploadKind(null)}>
                <Form label="Submit document" onClose={() => setUploadKind(null)} onSave={uploadDocument}>
                    <Field label={uploadLabel ?? 'Document'} hint="Maximum 5 MB"><input name="document" type="file" required accept={uploadKind === 'photo' ? 'image/jpeg,image/png,image/webp' : 'application/pdf,image/jpeg,image/png,image/webp'}/></Field>
                    <label className="profile-consent"><input type="checkbox" required/> I agree to share this document with the authorized property owner for tenancy records.</label>
                </Form>
            </Modal>}
        </div>
    );
}
