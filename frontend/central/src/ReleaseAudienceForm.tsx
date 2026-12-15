import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building2, Check, FlaskConical, Globe, Lock, Search, UsersRound } from 'lucide-react';
import { admin, message } from './api';
import { ErrorNotice, Modal } from './ui';

export type Scope = 'all' | 'selected' | 'exclusive' | 'pilot';
type Recipient = { code: string; name: string; version: string | null };
type Audience = { signed: string[]; effective: string[]; active_count: number; compatible_count: number; unknown_count: number; clients: {data:Recipient[]; current_page:number;last_page:number;total:number} };
interface Props {
    release: {id:number;title:string;version:string;from_version:string;category:string;audience:string;distribution_scope?:string|null};
    onClose:()=>void; onPublished:()=>void;
}
const choices = [
    {id:'all', title:'All businesses', icon:Globe, detail:'Every compatible active installation'},
    {id:'selected', title:'Selected businesses', icon:UsersRound, detail:'Choose two or more businesses'},
    {id:'exclusive', title:'Exclusive update', icon:Building2, detail:'Choose one business'},
    {id:'pilot', title:'Pilot release', icon:FlaskConical, detail:'Test with selected businesses first'},
] as const;
export function ReleaseAudienceForm({release:r,onClose,onPublished}:Props) {
    const original:string[]=JSON.parse(r.audience);
    const [scope,setScope]=useState<Scope>(()=>{
        const saved=r.distribution_scope;
        if(saved==='all'||saved==='selected'||saved==='exclusive'||saved==='pilot')return saved;
        return r.category==='pilot'?'pilot':original[0]==='*'?'all':original.length===1?'exclusive':'selected';
    });
    const [selected,setSelected]=useState<string[]>(original[0]!=='*'?original:[]);
    const [known,setKnown]=useState<Record<string,Recipient>>({});
    const [search,setSearch]=useState('');const [term,setTerm]=useState('');const [page,setPage]=useState(1);
    const [busy,setBusy]=useState(false);const [error,setError]=useState('');
    useEffect(()=>{const id=window.setTimeout(()=>{setTerm(search);setPage(1);},250);return()=>window.clearTimeout(id);},[search]);
    const query=useQuery({queryKey:['release-audience',r.id,term,page],queryFn:()=>admin<Audience>(`/updates/release/${r.id}/audience?q=${encodeURIComponent(term)}&page=${page}`)});
    const data=query.data;
    useEffect(()=>{if(data)setKnown(old=>({...old,...Object.fromEntries(data.clients.data.map(c=>[c.code,c]))}));},[data]);
    const broad=data?.signed[0]==='*';const bases=r.from_version.split(',');
    const compatible=selected.filter(c=>known[c]?.version&&bases.includes(known[c].version!)).length;
    const valid=!!data&&(scope==='all'?broad:scope==='exclusive'?selected.length===1:scope==='selected'?selected.length>=2:selected.length>=1&&!broad);
    function choose(next:Scope){setScope(next);setError('');if(next==='exclusive')setSelected(old=>old.slice(0,1));}
    function toggle(code:string){setSelected(old=>scope==='exclusive'?[code]:old.includes(code)?old.filter(c=>c!==code):[...old,code]);}
    async function publish(){if(!valid||busy)return;setBusy(true);setError('');try{await admin(`/updates/release/${r.id}/status`,'POST',{status:'published',scope,recipients:scope==='all'?[]:selected});onPublished();}catch(e){setError(message(e));}finally{setBusy(false);}}
    return <Modal title="Publish software update" onClose={()=>!busy&&onClose()}><div className="pg4-form pg42-dialog">
        <div className="pg42-release-summary"><span className="pg4-icon"><Lock size={22}/></span><div><h3>{r.title}</h3><p>v{r.from_version} → v{r.version} · Verified package</p></div></div>
        <h3>Release audience</h3>
        {query.isPending&&<p>Loading eligible businesses…</p>}
        <ErrorNotice text={query.isError?message(query.error):error}/>
        {data&&<><div className="pg42-options" role="group" aria-label="Release audience">{choices.map(({id,title,icon:Icon,detail})=>{
            const disabled=(id==='all'&&!broad)||(id==='pilot'&&broad)||(r.category==='pilot'&&id!=='pilot');
            return <button key={id} type="button" disabled={disabled||busy} aria-pressed={scope===id} className={`pg42-choice ${scope===id?'chosen':''}`} onClick={()=>choose(id)}><Icon size={21}/><div><strong>{title}</strong><p>{detail}</p></div>{scope===id&&<Check size={17}/>}</button>;
        })}</div>
        {!broad&&<p className="pg42-hint"><Lock size={15}/> Only businesses authorized by the signature can be selected.</p>}
        {broad&&<p className="pg42-hint"><Lock size={15}/> General-purpose package. For a private pilot or confidential customization, sign for specific business codes.</p>}
        {scope!=='all'&&<><div className="pg42-inline"><h3>Choose businesses</h3><span>{selected.length} selected</span></div><label className="pg42-search"><Search size={18}/><input aria-label="Search eligible businesses" placeholder="Search business name or code" value={search} onChange={e=>setSearch(e.target.value)}/></label>
            <div className="pg42-recipients">{data.clients.data.map(c=><label className="pg42-recipient" key={c.code}><input type={scope==='exclusive'?'radio':'checkbox'} name="release-recipient" checked={selected.includes(c.code)} onChange={()=>toggle(c.code)} disabled={busy}/><div><strong>{c.name}</strong><p>{c.code}{c.version?` · v${c.version}`:''}</p></div><span className={c.version&&bases.includes(c.version)?'pg42-green':'pg42-muted'}>{!c.version?'Not reported':bases.includes(c.version)?'Compatible':'Other version'}</span></label>)}{!data.clients.data.length&&<p className="pg42-empty">No matching active businesses.</p>}</div>
            {data.clients.last_page>1&&<div className="pg4-actions"><button type="button" className="button secondary" disabled={page===1||busy} onClick={()=>setPage(v=>v-1)}>Previous</button><span>{page} / {data.clients.last_page}</span><button type="button" className="button secondary" disabled={page>=data.clients.last_page||busy} onClick={()=>setPage(v=>v+1)}>Next</button></div>}
            {!!selected.length&&<div className="pg42-chips">{selected.map(code=><button key={code} type="button" disabled={busy} onClick={()=>setSelected(old=>old.filter(c=>c!==code))} aria-label={`Remove ${known[code]?.name??code}`}>{known[code]?.name??code} ×</button>)}</div>}
        </>}
        <div className="pg42-count"><div><strong>{scope==='all'?data.active_count:selected.length}</strong><span> Target businesses</span></div><p>{scope==='all'?data.compatible_count:compatible} confirmed compatible by last reported version. Others must reach a supported version before receiving the update.</p></div>
        <div className="pg4-actions pg42-submit"><button className="button secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="button primary" disabled={!valid||busy} onClick={()=>void publish()}>{busy?'Publishing…':'Publish release'} <ArrowRight size={17}/></button></div></>}
    </div></Modal>;
}
