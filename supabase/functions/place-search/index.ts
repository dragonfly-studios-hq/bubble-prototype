// Searches for places by name or address, so a plan can be put on a map. Signed-in members only. The results come from
// OpenStreetMap's Nominatim by default (no key); set PLACE_SEARCH_URL to a compatible server to use another.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cleanQuery, parseNominatim, type PlaceResult } from '../_shared/places.ts';

const SEARCH_URL = Deno.env.get('PLACE_SEARCH_URL') ?? 'https://nominatim.openstreetmap.org/search';
const CACHE_MS = 10 * 60_000;
// Nominatim's usage policy allows about one request a second, so each person waits at least that long.
const MIN_GAP_MS = 1_000;

const cache = new Map<string, { at: number; results: PlaceResult[] }>();
const lastSearch = new Map<string, number>();

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (request) => {
  if (request.method !== 'POST') return reply(405, { message: 'Use POST.' });
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: auth } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return reply(401, { message: 'Your session has ended. Sign in again.' });

  const { query: raw } = await request.json().catch(() => ({}));
  const query = cleanQuery(raw);
  if (!query) return reply(422, { message: 'Enter at least 2 characters to search for.' });

  const key = query.toLowerCase();
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return reply(200, { results: cached.results });

  const now = Date.now();
  if (now - (lastSearch.get(auth.user.id) ?? 0) < MIN_GAP_MS) return reply(429, { message: 'Wait a moment and search again.' });
  lastSearch.set(auth.user.id, now);

  const url = new URL(SEARCH_URL);
  url.search = new URLSearchParams({ q: query, format: 'jsonv2', addressdetails: '1', limit: '8' }).toString();
  const response = await fetch(url, {
    headers: { 'User-Agent': 'bubbled-prototype/0.1 (place search)', 'Accept-Language': 'en' },
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);
  if (!response?.ok) return reply(502, { message: 'Place search isn’t available right now. Try again.' });

  const results = parseNominatim(await response.json().catch(() => null));
  if (cache.size > 500) cache.clear();
  cache.set(key, { at: Date.now(), results });
  return reply(200, { results });
});
