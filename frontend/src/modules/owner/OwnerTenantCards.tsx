import { BedDouble, ChevronRight, Phone, UsersRound } from 'lucide-react';
import type { Tenant } from '../../types';
import { initials, money } from '../../utils';

interface Props {
    residents: Tenant[];
    open: (id: number) => void;
}

/** Mobile directory uses the exact same resident records and detail actions as desktop. */
export function OwnerTenantCards({ residents, open }: Props) {
    return (
        <div className="owner-tenant-cards">
            {residents.map(resident => (
                <article className="owner-tenant-card" key={resident.id}>
                    <button type="button" className="owner-resident-link" onClick={() => open(resident.id)} aria-label={`View ${resident.name}`}>
                        <span className="avatar">{initials(resident.name)}</span>
                        <span className="owner-resident-name">
                            <strong>{resident.name}</strong>
                            <small><Phone size={13}/>{resident.phone}</small>
                        </span>
                        <ChevronRight size={20}/>
                    </button>
                    <div className="owner-resident-location">
                        <BedDouble size={17}/>
                        <span>{resident.room ? `${resident.building ?? ''} · ${resident.room} / ${resident.bed}` : 'Moved out'}</span>
                    </div>
                    <div className="owner-resident-summary">
                        <div><small>Monthly rent</small><strong>{money(resident.monthly_rent)}</strong></div>
                        <div><small>Joined</small><strong>{resident.started_on || '—'}</strong></div>
                    </div>
                    <div className="owner-resident-footer">
                        {resident.bed_id !== null && resident.profile_incomplete
                            ? <span className={resident.profile_overdue ? 'danger-text' : 'muted'}>{resident.profile_overdue ? 'Profile overdue' : 'Profile incomplete'}</span>
                            : <span className="muted"><UsersRound size={14}/> {resident.bed_id !== null ? 'Current resident' : 'Former resident'}</span>}
                        <button className="btn ghost" type="button" onClick={() => open(resident.id)}>Manage <ChevronRight size={16}/></button>
                    </div>
                </article>
            ))}
        </div>
    );
}
