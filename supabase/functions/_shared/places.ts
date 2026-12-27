// Turns an OpenStreetMap Nominatim search reply into the few fields the app shows. Kept free of Deno APIs so it can be
// tested with the rest of the shared code.

export type PlaceResult = { name: string; address: string; label: string; lat: number; lng: number };

export const MAX_RESULTS = 8;
export const MAX_LABEL = 200;

/** The text to search for, or null when it is too short or too long to be worth sending. */
export function cleanQuery(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const query = value.replace(/\s+/g, ' ').trim();
  return query.length >= 2 && query.length <= 120 ? query : null;
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** "600 Guerrero Street, San Francisco, California": the street, the town and the state, whichever are known. */
function addressOf(details: Record<string, unknown>): string {
  const street = [text(details.house_number), text(details.road)].filter(Boolean).join(' ');
  const town = text(details.city) || text(details.town) || text(details.village) || text(details.suburb) || text(details.county);
  return [street, town, text(details.state)].filter(Boolean).join(', ');
}

export function parseNominatim(data: unknown): PlaceResult[] {
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const results: PlaceResult[] = [];
  for (const item of data) {
    if (typeof item !== 'object' || item === null) continue;
    const row = item as Record<string, unknown>;
    const lat = Number(row.lat);
    const lng = Number(row.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    const details = typeof row.address === 'object' && row.address !== null ? (row.address as Record<string, unknown>) : {};
    const address = addressOf(details);
    const name = text(row.name) || text(row.display_name).split(',')[0]!.trim() || address;
    if (!name) continue;
    const label = (address && address !== name ? `${name}, ${address}` : name).slice(0, MAX_LABEL);
    if (seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    results.push({ name, address, label, lat, lng });
    if (results.length === MAX_RESULTS) break;
  }
  return results;
}
