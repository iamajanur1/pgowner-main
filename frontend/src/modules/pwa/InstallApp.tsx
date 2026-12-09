import { useSyncExternalStore, useState } from 'react';
import { Download, Info, Smartphone } from 'lucide-react';
import { Button } from '../../ui';
import { toast } from 'sonner';

interface InstallEvent extends Event {
    prompt(): Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type WorkerState = 'checking' | 'active' | 'unavailable' | 'failed';
interface InstallState {
    prompt: InstallEvent | null;
    standalone: boolean;
    worker: WorkerState;
}

const displayMode = window.matchMedia('(display-mode: standalone)');
const fullscreenMode = window.matchMedia('(display-mode: fullscreen)');
const isStandalone = () => displayMode.matches || fullscreenMode.matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;

let state: InstallState = {
    prompt: null,
    standalone: isStandalone(),
    worker: 'checking',
};
let initialized = false;
const listeners = new Set<() => void>();

function update(changes: Partial<InstallState>) {
    state = { ...state, ...changes };
    listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

function getSnapshot() {
    return state;
}

export function registerPwa() {
    if (!import.meta.env.PROD || initialized) return;
    initialized = true;

    window.addEventListener('beforeinstallprompt', event => {
        event.preventDefault();
        update({ prompt: event as InstallEvent });
    });

    window.addEventListener('appinstalled', () => {
        update({ prompt: null });
        toast.success('Installation completed. Open PG Manager from your home screen.');
    });

    const onDisplayChange = () => update({ standalone: isStandalone() });
    displayMode.addEventListener('change', onDisplayChange);
    fullscreenMode.addEventListener('change', onDisplayChange);

    if (!window.isSecureContext || !('serviceWorker' in navigator)) {
        update({ worker: 'unavailable' });
        return;
    }

    void navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
    }).then(async () => {
        await navigator.serviceWorker.ready;
        update({ worker: 'active' });
    }).catch(error => {
        update({ worker: 'failed' });
        console.warn('PG Manager service worker registration failed:', error);
    });
}

function localHttp() {
    return location.protocol === 'http:'
        && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
}

export function InstallApp() {
    const install = useSyncExternalStore(subscribe, getSnapshot);
    const [showHelp, setShowHelp] = useState(false);
    const [busy, setBusy] = useState(false);

    if (!import.meta.env.PROD || install.standalone) return null;

    async function requestInstall() {
        if (!install.prompt) {
            setShowHelp(value => !value);
            return;
        }

        const prompt = install.prompt;
        update({ prompt: null });
        setBusy(true);
        try {
            await prompt.prompt();
            const result = await prompt.userChoice;
            if (result.outcome === 'accepted') {
                toast.info('Installation requested. Open the new app from your home screen when ready.');
            }
        } catch {
            setShowHelp(true);
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="pwa-install">
            <Button type="button" kind="outline" icon={Download} disabled={busy} onClick={requestInstall}>
                {busy ? 'Opening installer…' : 'Install app'}
            </Button>
            {showHelp && (
                <div className="pwa-help" role="status">
                    <div className="pwa-help-title"><Smartphone size={16} /> App installation</div>
                    {localHttp() ? (
                        <p>Use a trusted HTTPS address for a standalone Android app. Local HTTP may only create a browser shortcut, even with developer flags.</p>
                    ) : install.worker === 'failed' || install.worker === 'unavailable' ? (
                        <p>App setup is unavailable. Check HTTPS and the service worker, then reload.</p>
                    ) : (
                        <p>In Chrome, choose Install app rather than Create shortcut. On iPhone use Safari, Share, Add to Home Screen. Your browser decides whether full installation is available.</p>
                    )}
                    <div className="pwa-status"><Info size={13} />
                        {install.worker === 'active' ? 'Offline screen ready' : `App setup: ${install.worker}`}
                    </div>
                </div>
            )}
        </div>
    );
}
