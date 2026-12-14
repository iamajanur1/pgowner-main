import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Landing from './Landing';
import AdminApp from './Admin';
import './styles.css';
const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 15000, refetchOnWindowFocus: false } } });
const isAdmin = window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/');
if (isAdmin)
    document.title = 'Central workspace · PG Manager';
createRoot(document.getElementById('root')!).render(<React.StrictMode><QueryClientProvider client={qc}><BrowserRouter>{isAdmin ? <AdminApp /> : <Landing />}</BrowserRouter></QueryClientProvider></React.StrictMode>);
