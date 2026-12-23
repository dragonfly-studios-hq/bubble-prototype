const fs=require('node:fs/promises'),path=require('node:path');

// Minimal stand-in for Supabase's auth, storage and realtime schemas so the real migrations can run in PGlite.
// Storage rules and realtime channel access are only testable against the real stack (media-e2e.cjs, pgTAP).
async function setupDb(db){
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    create schema realtime;
    create table realtime.messages(id uuid primary key default gen_random_uuid(),topic text,extension text default 'broadcast',
      payload jsonb,event text,private boolean);
    alter table realtime.messages enable row level security;
    create function realtime.topic() returns text language sql stable as $$ select current_setting('realtime.topic',true) $$;
    create function realtime.send(payload jsonb,event text,topic text,private boolean default true) returns void language sql as
      $$ insert into realtime.messages(topic,payload,event,private) values (topic,payload,event,private) $$;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
  const dir=path.join(__dirname,'../supabase/migrations');
  for(const file of (await fs.readdir(dir)).filter(f=>f.endsWith('.sql')).sort()) await db.exec(await fs.readFile(path.join(dir,file),'utf8'));
}
module.exports={setupDb};
