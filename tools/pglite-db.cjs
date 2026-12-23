const fs=require('node:fs/promises'),path=require('node:path');

// Minimal stand-in for Supabase's auth schema so the real migration can run in PGlite.
async function setupDb(db){
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
  const dir=path.join(__dirname,'../supabase/migrations');
  for(const file of (await fs.readdir(dir)).filter(f=>f.endsWith('.sql')).sort()) await db.exec(await fs.readFile(path.join(dir,file),'utf8'));
}
module.exports={setupDb};
