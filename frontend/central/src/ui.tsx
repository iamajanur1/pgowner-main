import { useEffect, useState, type ReactNode } from 'react';
import { Building2, Moon, Sun, ChevronLeft, ChevronRight, AlertCircle, X } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
export function Brand() { return <span className="c-brand"><span className="brand-icon"><Building2 size={23}/></span><span>PG<span className="brand-accent">Manager</span><small>BY BRIGHTFORGE LABS</small></span></span>; }
export function ThemeButton() { const [dark, setDark] = useState(() => localStorage.getItem('pg-central-theme') === 'dark'); useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; localStorage.setItem('pg-central-theme', dark ? 'dark' : 'light'); }, [dark]); return <button type="button" className="icon-button" onClick={() => setDark(!dark)} aria-label={dark ? 'Use light theme' : 'Use dark theme'}>{dark ? <Sun size={19}/> : <Moon size={19}/>}</button>; }
export function ErrorNotice({ text }: {
    text: string;
}) { return text ? <div role="alert" className="error-notice"><AlertCircle size={18}/>{text}</div> : null; }
export function Field({ label, children, wide = false }: {
    label: string;
    children: ReactNode;
    wide?: boolean;
}) { return <label className={wide ? 'field wide' : 'field'}><span>{label}</span>{children}</label>; }
export function Modal({ title, children, onClose }: {
    title: string;
    children: ReactNode;
    onClose: () => void;
}) { return <Dialog.Root open onOpenChange={open => { if (!open)
    onClose(); }}><Dialog.Portal><Dialog.Overlay className="modal-overlay"/><Dialog.Content className="modal" aria-describedby={undefined}><div className="modal-head"><Dialog.Title>{title}</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close dialog"><X size={20}/></Dialog.Close></div>{children}</Dialog.Content></Dialog.Portal></Dialog.Root>; }
export function Status({ value }: {
    value: string;
}) { return <span className={`status status-${value}`}>{value.replaceAll('_', ' ')}</span>; }
export function Pager({ page, last, total, onChange }: {
    page: number;
    last: number;
    total: number;
    onChange: (n: number) => void;
}) { return <div className="pager"><span>{total} records · Page {page} of {last}</span><div><button className="icon-button" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Previous page"><ChevronLeft size={18}/></button><button className="icon-button" disabled={page >= last} onClick={() => onChange(page + 1)} aria-label="Next page"><ChevronRight size={18}/></button></div></div>; }
export function Empty({ children }: {
    children: ReactNode;
}) { return <div className="empty">{children}</div>; }
