begin;

-- Only the RPCs below are exposed through the Data API. The browser has no table grants.
create schema bubble_private;
revoke all on schema bubble_private from public, anon, authenticated;

create table bubble_private.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (length(btrim(display_name)) between 1 and 60)
);
create table bubble_private.bubbles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  admin_id uuid not null references bubble_private.profiles(user_id) on delete cascade
);
create table bubble_private.members (
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  user_id uuid not null references bubble_private.profiles on delete cascade,
  primary key (bubble_id, user_id)
);
create index on bubble_private.members (user_id);
create table bubble_private.invites (
  id uuid primary key default gen_random_uuid(),
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  email text not null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  unique (bubble_id, email)
);
create index on bubble_private.invites (email);
alter table bubble_private.profiles enable row level security;
alter table bubble_private.bubbles enable row level security;
alter table bubble_private.members enable row level security;
alter table bubble_private.invites enable row level security;
revoke all on all tables in schema bubble_private from public, anon, authenticated;

create function bubble_private.verified_email() returns text
language plpgsql stable set search_path = '' as $$
declare address text;
begin
  select lower(btrim(u.email)) into address from auth.users u
    where u.id = auth.uid() and u.email_confirmed_at is not null;
  if nullif(address, '') is null then raise exception 'Sign in with a verified email first.'; end if;
  return address;
end $$;

create function public.bubble_account() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare address text := bubble_private.verified_email(); uid uuid := auth.uid();
begin
  return jsonb_build_object(
    'email', address, 'displayName', (select p.display_name from bubble_private.profiles p where p.user_id = uid),
    'bubbles', coalesce((select jsonb_agg(jsonb_build_object(
      'id', b.id, 'name', b.name, 'isAdmin', b.admin_id = uid,
      'members', (select jsonb_agg(p.display_name order by p.display_name) from bubble_private.members m
                  join bubble_private.profiles p using (user_id) where m.bubble_id = b.id),
      'sent', case when b.admin_id = uid then coalesce((select jsonb_agg(jsonb_build_object(
                'id', i.id, 'email', i.email, 'expires', i.expires_at) order by i.email)
                from bubble_private.invites i where i.bubble_id = b.id and i.expires_at > now()), '[]'::jsonb)
              else '[]'::jsonb end) order by b.name, b.id)
      from bubble_private.members mine join bubble_private.bubbles b on b.id = mine.bubble_id
      where mine.user_id = uid), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', b.name, 'expires', i.expires_at)
                  order by i.expires_at) from bubble_private.invites i join bubble_private.bubbles b on b.id = i.bubble_id
                  where i.email = address and i.expires_at > now()), '[]'::jsonb)
  );
end $$;

create function public.bubble_save_name(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  if coalesce(length(btrim(p_name)), 0) not between 1 and 60 then raise exception 'Use a display name of 1–60 characters.'; end if;
  insert into bubble_private.profiles values (auth.uid(), btrim(p_name))
    on conflict (user_id) do update set display_name = excluded.display_name;
end $$;

create function public.bubble_create(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare bid uuid;
begin
  perform bubble_private.verified_email();
  if not exists (select from bubble_private.profiles where user_id = auth.uid()) then raise exception 'Set your display name first.'; end if;
  if coalesce(length(btrim(p_name)), 0) not between 1 and 60 then raise exception 'Use a bubble name of 1–60 characters.'; end if;
  insert into bubble_private.bubbles (name, admin_id) values (btrim(p_name), auth.uid()) returning id into bid;
  insert into bubble_private.members values (bid, auth.uid());
  return bid;
end $$;

create function public.bubble_invite(p_bubble uuid, p_email text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare address text := lower(btrim(p_email)); iid uuid;
begin
  perform bubble_private.verified_email();
  if not exists (select from bubble_private.bubbles where id = p_bubble and admin_id = auth.uid())
    then raise exception 'Only the bubble admin can invite people.'; end if;
  if address is null or length(address) > 254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    then raise exception 'Enter a valid email address.'; end if;
  if exists (select from bubble_private.members m join auth.users u on u.id = m.user_id
             where m.bubble_id = p_bubble and lower(u.email) = address)
    then raise exception 'That person is already a member.'; end if;
  insert into bubble_private.invites (bubble_id, email) values (p_bubble, address)
    on conflict (bubble_id, email) do update set id = excluded.id, expires_at = excluded.expires_at returning id into iid;
  return iid;
end $$;

create function public.bubble_accept(p_invite uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare address text := bubble_private.verified_email(); bid uuid;
begin
  if not exists (select from bubble_private.profiles where user_id = auth.uid()) then raise exception 'Set your display name first.'; end if;
  delete from bubble_private.invites where id = p_invite and email = address and expires_at > now() returning bubble_id into bid;
  if bid is null then raise exception 'No active invitation for this account.'; end if;
  insert into bubble_private.members values (bid, auth.uid()) on conflict do nothing;
end $$;

create function public.bubble_revoke(p_invite uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  delete from bubble_private.invites i using bubble_private.bubbles b
    where i.id = p_invite and b.id = i.bubble_id and b.admin_id = auth.uid();
  if not found then raise exception 'No invitation available to revoke.'; end if;
end $$;

revoke all on function bubble_private.verified_email() from public, anon, authenticated;
revoke all on function public.bubble_account(), public.bubble_save_name(text), public.bubble_create(text),
  public.bubble_invite(uuid,text), public.bubble_accept(uuid), public.bubble_revoke(uuid) from public, anon, authenticated;
grant execute on function public.bubble_account(), public.bubble_save_name(text), public.bubble_create(text),
  public.bubble_invite(uuid,text), public.bubble_accept(uuid), public.bubble_revoke(uuid) to authenticated;
commit;
