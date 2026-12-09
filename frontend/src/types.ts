export type User = {
    id: number;
    name: string;
    email: string | null;
    phone: string | null;
    role: 'owner' | 'manager' | 'tenant';
    building_id: number | null;
    active: boolean;
    must_change_pin: boolean;
};
export type Settings = {
    name: string;
    tagline: string;
    accent: string;
    logo_path: string | null;
    rent_due_day: number;
    food_enabled: boolean | number;
    default_deposit: string | number;
};
export type Building = {
    id: number;
    name: string;
    address: string | null;
};
export type Floor = {
    id: number;
    name: string;
    building_id: number;
};
export type Room = {
    id: number;
    name: string;
    floor_id: number;
};
export type Bed = {
    id: number;
    name: string;
    monthly_rent: string | number;
    room_id: number;
    room: string;
    floor_id: number;
    floor: string;
    building_id: number;
    building: string;
    tenant_id: number | null;
    tenant_name: string | null;
    billing_status?: 'paid' | 'due' | 'late' | 'occupied';
};
export type Tenant = {
    profile_incomplete?: boolean;
    profile_overdue?: boolean;
    billing_starts_on?: string | null;
    billing_due_day?: number | null;
    id: number;
    name: string;
    phone: string;
    active: boolean | number;
    emergency_phone: string | null;
    address: string | null;
    bed_id: number | null;
    building: string | null;
    floor: string | null;
    room: string | null;
    bed: string | null;
    started_on: string | null;
    monthly_rent: string | number | null;
    agreed_deposit: string | number | null;
};
export type Workspace = {
    settings: Settings;
    buildings: Building[];
    floors: Floor[];
    rooms: Room[];
    beds: Bed[];
    tenants: Tenant[];
    staff: User[];
    audit: {
        id: number;
        action: string;
        entity: string | null;
        entity_id: number | null;
        created_at: string;
        actor: string | null;
    }[];
};
export type Tenancy = {
    id: number;
    building: string;
    floor: string;
    room: string;
    bed: string;
    started_on: string;
    ended_on: string | null;
    monthly_rent: string | number;
    agreed_deposit: string | number;
};
export type TenantHome = {
    food_enabled?: boolean;
    deposit_held_paise?: number;
    next_billing_due?: string | null;
    profile: {
        name: string;
        phone: string;
        emergency_phone: string | null;
    };
    bed: Bed | null;
    tenancy: Tenancy | null;
};
