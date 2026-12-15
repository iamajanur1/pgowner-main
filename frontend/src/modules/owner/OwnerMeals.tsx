import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, Coffee, Moon, Pencil, Sun, Utensils, UsersRound } from 'lucide-react';
import { api } from '../../api';
import type { User } from '../../types';
import { Button, Empty, ErrorState, Field, Form, Header, Loading, Modal, Panel, save } from '../../ui';
import { today } from '../../utils';

const meals = [
    { id: 'breakfast', title: 'Breakfast', icon: Coffee },
    { id: 'lunch', title: 'Lunch', icon: Sun },
    { id: 'dinner', title: 'Dinner', icon: Moon },
] as const;
const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
type Meal = typeof meals[number];
interface MealData {
    enabled: boolean;
    day: string;
    menu: { weekday: number; meal: string; menu: string }[];
    counts: Record<string, number>;
    skips: string[];
}
interface EditMenu { weekday: number; meal: Meal; value: string }

function shiftDay(day: string, delta: number) {
    const date = new Date(`${day}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + delta);
    return date.toISOString().slice(0, 10);
}
function dayLabel(day: string) {
    return new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
}

/** Owner and manager kitchen view. Tenant meal preferences retain their existing screen/API. */
export function OwnerMeals({ user }: { user: User }) {
    const [day, setDay] = useState(today);
    const [edit, setEdit] = useState<EditMenu>();
    const [expandedDay, setExpandedDay] = useState<number | null>(null);
    const client = useQueryClient();
    const query = useQuery({ queryKey: ['meals', user.id, day], queryFn: () => api<MealData>(`/operations/meals?day=${encodeURIComponent(day)}`) });
    const result = query.data;
    const owner = user.role === 'owner';
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay() || 7;
    const menuFor = (week: number, meal: Meal) => query.data?.menu.find(item => item.weekday === week && item.meal === meal.id)?.menu ?? '';
    const editMeal = (week: number, meal: Meal) => setEdit({ weekday: week, meal, value: menuFor(week, meal) });
    return <>
        <Header eyebrow="" title="Food & kitchen" description="See how many plates to prepare and manage your weekly menu."/>
        <Panel className="kitchen-date-panel">
            <div className="kitchen-date-top">
                <div><small className="muted">Kitchen schedule</small><h2>{day === today() ? 'Today' : dayLabel(day)}</h2>{day === today() && <p>{dayLabel(day)}</p>}</div>
                <Button type="button" kind="outline" onClick={() => setDay(today())}>Today</Button>
            </div>
            <div className="kitchen-date-control">
                <button type="button" className="icon-btn" aria-label="Previous day" onClick={() => setDay(value => shiftDay(value, -1))}><ChevronLeft size={22}/></button>
                <label className="kitchen-date-input"><CalendarDays size={18}/><input type="date" aria-label="Kitchen date" value={day} onChange={event => { if (event.target.value) setDay(event.target.value); }}/></label>
                <button type="button" className="icon-btn" aria-label="Next day" onClick={() => setDay(value => shiftDay(value, 1))}><ChevronRight size={22}/></button>
            </div>
        </Panel>
        {query.isPending ? <Loading/> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()}/> : !result?.enabled ? <Panel><Empty icon={Utensils} title="Food service disabled" description="Food management is disabled in business settings."/></Panel> : <>
            <section className="kitchen-meals" aria-label="Meals for selected date">
                {meals.map(meal => <Panel className="kitchen-meal" key={meal.id}>
                    <div className="kitchen-meal-title"><span className="record-icon"><meal.icon size={22}/></span><h2>{meal.title}</h2></div>
                    <div className="kitchen-count"><UsersRound size={19}/><strong>{result?.counts[meal.id] ?? 0}</strong><span>plates required</span></div>
                    <div className="kitchen-menu-text"><small>Menu</small><p>{menuFor(weekday, meal) || 'Menu not set'}</p></div>
                    {owner && <Button kind="outline" icon={Pencil} type="button" onClick={() => editMeal(weekday, meal)}>{menuFor(weekday, meal) ? 'Edit menu' : 'Set menu'}</Button>}
                </Panel>)}
            </section>
            <Panel className="kitchen-week">
                <div className="section-heading"><div><h2>Weekly menu</h2><p>Choose a day to {owner ? 'view or edit its recurring menu' : 'view its menu'}.</p></div></div>
                {weekdays.map((name, index) => {
                    const week = index + 1;
                    const expanded = expandedDay === week;
                    return <section className="kitchen-week-day" key={name}>
                        <button type="button" className="kitchen-week-toggle" aria-expanded={expanded} onClick={() => setExpandedDay(expanded ? null : week)}><span><strong>{name}</strong>{weekday === week && <small>Selected date</small>}</span><span className="muted">{meals.filter(meal => menuFor(week, meal)).length}/3 set</span><ChevronRight size={18} className={expanded ? 'expanded' : ''}/></button>
                        {expanded && <div className="kitchen-week-content">{meals.map(meal => <div className="kitchen-week-row" key={meal.id}><meal.icon size={18}/><div><small>{meal.title}</small><p>{menuFor(week, meal) || 'Menu not set'}</p></div>{owner && <button type="button" className="icon-btn" aria-label={`Edit ${name} ${meal.title}`} onClick={() => editMeal(week, meal)}><Pencil size={17}/></button>}</div>)}</div>}
                    </section>;
                })}
            </Panel>
        </>}
        {edit && owner && <Modal title={`${edit.meal.title} menu`} description={`${weekdays[edit.weekday - 1]} · Recurs every week`} onClose={() => setEdit(undefined)}>
            <Form label="Save menu" onClose={() => setEdit(undefined)} onSave={values => save('/operations/menu', 'PUT', { weekday: edit.weekday, meal: edit.meal.id, menu: values.menu }, 'Menu saved', () => { void client.invalidateQueries({ queryKey: ['meals'] }); }, () => setEdit(undefined))}>
                <Field label="What will be served?"><textarea name="menu" defaultValue={edit.value} rows={3} required maxLength={250} placeholder="e.g. Rice, dal and vegetables"/></Field>
                <p className="muted small">This updates the recurring weekly menu. Residents' meal-skip preferences are not changed.</p>
            </Form>
        </Modal>}
    </>;
}
