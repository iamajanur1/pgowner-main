import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../api';

type SyncResult = {
    ok: boolean;
    message: string;
    changed?: boolean;
    more?: boolean;
    last_sync_at?: string | null;
    cursor?: number;
    announcement_cursor?: number;
    pending?: number;
};
type SyncSummary = { last_sync_at: string | null; last_error: string | null; cursor?: number; announcement_cursor?: number; pending?: number };

// A single foreground sync loop: requests never overlap within this screen.
// The existing backend lock also protects other tabs and the scheduled worker.
export function useSupportSync(enabled: boolean, inConversation: boolean) {
    const qc = useQueryClient();
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const fast = useRef(inConversation);
    fast.current = inConversation;
    const trigger = useRef<(manual?: boolean) => void>(() => {});
    const accelerate = useRef<() => void>(() => {});

    useEffect(() => {
        if (!enabled) return;
        let disposed = false;
        let running = false;
        let requested = false;
        let manualRequested = false;
        let failures = 0;
        let lastAttempt = 0;
        let observed = qc.getQueryData<SyncSummary>(['software-support', 'summary']);
        let timer: ReturnType<typeof setTimeout> | undefined;
        const visible = () => document.visibilityState === 'visible' && navigator.onLine;
        const clear = () => { if (timer !== undefined) clearTimeout(timer); timer = undefined; };
        const schedule = (ms: number) => {
            clear();
            if (!disposed && visible()) timer = setTimeout(() => { void run(); }, ms);
        };
        async function run(manual = false) {
            if (disposed || !visible()) return;
            if (running) {
                // If a message was saved during an existing poll, flush it afterwards.
                requested = true;
                manualRequested ||= manual;
                return;
            }
            clear();
            running = true;
            lastAttempt = Date.now();
            setBusy(true);
            if (manual) setNotice('');
            let more = false;
            try {
                const result = await api<SyncResult>('/support/sync', 'POST');
                if (disposed) return;
                failures = result.ok ? 0 : Math.min(failures + 1, 4);
                more = result.ok && !!result.more;
                if (manual || !result.ok) setNotice(result.message);
                else setNotice(previous => previous.startsWith('Support synchronized') ? previous : '');
                const localChanged = !observed || observed.cursor !== result.cursor || observed.announcement_cursor !== result.announcement_cursor || observed.pending !== result.pending;
                if (result.ok) observed = { last_sync_at: result.last_sync_at ?? null, last_error: null, cursor: result.cursor, announcement_cursor: result.announcement_cursor, pending: result.pending };
                // The scheduler or another tab may have applied events before this poll.
                if (result.ok && (result.changed !== false || localChanged)) {
                    // Refresh active queries only when messages/status/announcements changed.
                    void qc.invalidateQueries({ queryKey: ['software-support'] });
                } else {
                    // An idle poll does not reload conversations or download screenshots.
                    qc.setQueryData<SyncSummary>(['software-support', 'summary'], old => old ? {
                        ...old,
                        last_sync_at: result.ok ? result.last_sync_at ?? old.last_sync_at : old.last_sync_at,
                        last_error: result.ok ? null : result.message,
                    } : old);
                }
            } catch (error) {
                if (disposed) return;
                failures = Math.min(failures + 1, 4);
                setNotice(error instanceof Error ? error.message : 'Support temporarily unavailable. Messages remain queued.');
            } finally {
                running = false;
                if (!disposed) {
                    setBusy(false);
                    const again = requested;
                    const manualNext = manualRequested;
                    requested = false;
                    manualRequested = false;
                    if (again && visible()) {
                        // Small gap avoids tight retry loops and respects API rate limits.
                        timer = setTimeout(() => { void run(manualNext); }, 1000);
                    } else {
                        schedule(failures ? Math.min(120000, 30000 * 2 ** (failures - 1)) : more ? 6000 : fast.current ? 20000 : 45000);
                    }
                }
            }
        }
        const wake = () => {
            if (!visible()) { clear(); return; }
            if (!running) {
                const gap = failures ? Math.min(120000, 30000 * 2 ** (failures - 1)) : 5000;
                schedule(Math.max(0, gap - (Date.now() - lastAttempt)));
            }
        };
        trigger.current = (manual = false) => { void run(manual); };
        accelerate.current = () => { if (!running && !failures && visible()) schedule(Math.max(0, 20000 - (Date.now() - lastAttempt))); };
        document.addEventListener('visibilitychange', wake);
        window.addEventListener('online', wake);
        window.addEventListener('offline', wake);
        // Defer the first call so React's development effect replay does not send twice.
        schedule(0);
        return () => {
            disposed = true;
            clear();
            trigger.current = () => {};
            accelerate.current = () => {};
            document.removeEventListener('visibilitychange', wake);
            window.removeEventListener('online', wake);
            window.removeEventListener('offline', wake);
        };
    }, [enabled, qc]);

    useEffect(() => { if (inConversation) accelerate.current(); }, [inConversation]);

    return { busy, notice, setNotice, sync: (manual = false) => trigger.current(manual) };
}
