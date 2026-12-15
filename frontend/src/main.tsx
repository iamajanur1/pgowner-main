import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { registerPwa } from './modules/pwa/InstallApp';
import App from './App';
import './styles.css';
import './modules/pwa/pwa.css';
import './modules/finance/step-one.css';
import './modules/owner/step-two.css';

const client = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 15000,
            retry: false,
            refetchOnWindowFocus: true,
        },
    },
});

registerPwa();

createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <QueryClientProvider client={client}>
            <BrowserRouter>
                <App />
                <Toaster richColors position="top-right" />
            </BrowserRouter>
        </QueryClientProvider>
    </React.StrictMode>,
);
