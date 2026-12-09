import { useState } from 'react';
import { Building2, Layers3, DoorOpen, BedSingle } from 'lucide-react';
import type { Bed, Workspace } from '../types';
import { Field, Select } from '../ui';

type Level = 'building' | 'floor' | 'room' | 'bed';

interface LocationPickerProps {
    data: Workspace;
    level: Level;
    initialId?: number;
    locked?: boolean;
    vacantOnly?: boolean;
    onBedChange?: (bed: Bed | undefined) => void;
}

const fields = {
    building: 'building_id',
    floor: 'floor_id',
    room: 'room_id',
    bed: 'bed_id',
};

export function LocationPicker({ data, level, initialId, locked = false, vacantOnly = false, onBedChange }: LocationPickerProps) {
    const initialBed = level === 'bed' ? data.beds.find(bed => bed.id === initialId) : undefined;
    const initialRoom = data.rooms.find(room => room.id === (level === 'room' ? initialId : initialBed?.room_id));
    const initialFloor = data.floors.find(floor => floor.id === (level === 'floor' ? initialId : initialRoom?.floor_id));
    const [building, setBuilding] = useState(String(level === 'building' ? initialId ?? '' : initialFloor?.building_id ?? ''));
    const [floor, setFloor] = useState(String(initialFloor?.id ?? ''));
    const [room, setRoom] = useState(String(initialRoom?.id ?? ''));
    const [bed, setBed] = useState(String(initialBed?.id ?? ''));
    const floors = data.floors.filter(item => String(item.building_id) === building);
    const rooms = data.rooms.filter(item => String(item.floor_id) === floor);
    const beds = data.beds.filter(item => String(item.room_id) === room && (!vacantOnly || item.tenant_id === null));
    const values = { building, floor, room, bed };
    const resetBed = () => {
        setBed('');
        onBedChange?.(undefined);
    };

    return (
        <div className="location-picker">
            {locked && <input type="hidden" name={fields[level]} value={values[level]} />}
            <Field label="Building">
                <div className="location-select"><Building2 size={17}/><Select name={!locked && level === 'building' ? fields.building : undefined} value={building} disabled={locked} required onChange={event => {
                    setBuilding(event.target.value);
                    setFloor('');
                    setRoom('');
                    resetBed();
                }}>
                    <option value="">Select building</option>
                    {data.buildings.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </Select></div>
            </Field>
            {level !== 'building' && <Field label="Floor">
                <div className="location-select"><Layers3 size={17}/><Select name={!locked && level === 'floor' ? fields.floor : undefined} value={floor} disabled={locked || !building} required onChange={event => {
                    setFloor(event.target.value);
                    setRoom('');
                    resetBed();
                }}>
                    <option value="">Select floor</option>
                    {floors.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </Select></div>
            </Field>}
            {(level === 'room' || level === 'bed') && <Field label="Room">
                <div className="location-select"><DoorOpen size={17}/><Select name={!locked && level === 'room' ? fields.room : undefined} value={room} disabled={locked || !floor} required onChange={event => {
                    setRoom(event.target.value);
                    resetBed();
                }}>
                    <option value="">Select room</option>
                    {rooms.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </Select></div>
            </Field>}
            {level === 'bed' && <Field label="Bed" hint={room && !beds.length ? 'No available beds in this room.' : undefined}>
                <div className="location-select"><BedSingle size={17}/><Select name={!locked ? fields.bed : undefined} value={bed} disabled={locked || !room} required onChange={event => {
                    setBed(event.target.value);
                    onBedChange?.(beds.find(item => String(item.id) === event.target.value));
                }}>
                    <option value="">Select bed</option>
                    {beds.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </Select></div>
            </Field>}
        </div>
    );
}
