// Local defaults live in .env.development. Point these at a hosted project for TestFlight builds.
// The key is a publishable key, safe to ship. Never put a service-role or secret key here.
// Expo inlines only literal `process.env.EXPO_PUBLIC_*` reads, so they must stay written out like this.
export function readConfig() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;
  if (!url || !key) {
    throw new Error('Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_KEY. See apps/mobile/.env.development.');
  }
  return { supabaseUrl: url, supabaseKey: key };
}
