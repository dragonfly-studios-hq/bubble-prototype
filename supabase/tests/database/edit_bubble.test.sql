begin;
select no_plan();

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.uid(n int) returns uuid language sql immutable as
  $$ select ('00000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function tests.act_as(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', tests.uid(n), 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create function tests.req(n int) returns uuid language sql immutable as $$ select ('10000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
grant execute on all functions in schema tests to anon, authenticated;

insert into auth.users (id, email, email_confirmed_at) values
  (tests.uid(1), 'ana@example.test', now()), (tests.uid(2), 'ben@example.test', now()), (tests.uid(3), 'cy@example.test', now());
insert into bubble_private.profiles (user_id, display_name) values (tests.uid(1), 'Ana'), (tests.uid(2), 'Ben'), (tests.uid(3), 'Cy');

select tests.act_as(1);
select public.create_bubble('Old name', 'old', tests.req(1));

reset role;
create temp table made as select id from bubble_private.bubbles where name = 'Old name';
grant select on made to authenticated;
insert into bubble_private.members (bubble_id, user_id, role) values ((select id from made), tests.uid(2), 'member');

select tests.act_as(1);
select is(public.update_bubble_details((select id from made), '  New name ', 'new words', 'society') ->> 'name', 'New name', 'a host can rename');
select is((select b ->> 'name' from jsonb_array_elements(public.get_account() -> 'bubbles') b), 'New name', 'the new name shows');
select is((select b ->> 'description' from jsonb_array_elements(public.get_account() -> 'bubbles') b), 'new words', 'the new description shows');
select is((select b ->> 'vibe' from jsonb_array_elements(public.get_account() -> 'bubbles') b), 'society', 'the new vibe shows');
select lives_ok($$select public.update_bubble_details((select id from made), 'New name', '', 'chill')$$, 'a description can be emptied');
select throws_ilike($$select public.update_bubble_details((select id from made), '   ', '', 'chill')$$, '%name%', 'a name is needed');
select throws_ilike($$select public.update_bubble_details((select id from made), repeat('x', 61), '', 'chill')$$, '%name%', 'a name is at most 60 characters');
select throws_ilike($$select public.update_bubble_details((select id from made), 'Fine', repeat('x', 281), 'chill')$$, '%description%', 'a description is at most 280 characters');
select throws_ilike($$select public.update_bubble_details((select id from made), 'Fine', '', 'wild')$$, '%vibe%', 'only chill and society are vibes');

select tests.act_as(2);
select throws_ilike($$select public.update_bubble_details((select id from made), 'Mine now', '', 'chill')$$, '%admin%', 'a plain member cannot edit');

select tests.act_as(3);
select throws_ilike($$select public.update_bubble_details((select id from made), 'Mine now', '', 'chill')$$, '%', 'a stranger cannot edit');

reset role;
select is((select name from bubble_private.bubbles where id = (select id from made)), 'New name', 'refused edits changed nothing');

select * from finish();
rollback;
