import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Clipboard, FileText, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../api';
import { Button, Empty, ErrorState, Field, Form, Header, Loading, Modal, Panel, save } from '../../ui';
import type { Workspace } from '../../types';
import { Admission } from '../../pages';

interface Submission {
    id: number;
    name: string;
    phone: string;
    emergency_phone: string | null;
    address: string | null;
    status: string;
    tenant_id: number | null;
    accepted_name: string | null;
    accepted_at: string | null;
    agreement_text: string | null;
    has_identity: number | boolean;
    has_selfie: number | boolean;
}

export function CheckinManager({ data, refresh }: { data: Workspace; refresh: () => void }) {
    const [link, setLink] = useState('');
    const [selected, setSelected] = useState<Submission>();
    const [review, setReview] = useState<Submission>();
    const [purge, setPurge] = useState<Submission>();
    const query = useQuery({ queryKey: ['checkins'], queryFn: () => api<{ submissions: Submission[] }>('/checkins/submissions') });
    if (query.isPending) return <Loading/>;
    if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()}/>;
    return <>
        <Header eyebrow="" title="Online check-in" description="Send a one-use link and review resident details before admission."/>
        <Panel><h2>Create check-in link</h2><Form label="Create link" onSave={async values => { const result = await api<{ path: string }>('/checkins/links','POST',values); setLink(window.location.origin + result.path); }}><Field label="Agreement text (optional)" hint="An electronic acknowledgement is recorded, not a regulated digital signature. Use an approved eSign provider if required."><textarea name="agreement_text" rows={4} maxLength={20000}/></Field></Form>
            {link && <div className="notice-item"><Field label="Single-use link · expires after 48 hours"><input value={link} readOnly/></Field><Button icon={Clipboard} kind="outline" onClick={async () => { try { await navigator.clipboard.writeText(link); toast.success('Link copied'); } catch { toast.error('Copy the link manually.'); } }}>Copy link</Button></div>}
        </Panel>
        <Panel><h2>Submitted check-ins</h2>{query.data.submissions.length ? query.data.submissions.map(row => <div className="record" key={row.id}><span className="record-icon"><UserPlus size={19}/></span><div className="record-main"><b>{row.name}</b><small>{row.phone} · {row.status}</small></div><Button kind="outline" onClick={() => setReview(row)}>Review</Button>{row.status === 'pending' && <Button onClick={() => setSelected(row)}>Admit</Button>}</div>) : <Empty icon={FileText} title="No submissions" description="New check-ins appear here."/>}</Panel>
        {selected && <Admission data={data} initial={selected} refresh={() => { refresh(); void query.refetch(); }} onClose={() => setSelected(undefined)}/>}
        {review && <Modal title={review.name} description="Private resident information" onClose={() => setReview(undefined)}><div className="detail-line"><span>Mobile</span><b>{review.phone}</b></div><div className="detail-line"><span>Address</span><b>{review.address ?? '—'}</b></div><div className="detail-line"><span>Emergency contact</span><b>{review.emergency_phone ?? '—'}</b></div><div className="action-wrap">{Boolean(review.has_identity) && <a className="btn outline" href={`/api/checkins/submissions/${review.id}/document/identity`}>Download identity</a>}{Boolean(review.has_selfie) && <a className="btn outline" href={`/api/checkins/submissions/${review.id}/document/selfie`}>Download selfie</a>}</div>{review.agreement_text && <><h3>Agreement acknowledgement</h3><p className="issue-description">{review.agreement_text}</p><p>{review.accepted_name} · {review.accepted_at}</p></>}{Boolean(review.has_identity || review.has_selfie) && <Button kind="danger" onClick={() => {setPurge(review);setReview(undefined);}}>Delete ID files</Button>}</Modal>}
        {purge && <Modal title="Delete private documents?" description="Identity and selfie files will be removed. The check-in record is retained." onClose={() => setPurge(undefined)}><Form label="Delete files" onClose={() => setPurge(undefined)} onSave={() => save(`/checkins/submissions/${purge.id}/documents`,'DELETE',undefined,'Files deleted',() => void query.refetch(),() => setPurge(undefined))}/></Modal>}
    </>;
}

export function PublicCheckin({ token }: { token: string }) {
    const [submitted, setSubmitted] = useState(false);
    const query = useQuery({ queryKey: ['checkin-form', token], queryFn: () => api<{ agreement_text: string | null; business_name: string }>(`/check-in/${token}`), retry: false, refetchOnWindowFocus: false });
    if (submitted) return <div className="public-listing"><Panel><h1>Check-in submitted</h1><p>The owner will review your details and provide your login PIN when admitted.</p></Panel></div>;
    if (query.isPending) return <Loading/>;
    if (query.isError) return <div className="public-listing"><ErrorState error={query.error} retry={() => void query.refetch()}/></div>;
    return <main className="public-listing checkin-public"><Header eyebrow="" title={`Check in to ${query.data.business_name}`} description="Enter your information for the property owner to review."/><Panel><Form label="Submit check-in" onSave={async values => { const body = new FormData(); for (const [key,value] of Object.entries(values)) { if (!(value instanceof File) || value.size > 0) body.append(key,value); } await api(`/check-in/${token}`,'POST',body);setSubmitted(true); }}>
        <Field label="Full name"><input name="name" required maxLength={120}/></Field><Field label="Mobile number"><input name="phone" pattern="[6-9][0-9]{9}" maxLength={10} inputMode="numeric" required/></Field><Field label="Emergency contact"><input name="emergency_phone" maxLength={20}/></Field><Field label="Address"><textarea name="address" maxLength={1000} rows={3}/></Field>
        <Field label="Optional identity document" hint="Use a masked Aadhaar or another accepted ID. Do not upload full Aadhaar numbers unless specifically required and lawfully handled."><input name="identity" type="file" accept="application/pdf,image/jpeg,image/png,image/webp"/></Field><Field label="Optional selfie"><input name="selfie" type="file" accept="image/jpeg,image/png,image/webp"/></Field>
        {query.data.agreement_text && <><h3>Agreement text</h3><p className="issue-description agreement-text">{query.data.agreement_text}</p><Field label="Type your name to acknowledge"><input name="accepted_name" required maxLength={120}/></Field><label className="check-row"><input name="agreement_accepted" type="checkbox" value="1" required/> I have read and acknowledge these terms.</label></>}
        <label className="check-row"><input name="consent" type="checkbox" value="1" required/> I agree to the owner receiving these details and optional documents for accommodation onboarding.</label>
    </Form></Panel></main>;
}
