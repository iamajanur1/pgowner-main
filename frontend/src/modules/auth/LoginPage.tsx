import { useState } from 'react';
import type { FormEvent, CSSProperties } from 'react';
import {
    ArrowRight,
    BedDouble,
    Building2,
    Eye,
    EyeOff,
    LoaderCircle,
    LockKeyhole,
    Mail,
    Moon,
    ShieldCheck,
    Smartphone,
    Sun,
    UsersRound,
    Wallet,
} from 'lucide-react';
import { api } from '../../api';
import type { Settings, User } from '../../types';
import { Brand } from '../../ui';
import { InstallApp } from '../pwa/InstallApp';
import './login.css';

type LoginMode = 'staff' | 'tenant';

interface LoginPageProps {
    settings?: Partial<Settings>;
    onLogin: (user: User) => void;
    theme: string;
    toggle: () => void;
}

// Choose readable text on the client's configured brand colour.
function getAccentInk(accent?: string): string {
    const hex = accent?.replace(/^#/, '');
    if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return '#ffffff';

    const channels = [0, 2, 4].map(index => {
        const value = parseInt(hex.slice(index, index + 2), 16) / 255;
        return value <= 0.04045
            ? value / 12.92
            : ((value + 0.055) / 1.055) ** 2.4;
    });
    const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    return luminance > 0.179 ? '#000000' : '#ffffff';
}

interface PlanRoomProps {
    x: number;
    y: number;
    label: string;
    double?: boolean;
    mirrored?: boolean;
}

function PlanRoom({ x, y, label, double = false, mirrored = false }: PlanRoomProps) {
    return (
        <g transform={`translate(${x} ${y})`}>
            <rect width="132" height="100" rx="3" fill="#244e49" stroke="#81a59a" strokeWidth="1.3" />
            <g transform={mirrored ? 'translate(132 0) scale(-1 1)' : undefined}>
                <path d="M 0 13 H 132 M 9 0 V 100" stroke="#73988d" strokeWidth=".7" opacity=".35" />
                <g transform="translate(20 23)">
                    <rect width={double ? 55 : 37} height="60" rx="3" fill="#a9c2b1" stroke="#d7e4d9" strokeWidth="1.1" />
                    <rect x="4" y="4" width={double ? 47 : 29} height="17" rx="2" fill="#e3e8dc" />
                    {double && <path d="M 27.5 5 V 20" stroke="#a9c2b1" strokeWidth="1" />}
                    <path d={`M 0 28 H ${double ? 55 : 37}`} stroke="#648d7d" strokeWidth="1.4" />
                </g>
                {!double && (
                    <g transform="translate(73 23)">
                        <rect width="37" height="60" rx="3" fill="#a9c2b1" stroke="#d7e4d9" strokeWidth="1.1" />
                        <rect x="4" y="4" width="29" height="17" rx="2" fill="#e3e8dc" />
                        <path d="M 0 28 H 37" stroke="#648d7d" strokeWidth="1.4" />
                    </g>
                )}
                {double && (
                    <g transform="translate(87 22)">
                        <rect width="23" height="30" rx="2" fill="#345f57" stroke="#91ae9d" />
                        <rect x="6" y="35" width="12" height="11" rx="2" fill="none" stroke="#91ae9d" />
                    </g>
                )}
            </g>
            <text x="66" y="13" textAnchor="middle" fill="#b9cfc4" fontSize="8" fontWeight="500" letterSpacing="1.2">{label}</text>
        </g>
    );
}

/** Original, decorative floor-plan illustration. No live or fictional customer data. */
function PropertyPlan() {
    return (
        <svg className="auth-plan" viewBox="0 0 400 320" fill="none" aria-hidden="true" focusable="false">
            <defs>
                <pattern id="auth-plan-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                    <path d="M 20 0 H 0 V 20" stroke="#a6c4b5" strokeWidth=".5" opacity=".15" />
                </pattern>
            </defs>
            <rect x="13" y="9" width="374" height="302" rx="12" fill="url(#auth-plan-grid)" />
            <g stroke="#91b0a2" strokeWidth=".8" opacity=".75">
                <path d="M 44 21 H 356 M 44 16 V 26 M 356 16 V 26" />
                <path d="M 28 37 V 283 M 23 37 H 33 M 23 283 H 33" />
                <path d="M 372 37 V 283 M 367 37 H 377 M 367 283 H 377" />
            </g>
            <rect x="44" y="37" width="312" height="246" rx="5" fill="#1b423e" stroke="#b9d2c2" strokeWidth="2.3" />
            <PlanRoom x={52} y={45} label="01" />
            <PlanRoom x={216} y={45} label="02" double mirrored />
            <PlanRoom x={52} y={175} label="03" double />
            <PlanRoom x={216} y={175} label="04" mirrored />
            <path d="M 184 90 H 216 M 184 220 H 216" stroke="#a7c4b3" strokeWidth="1.2" strokeDasharray="3 5" />
            <path d="M 200 46 V 274 M 52 160 H 348" stroke="#94b0a1" strokeWidth=".8" strokeDasharray="4 6" opacity=".7" />
            <g stroke="#b4cdbd" strokeWidth="1.4">
                <path d="M 152 145 V 117 A 28 28 0 0 1 180 145" />
                <path d="M 220 145 A 28 28 0 0 1 248 117 V 145" />
                <path d="M 152 175 V 203 A 28 28 0 0 0 180 175" />
                <path d="M 220 175 A 28 28 0 0 0 248 203 V 175" />
            </g>
            <path d="M 44 146 H 39 V 174 H 44 M 356 146 H 361 V 174 H 356" stroke="#d8e3d5" strokeWidth="2.5" strokeLinecap="round" />
            <g fill="#dce8d9" fontSize="8.5" letterSpacing="1.4">
                <text x="44" y="300">FLOOR PLAN</text>
                <text x="356" y="300" textAnchor="end">04 ROOMS</text>
            </g>
            <g transform="translate(200 160)">
                <circle r="9" fill="#b4d1b8" />
                <path d="M -3 0 H 3 M 0 -3 V 3" stroke="#244e49" strokeWidth="1.4" strokeLinecap="round" />
            </g>
        </svg>
    );
}

function PropertyPanel() {
    return (
        <aside className="auth-property-panel" aria-label="About the property workspace">
            <div className="auth-panel-label">
                <Building2 size={19} strokeWidth={1.7} />
                <span>Property operations</span>
            </div>

            <div className="auth-panel-content">
                <h2>Everything in its place.</h2>
                <p>Manage rooms, rent and residents from one workspace.</p>
                <PropertyPlan />
                <div className="auth-feature-row">
                    <span><BedDouble size={18} /> Occupancy</span>
                    <span><Wallet size={18} /> Rent</span>
                    <span><UsersRound size={18} /> Residents</span>
                </div>
            </div>

            <div className="auth-panel-footer">
                <span>PG management, simplified.</span>
                <span>BrightForge Labs</span>
            </div>
        </aside>
    );
}

export function LoginPage({ settings, onLogin, theme, toggle }: LoginPageProps) {
    const [mode, setMode] = useState<LoginMode>('staff');
    const [showSecret, setShowSecret] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const isStaff = mode === 'staff';
    const name = settings?.name || 'PG Manager';
    const IdentifierIcon = isStaff ? Mail : Smartphone;
    const SecretIcon = showSecret ? EyeOff : Eye;
    const accentStyle = {
        '--auth-accent-ink': getAccentInk(settings?.accent),
    } as CSSProperties;

    function changeMode(nextMode: LoginMode) {
        if (busy || nextMode === mode) return;
        setMode(nextMode);
        setShowSecret(false);
        setError('');
    }

    async function signIn(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;

        const fields = new FormData(event.currentTarget);
        const identifier = String(fields.get('identifier') ?? '').trim();
        const secret = String(fields.get('secret') ?? '');

        setBusy(true);
        setError('');
        try {
            const result = await api<{ user: User }>('/login', 'POST', {
                mode,
                identifier,
                secret,
            });
            onLogin(result.user);
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'Sign-in failed. Please try again.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="auth-page" style={accentStyle}>
            <PropertyPanel />

            <main className="auth-workspace">
                <header className="auth-header">
                    <Brand settings={settings} />
                    <button
                        type="button"
                        className="auth-theme-button"
                        aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
                        title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
                        onClick={toggle}
                    >
                        {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
                    </button>
                </header>

                <section className="auth-form-section" aria-labelledby="auth-title">
                    <div className="auth-form-content">
                        <div className="auth-heading">
                            <h1 id="auth-title">Welcome back</h1>
                            <p>Sign in to {name}.</p>
                        </div>

                        <div className="auth-mode" role="group" aria-label="Sign-in type">
                            <button
                                type="button"
                                className={isStaff ? 'selected' : ''}
                                aria-pressed={isStaff}
                                disabled={busy}
                                onClick={() => changeMode('staff')}
                            >
                                <ShieldCheck size={18} />
                                Owner / Manager
                            </button>
                            <button
                                type="button"
                                className={!isStaff ? 'selected' : ''}
                                aria-pressed={!isStaff}
                                disabled={busy}
                                onClick={() => changeMode('tenant')}
                            >
                                <Smartphone size={18} />
                                Tenant
                            </button>
                        </div>

                        <form key={mode} className="auth-form" onSubmit={signIn} aria-busy={busy}>
                            <div className="auth-field">
                                <label htmlFor="auth-identifier">{isStaff ? 'Email address' : 'Mobile number'}</label>
                                <div className="auth-input-wrap">
                                    <IdentifierIcon className="auth-input-icon" size={19} aria-hidden="true" />
                                    <input
                                        id="auth-identifier"
                                        name="identifier"
                                        type={isStaff ? 'email' : 'tel'}
                                        inputMode={isStaff ? 'email' : 'tel'}
                                        autoComplete="username"
                                        placeholder={isStaff ? 'you@example.com' : '10-digit mobile number'}
                                        disabled={busy}
                                        required
                                    />
                                </div>
                            </div>

                            <div className="auth-field">
                                <label htmlFor="auth-secret">{isStaff ? 'Password' : '4-digit PIN'}</label>
                                <div className="auth-input-wrap auth-secret-wrap">
                                    <LockKeyhole className="auth-input-icon" size={18} aria-hidden="true" />
                                    <input
                                        id="auth-secret"
                                        name="secret"
                                        type={showSecret ? 'text' : 'password'}
                                        inputMode={isStaff ? undefined : 'numeric'}
                                        autoComplete="current-password"
                                        maxLength={isStaff ? 72 : 4}
                                        pattern={isStaff ? undefined : '[0-9]{4}'}
                                        placeholder={isStaff ? 'Enter your password' : 'Enter your PIN'}
                                        disabled={busy}
                                        required
                                    />
                                    <button
                                        type="button"
                                        className="auth-secret-toggle"
                                        aria-label={`${showSecret ? 'Hide' : 'Show'} ${isStaff ? 'password' : 'PIN'}`}
                                        aria-pressed={showSecret}
                                        onClick={() => setShowSecret(value => !value)}
                                    >
                                        <SecretIcon size={18} />
                                    </button>
                                </div>
                            </div>

                            {error && <div className="auth-error" role="alert">{error}</div>}

                            <button className="auth-submit" type="submit" disabled={busy}>
                                {busy ? (
                                    <><LoaderCircle className="auth-spinner" size={19} /> Signing in…</>
                                ) : (
                                    <>Sign in <ArrowRight size={19} /></>
                                )}
                            </button>
                        </form>

                        <div className="auth-install">
                            <InstallApp />
                        </div>

                        <p className="auth-help">
                            <ShieldCheck size={16} aria-hidden="true" />
                            <span>Need access? Contact your property owner.</span>
                        </p>
                    </div>
                </section>

                <footer className="auth-footer">
                    <span>© {new Date().getFullYear()} {name}</span>
                    <span>Powered by BrightForge Labs</span>
                </footer>
            </main>
        </div>
    );
}
