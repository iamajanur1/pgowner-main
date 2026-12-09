export interface InvoiceItem {
    id: number;
    kind: string;
    description: string;
    amount_paise: number;
}

export interface Payment {
    id: number;
    amount_paise: number;
    method: 'cash' | 'upi' | 'bank';
    status: 'pending' | 'confirmed' | 'rejected' | 'reversed';
    utr: string | null;
    note: string | null;
    confirmed_at: string | null;
    receipt_snapshot?: {
        items: InvoiceItem[];
        total_paise: number;
        previous_paid_paise: number;
        remaining_paise: number;
    } | null;
}

export interface Invoice {
    id: number;
    tenant_id: number;
    tenant_name: string;
    tenant_phone?: string | null;
    month: string;
    due_on: string;
    items: InvoiceItem[];
    payments: Payment[];
    total_paise: number;
    paid_paise: number;
    balance_paise: number;
    credit_paise: number;
    status: 'paid' | 'due' | 'late';
}

export interface FinanceData {
    invoices: Invoice[];
    upi_id: string | null;
    business_name: string;
    late_daily_paise: number;
    late_cap_paise: number;
    late_grace_days: number;
}

export interface DepositData {
    balance_paise: number;
    transactions: {
        id: number;
        kind: string;
        amount_paise: number;
        note: string;
        created_at: string;
    }[];
}
