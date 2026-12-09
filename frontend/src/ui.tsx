import React,{useEffect,useState} from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {ArrowUpRight,Building2,Check,ChevronDown,LoaderCircle,Plus,Search,X} from 'lucide-react';
import type {LucideIcon} from 'lucide-react';
import {motion,useReducedMotion} from 'framer-motion';
import {toast} from 'sonner';
import {api} from './api';
import type {Settings} from './types';
export function Brand({settings,compact=false}:{settings?:Partial<Settings>;compact?:boolean}){return <div className="brand"><div className="brand-mark">{settings?.logo_path?<img src={settings.logo_path} alt=""/>:<Building2 size={23} strokeWidth={2.2}/>}</div>{!compact&&<div><strong>{settings?.name||'PG Manager'}</strong><small>PROPERTY WORKSPACE</small></div>}</div>}
export function Button({children,icon:Icon,kind='primary',className='',...props}:React.ButtonHTMLAttributes<HTMLButtonElement>&{icon?:LucideIcon;kind?:'primary'|'outline'|'ghost'|'danger'}){return <button className={`btn ${kind} ${className}`} {...props}>{Icon&&<Icon size={17}/>} {children}</button>}
export function Header({eyebrow,title,description,action}:{eyebrow:string;title:string;description:string;action?:React.ReactNode}){return <header className="page-heading"><div>{eyebrow && <div className="eyebrow"><span/> {eyebrow}</div>}<h1>{title}</h1><p>{description}</p></div>{action}</header>}
export function Panel({children,className=''}:{children:React.ReactNode;className?:string}){return <section className={`panel ${className}`}>{children}</section>}
export function Empty({icon:Icon=Building2,title,description,action}:{icon?:LucideIcon;title:string;description:string;action?:React.ReactNode}){return <div className="empty"><div className="empty-icon"><Icon size={28}/></div><h3>{title}</h3><p>{description}</p>{action}</div>}
export function Loading(){return <div className="skeleton-wrap" aria-label="Loading" aria-busy="true"><div className="skeleton sk-title"/><div className="metrics">{[1,2,3,4].map(i=><div key={i} className="skeleton sk-card"/>)}</div><div className="skeleton sk-large"/></div>}
export function ErrorState({error,retry}:{error:unknown;retry:()=>void}){return <Panel><Empty title="Could not load" description={error instanceof Error?error.message:'Check your connection.'} action={<Button kind="outline" onClick={retry}>Try again</Button>}/></Panel>}
export function SearchBox({value,onChange,placeholder='Search…'}:{value:string;onChange:(v:string)=>void;placeholder?:string}){return <label className="search"><Search size={18}/><input aria-label={placeholder} placeholder={placeholder} value={value} onChange={e=>onChange(e.target.value)}/>{value&&<button type="button" className="icon-btn" aria-label="Clear search" onClick={()=>onChange('')}><X size={15}/></button>}</label>}
export function Field({label,children,hint}:{label:string;children:React.ReactNode;hint?:string}){return <label className="field"><span>{label}</span>{children}{hint&&<small>{hint}</small>}</label>}
export function Select({children,...props}:React.SelectHTMLAttributes<HTMLSelectElement>){return <div className="select-wrap"><select {...props}>{children}</select><ChevronDown size={16}/></div>}
export function Modal({title,description,children,onClose}:{title:string;description:string;children:React.ReactNode;onClose:()=>void}){return <Dialog.Root open onOpenChange={v=>{if(!v)onClose()}}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog"><div className="dialog-heading"><div><Dialog.Title>{title}</Dialog.Title><Dialog.Description>{description}</Dialog.Description></div><Dialog.Close className="icon-btn" aria-label="Close"><X size={22}/></Dialog.Close></div>{children}</Dialog.Content></Dialog.Portal></Dialog.Root>}
interface FormProps {
    children?: React.ReactNode;
    onSave: (data: Record<string, FormDataEntryValue>) => Promise<void>;
    onClose?: () => void;
    label?: string;
}

export function Form({ children, onSave, onClose, label = 'Save changes' }: FormProps) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    async function submit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
        const values = Object.fromEntries(new FormData(event.currentTarget));
        setBusy(true);
        setError('');
        try {
            await onSave(values);
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'Could not save.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <form className="form" onSubmit={submit}>
            {children}
            {error && <div role="alert" className="form-error">{error}</div>}
            <div className="form-actions">
                {onClose && <Button kind="outline" type="button" onClick={onClose} disabled={busy}>Cancel</Button>}
                <Button type="submit" icon={busy ? LoaderCircle : Check} disabled={busy}>{busy ? 'Saving…' : label}</Button>
            </div>
        </form>
    );
}

export function AnimatedPage({children}:{children:React.ReactNode}){const reduced=useReducedMotion();return <motion.div initial={reduced?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:reduced?0:.22,ease:'easeOut'}} className="page">{children}</motion.div>}
export async function save(path:string,method:string,data:unknown,success:string,refresh:()=>void,close?:()=>void){await api(path,method,data);toast.success(success);refresh();close?.();}
export function Metric({icon:Icon,label,value,detail,tone='teal'}:{icon:LucideIcon;label:string;value:string|number;detail:string;tone?:string}){return <Panel className="metric"><div className="metric-top"><span className={`metric-icon ${tone}`}><Icon size={21}/></span><ArrowUpRight size={16} className="metric-arrow"/></div><p>{label}</p><strong>{value}</strong><small>{detail}</small></Panel>}
export function AddButton({children,onClick}:{children:React.ReactNode;onClick:()=>void}){return <Button icon={Plus} onClick={onClick}>{children}</Button>}
export function useTheme(){const [theme,setTheme]=useState(()=>localStorage.getItem('pg-theme')==='dark'?'dark':'light');useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('pg-theme',theme)},[theme]);return {theme,toggle:()=>setTheme(t=>t==='dark'?'light':'dark')};}
