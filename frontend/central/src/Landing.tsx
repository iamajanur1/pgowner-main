import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
    ArrowDown, ArrowRight, ArrowUpRight, BedDouble, Building2, Check, ChevronDown,
    CircleCheck, ClipboardList, Globe, Headphones, KeyRound, LayoutDashboard, Menu,
    MessageSquare, ReceiptText, Search, ShieldCheck, Smartphone, UsersRound, Utensils,
    Wallet, X,
} from 'lucide-react';
import { pub, message } from './api';
import { ErrorNotice, Field, ThemeButton } from './ui';
import './landing-v3.css';

const desktopImage = new URL('./landing-assets/owner-desktop.webp', import.meta.url).href;
const mobileImage = new URL('./landing-assets/owner-mobile.webp', import.meta.url).href;
const propertyImage = new URL('./landing-assets/property.svg', import.meta.url).href;
const links = [ ['#features', 'Features'], ['#experience', 'How it works'], ['#pricing', 'Pricing'], ['#find', 'Find my PG'] ];

const trustItems = [
    { icon: ShieldCheck, text: 'Separate database' },
    { icon: Globe, text: 'Your own subdomain' },
    { icon: Smartphone, text: 'Installable web app' },
    { icon: Headphones, text: 'Product support' },
];

const features = [
    { icon: BedDouble, title: 'Rooms & occupancy', body: 'Know which beds are occupied, vacant or reserved. Manage buildings, floors and rooms in one workspace.' },
    { icon: Wallet, title: 'Rent & security deposits', body: 'Generate monthly bills, record cash or direct UPI payments, verify submissions and issue receipts.' },
    { icon: UsersRound, title: 'Resident management', body: 'Handle move-ins, resident records, documents and move-out settlements without juggling registers.' },
    { icon: Utensils, title: 'Food & kitchen', body: 'Plan weekly menus, see meal-skip preferences and prepare the right number of plates.' },
    { icon: MessageSquare, title: 'Complaints & notices', body: 'Track maintenance requests, resolve issues and communicate important updates.' },
    { icon: ClipboardList, title: 'Expenses & reports', body: 'Record operating expenses, review collections and export useful records.' },
];
const audiences = [
    { title: 'Owner', icon: LayoutDashboard, label: 'Run the business', text: 'Review occupancy, collections and expenses. Manage properties, verify payments and oversee your team.', tasks: ['Rent and deposit oversight', 'Properties and bed availability', 'Business settings and reports'] },
    { title: 'Manager', icon: ClipboardList, label: 'Keep the day moving', text: 'Handle everyday property operations using the permissions assigned by the owner.', tasks: ['Resident check-ins', 'Complaints and notices', 'Kitchen and room management'] },
    { title: 'Resident', icon: Smartphone, label: 'Manage your stay', text: 'A mobile-friendly workspace for everyday needs, from rent to food and support.', tasks: ['Bills, payments and receipts', 'Meal menus and preferences', 'Complaints and personal profile'] },
];
const faqs = [
    ['Do I need my own domain?', 'No. Your property can use its own subdomain under the PG Owner product domain. You purchase compatible hosting separately.'],
    ['Is my data shared with other properties?', 'Each client installation uses its own database and hosting. The central service maintains business registration and software support records.'],
    ['How are rent payments verified?', 'Residents can use direct UPI or pay cash. The owner verifies that funds have actually been received before confirming a payment and issuing a receipt. No payment gateway is required for this workflow.'],
    ['Do I have to collect a security deposit?', 'No. Security deposits are optional. If you collect one, it is tracked separately from monthly rent.'],
    ['Do residents need an app store?', 'No. On supported devices and browsers, the secure web application can be installed directly as a progressive web app.'],
    ['How much does PG Owner cost?', 'Pricing depends on the setup and customization you need. Request a quote; your hosting is purchased separately.'],
];

function Brand() {
    return <span className="po-brand"><span className="po-logo"><Building2 size={23} strokeWidth={1.8}/></span><span>PG<span>Owner</span><small>BY BRIGHTFORGE LABS</small></span></span>;
}

// The observer is enhancement-only: content remains visible without JavaScript animation.
function useReveals() {
    const root = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const node = root.current;
        if (!node || typeof IntersectionObserver === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const items = Array.from(node.querySelectorAll<HTMLElement>('[data-reveal]'));
        const observer = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.remove('po-await');
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.08 });
        items.forEach(item => {
            if (item.getBoundingClientRect().top > window.innerHeight) {
                item.classList.add('po-await');
                observer.observe(item);
            }
        });
        return () => { observer.disconnect(); items.forEach(item => item.classList.remove('po-await')); };
    }, []);
    return root;
}

function SectionIntro({ label, title, children }: { label: string; title: string; children?: ReactNode }) {
    return <div className="po-section-intro" data-reveal><span className="po-kicker">{label}</span><h2>{title}</h2>{children && <p>{children}</p>}</div>;
}

function ProductShowcase() {
    return <div className="po-showcase">
        <svg className="po-contours" viewBox="0 0 1000 540" fill="none" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map(i => <rect key={i} x={30 + i * 34} y={15 + i * 27} width={940 - i * 68} height={510 - i * 54} rx={100 - i * 10} stroke="currentColor" strokeWidth="1" transform={`rotate(-12 500 270)`}/>)}
        </svg>
        <div className="po-device-desktop">
            <div className="po-browser"><span className="po-window-dots"><i/><i/><i/></span><span><ShieldCheck size={13}/> PG Owner / Rent & payments</span><span>Desktop</span></div>
            <img src={desktopImage} width={1353} height={720} alt="PG Owner demo desktop rent and payments dashboard with billing totals and resident invoices" fetchPriority="high"/>
        </div>
        <div className="po-device-phone">
            <div className="po-phone-camera"/>
            <img src={mobileImage} width={540} height={1170} alt="PG Owner demo mobile rent and payments screen with resident cards"/>
        </div>
        <div className="po-device-note"><CircleCheck size={17}/><div><strong>Rent. Residents. Rooms.</strong><small>One connected workspace</small></div></div>
        <span className="po-sample">Actual demo screens · sample data</span>
    </div>;
}

function Experience() {
    const [active, setActive] = useState(0);
    const selected = audiences[active];
    const Icon = selected.icon;
    return <section className="po-section po-experience" id="experience">
        <div className="po-wrap">
            <SectionIntro label="Made for the whole property" title="The right tools, for the right people.">A dedicated experience for every role, with access appropriate to their responsibilities.</SectionIntro>
            <div className="po-role-layout" data-reveal>
                <div className="po-role-selector" aria-label="Explore roles">
                    {audiences.map((role, index) => <button key={role.title} type="button" aria-pressed={active === index} className={active === index ? 'is-active' : ''} onClick={() => setActive(index)}><role.icon size={23}/><span><strong>{role.title}</strong><small>{role.label}</small></span><ArrowRight size={18}/></button>)}
                </div>
                <article className="po-role-detail" key={selected.title}>
                    <div><span className="po-role-number">0{active + 1} / 03</span><h3>{selected.label}.</h3><p>{selected.text}</p><ul>{selected.tasks.map(task => <li key={task}><Check size={18}/>{task}</li>)}</ul></div>
                    <div className="po-role-art" aria-hidden="true"><div className="po-role-orbit"/><Icon size={72} strokeWidth={1.1}/><span>{selected.title} workspace</span></div>
                </article>
            </div>
        </div>
    </section>;
}

export default function Landing() {
    const root = useReveals();
    const settings = useQuery({ queryKey: ['public-settings'], queryFn: () => pub<{ demo_url: string | null }>('/settings') });
    const [menu, setMenu] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [sent, setSent] = useState('');
    const [code, setCode] = useState('');
    const [found, setFound] = useState<{ name: string; url: string } | null>(null);
    const [findError, setFindError] = useState('');
    const [finding, setFinding] = useState(false);

    useEffect(() => {
        document.title = 'PG Owner — PG & Hostel Management Software | BrightForge Labs';
    }, []);
    useEffect(() => {
        if (!menu) return;
        const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(false); };
        window.addEventListener('keydown', close);
        return () => window.removeEventListener('keydown', close);
    }, [menu]);

    async function enquire(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
        const form = event.currentTarget;
        const data = Object.fromEntries(new FormData(form));
        setError(''); setSent('');
        if (!String(data.email ?? '').trim() && !String(data.phone ?? '').trim()) {
            setError('Please provide an email address or phone number.'); return;
        }
        setBusy(true);
        try {
            const response = await pub<{ message: string }>('/enquiries', 'POST', { ...data, consent: data.consent === 'on' });
            setSent(response.message); form.reset();
        } catch (err) { setError(message(err)); }
        finally { setBusy(false); }
    }

    async function find(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (finding) return;
        setFinding(true); setFindError(''); setFound(null);
        try { setFound(await pub<{ name: string; url: string }>('/find', 'POST', { code: code.trim().toUpperCase() })); }
        catch (err) { setFindError(message(err)); }
        finally { setFinding(false); }
    }

    const demoUrl = settings.data?.demo_url;
    return <div className="po-site" ref={root}>
        <a className="po-skip" href="#top">Skip to content</a>
        <header className="po-nav">
            <div className="po-wrap po-nav-inner">
                <a href="#top" aria-label="PG Owner home" onClick={() => setMenu(false)}><Brand/></a>
                <nav id="po-navigation" className={`po-nav-links${menu ? ' is-open' : ''}`} aria-label="Main navigation">
                    {links.map(([href, text]) => <a key={href} href={href} onClick={() => setMenu(false)}>{text}</a>)}
                    <a className="po-btn po-primary po-mobile-cta" href="#contact" onClick={() => setMenu(false)}>Request a demo <ArrowUpRight size={16}/></a>
                </nav>
                <div className="po-nav-actions"><ThemeButton/><a className="po-btn po-primary po-desktop-cta" href="#contact">Request a demo <ArrowUpRight size={16}/></a><button type="button" className="po-menu" aria-label={menu ? 'Close menu' : 'Open menu'} aria-expanded={menu} aria-controls="po-navigation" onClick={() => setMenu(!menu)}>{menu ? <X/> : <Menu/>}</button></div>
            </div>
        </header>
        <main id="top">
            <section className="po-hero po-wrap">
                <div className="po-hero-copy">
                    <span className="po-kicker"><span className="po-dot"/> Software for PGs & hostels</span>
                    <h1>Run your PG.<br/><em>Not your paperwork.</em></h1>
                    <p>Manage rooms, residents, rent and everyday operations in one simple workspace. Built for independent PG and hostel owners.</p>
                    <div className="po-actions"><a className="po-btn po-primary" href="#contact">Request a demo <ArrowRight size={20}/></a><a className="po-btn po-secondary" href={demoUrl || '#features'}>{demoUrl ? 'Explore live demo' : 'Explore the product'} {demoUrl ? <ArrowUpRight size={19}/> : <ArrowDown size={19}/>}</a></div>
                    <div className="po-hero-points"><span><Check size={16}/> Independent hosting</span><span><Check size={16}/> Direct UPI & cash</span><span><Check size={16}/> Mobile-ready</span></div>
                </div>
                <ProductShowcase/>
            </section>
            <div className="po-trust"><div className="po-wrap">{trustItems.map(({ icon: Icon, text }) => <span key={text}><Icon size={22} strokeWidth={1.7}/>{text}</span>)}</div></div>
            <section id="features" className="po-wrap po-section">
                <SectionIntro label="The operations workspace" title="Everything you manage, brought together.">From the first check-in to the final settlement, keep daily work organized without adding more complexity.</SectionIntro>
                <div className="po-feature-grid">{features.map(({ icon: Icon, title, body }, i) => <article className="po-feature" key={title} data-reveal><div className="po-feature-top"><Icon size={27} strokeWidth={1.65}/><span>0{i + 1}</span></div><h3>{title}</h3><p>{body}</p></article>)}</div>
                <div className="po-payment-strip" data-reveal><div className="po-payment-copy"><span className="po-kicker">A simpler way to collect</span><h3>Rent goes directly to you.</h3><p>Share your UPI payment details or receive cash. Review the payment, confirm it and keep a clear receipt history.</p></div><div className="po-payment-flow" aria-label="Payment workflow"><span><Smartphone size={26}/><b>Resident pays</b></span><ArrowRight size={20}/><span><ShieldCheck size={26}/><b>Owner verifies</b></span><ArrowRight size={20}/><span><ReceiptText size={26}/><b>Receipt issued</b></span></div></div>
            </section>
            <Experience/>
            <section className="po-wrap po-section po-ownership" id="pricing">
                <div data-reveal><span className="po-kicker">Independent by design</span><h2>Your property.<br/>Your data.</h2><p>Each property has its own installation and database. You control your hosting, and we help you set up a branded workspace.</p><div className="po-property-art"><img src={propertyImage} width={440} height={300} alt="Architectural line illustration of an independent multi-floor PG property" loading="lazy"/></div></div>
                <article className="po-quote" data-reveal><span className="po-kicker">Setup & support</span><h3>A package built around your property.</h3><p>Request a tailored quote based on your needs. Hosting is purchased separately; maintenance and customization can be discussed.</p><ul>{['Owner, manager and resident workspaces', 'Independent hosting and database', 'Branded subdomain and setup assistance', 'Optional ongoing maintenance'].map(item => <li key={item}><Check size={19}/>{item}</li>)}</ul><a href="#contact" className="po-btn po-primary">Get a quote <ArrowRight size={19}/></a></article>
            </section>
            <section className="po-find" id="find"><div className="po-wrap po-find-inner"><div data-reveal><span className="po-kicker"><KeyRound size={16}/> Already using PG Owner?</span><h2>Find your PG portal.</h2><p>Enter the business code shared by your PG owner to open your property's login.</p></div><form onSubmit={find} className="po-find-form" data-reveal><Field label="Business code"><input required maxLength={24} placeholder="PG-XXXXXXXXXX" value={code} onChange={event => { setCode(event.target.value.toUpperCase()); setFound(null); setFindError(''); }}/></Field><button className="po-btn po-primary" disabled={finding}>{finding ? 'Searching…' : 'Find my PG'} <Search size={18}/></button><ErrorNotice text={findError}/>{found && <a className="po-found" href={found.url}>{found.name} · Open login <ArrowUpRight size={18}/></a>}</form></div></section>
            <section className="po-wrap po-section po-faq" id="faq"><SectionIntro label="Before you get started" title="A few common questions."/><div data-reveal>{faqs.map(([question, answer]) => <details key={question}><summary>{question}<ChevronDown size={19}/></summary><p>{answer}</p></details>)}</div></section>
            <section className="po-contact" id="contact"><div className="po-wrap po-section po-contact-inner"><div data-reveal><span className="po-kicker">Let's talk about your property</span><h2>Make your next<br/>move a simple one.</h2><p>Tell us about your PG, number of beds and what you need. We can walk you through the product and discuss a suitable setup.</p><div className="po-contact-brand"><Headphones size={28}/><div><strong>BrightForge Labs</strong><small>Product enquiries & implementation</small></div></div></div><form className="po-form" onSubmit={enquire} data-reveal><h3>Request a demo or quote</h3><p>Leave at least one contact method.</p><div className="po-form-grid"><Field label="Your name *"><input name="name" required maxLength={120} autoComplete="name"/></Field><Field label="PG / business name *"><input name="business" required maxLength={150} autoComplete="organization"/></Field><Field label="Email"><input name="email" type="email" maxLength={255} autoComplete="email"/></Field><Field label="Phone"><input name="phone" type="tel" maxLength={30} autoComplete="tel"/></Field><Field label="City" wide><input name="city" maxLength={120} autoComplete="address-level2"/></Field><Field label="Your requirements *" wide><textarea name="message" required rows={4} maxLength={2000} placeholder="Number of beds, preferred demo, requirements…"/></Field></div><div className="po-trap" aria-hidden="true"><input name="website" tabIndex={-1} autoComplete="off"/></div><label className="po-consent"><input type="checkbox" name="consent" required/><span>I agree to be contacted about this enquiry. My details will be used for product enquiry follow-up.</span></label><ErrorNotice text={error}/>{sent && <p className="po-success" role="status">{sent}</p>}<button className="po-btn po-primary" disabled={busy}>{busy ? 'Sending…' : 'Send enquiry'} <ArrowRight size={19}/></button></form></div></section>
        </main>
        <footer className="po-footer"><div className="po-wrap"><div className="po-footer-top"><div><Brand/><p>Independent property management software<br/>by BrightForge Labs.</p></div><nav aria-label="Footer navigation">{[...links, ['#faq', 'FAQ'], ['#contact', 'Contact']].map(([href, text]) => <a key={href} href={href}>{text}</a>)}</nav></div><div className="po-footer-bottom"><span>© {new Date().getFullYear()} BrightForge Labs</span><a href="#top">Back to top ↑</a></div></div></footer>
    </div>;
}
