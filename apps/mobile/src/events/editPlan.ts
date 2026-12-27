import type { EditPlanInput, EventDetail } from '@bubble/shared';

import { durationToKey, durationToMinutes, sortedSlots, type DateSlot, type PlaceSlot } from './form';
import { localTimeIn } from './rules';

/** A date on the edit form. `id` is the option already on the plan (it keeps its votes); null is a new one. */
export type DateRow = { key: string; id: string | null; slot: DateSlot; votes: number };
export type PlaceRow = { key: string; id: string | null; place: PlaceSlot; votes: number };

let added = 0;
/** A key for a row that isn't on the plan yet. */
export const newKey = () => `new-${++added}`;

const pin = (lat?: number | null, lng?: number | null) => (lat != null && lng != null ? { lat, lng } : {});

/** The dates a plan has, in order, and which of them is selected (null: still being voted on). */
export function initialDates(event: EventDetail): { rows: DateRow[]; selected: string | null } {
  const poll = event.polls.find((p) => p.kind === 'date');
  if (poll && poll.options.length > 1) {
    const rows = poll.options.map<DateRow>((o) => ({
      key: o.id,
      id: o.id,
      votes: o.votes,
      slot: { date: o.localDate ?? '', time: o.startsAt ? localTimeIn(o.startsAt, event.timeZone) : event.localTime, duration: durationToKey(o.durationMinutes ?? null) },
    }));
    const chosen = poll.options.find((o) => o.chosen) ?? (event.startsAt ? poll.options.find((o) => o.startsAt === event.startsAt) : undefined);
    return { rows, selected: chosen?.id ?? null };
  }
  if (!event.localDate) return { rows: [], selected: null };
  const row: DateRow = { key: newKey(), id: null, votes: 0, slot: { date: event.localDate, time: event.localTime, duration: durationToKey(event.durationMinutes) } };
  return { rows: [row], selected: row.key };
}

/** The places a plan has, in order, and which of them is selected (null: still being voted on). */
export function initialPlaces(event: EventDetail): { rows: PlaceRow[]; selected: string | null } {
  if (event.locationKind === 'online') return { rows: [], selected: null };
  const poll = event.polls.find((p) => p.kind === 'place');
  if (poll && poll.options.length > 1) {
    const rows = poll.options.map<PlaceRow>((o) => ({ key: o.id, id: o.id, votes: o.votes, place: { label: o.label ?? '', ...pin(o.latitude, o.longitude) } }));
    const chosen = poll.options.find((o) => o.chosen) ?? (event.place ? poll.options.find((o) => o.label === event.place) : undefined);
    return { rows, selected: chosen?.id ?? null };
  }
  if (!event.place) return { rows: [], selected: null };
  const row: PlaceRow = { key: newKey(), id: null, votes: 0, place: { label: event.place, ...pin(event.placeLat, event.placeLng) } };
  return { rows: [row], selected: row.key };
}

/** The rows in the order they happen, which is the order the server stores them. */
export function sortDates(rows: DateRow[]) {
  const order = sortedSlots(rows.map((r) => r.slot));
  return [...rows].sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot));
}

/** The selected row: a plan with a single option has it selected, whatever was chosen before. */
export function selectedKey(rows: { key: string }[], chosen: string | null) {
  if (rows.length === 1) return rows[0]!.key;
  return rows.some((r) => r.key === chosen) ? chosen : null;
}

/**
 * Whether sending the poll again is the default: options were added to a poll people can no longer vote on, or
 * to a plan that had no poll. Otherwise it stays as it is unless the host asks.
 */
export function defaultResend(rows: { id: string | null }[], poll: { closed: boolean } | undefined) {
  return rows.length > 1 && rows.some((r) => r.id === null) && (!poll || poll.closed);
}

type Draft = {
  event: EventDetail;
  title: string;
  note: string;
  link: string;
  dates: DateRow[];
  dateSelected: string | null;
  places: PlaceRow[];
  placeSelected: string | null;
  resendDates: boolean;
  resendPlaces: boolean;
  pollCloses: string | null;
};

export function editPlanInput(d: Draft): EditPlanInput {
  const online = d.event.locationKind === 'online';
  const indexOf = (rows: { key: string }[], key: string | null) => {
    const found = rows.findIndex((r) => r.key === key);
    return found < 0 ? null : found;
  };
  return {
    eventId: d.event.id,
    version: d.event.version,
    title: d.title,
    note: d.note,
    locationKind: d.event.locationKind,
    link: online ? d.link : null,
    dates: d.dates.map((r) => ({ id: r.id, date: r.slot.date, time: r.slot.time, durationMinutes: durationToMinutes(r.slot.duration) })),
    dateSelected: indexOf(d.dates, d.dateSelected),
    places: d.places.map((r) => ({ id: r.id, label: r.place.label, coord: r.place.lat !== undefined && r.place.lng !== undefined ? { lat: r.place.lat, lng: r.place.lng } : null })),
    placeSelected: indexOf(d.places, d.placeSelected),
    resendDates: d.resendDates,
    resendPlaces: d.resendPlaces,
    pollCloses: d.resendDates || d.resendPlaces ? d.pollCloses : null,
  };
}
