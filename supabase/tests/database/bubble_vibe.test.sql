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

insert into auth.users (id, email, email_confirmed_at) values (tests.uid(1), 'ana@example.test', now());
insert into bubble_private.profiles (user_id, display_name) values (tests.uid(1), 'Ana');

select tests.act_as(1);
select is(public.get_account() -> 'bubbles' -> 0, null, 'no bubbles yet');
select lives_ok($$select public.create_bubble('Plain', '', tests.req(1))$$, 'a bubble can be made without saying a vibe');
select lives_ok($$select public.create_bubble('Fancy', '', tests.req(2), 'society')$$, 'a bubble can be made a society');
select lives_ok($$select public.create_bubble('Loose', '', tests.req(3), 'chill')$$, 'a bubble can be made chill');
select is((select b ->> 'vibe' from jsonb_array_elements(public.get_account() -> 'bubbles') b where b ->> 'name' = 'Plain'), 'chill', 'no vibe means chill');
select is((select b ->> 'vibe' from jsonb_array_elements(public.get_account() -> 'bubbles') b where b ->> 'name' = 'Fancy'), 'society', 'the vibe is kept');
select throws_ilike($$select public.create_bubble('Odd', '', tests.req(4), 'wild')$$, '%vibe%', 'only chill and society are vibes');
select throws_ilike($$select public.create_bubble('Odd', '', tests.req(4), null)$$, '%vibe%', 'a vibe cannot be null');
select throws_ilike($$select public.create_bubble('Fancy', '', tests.req(2), 'chill')$$, '%request%', 'the same request with another vibe is not the same request');
select is((public.create_bubble('Fancy', '', tests.req(2), 'society')) ->> 'bubbleId',
  (select b ->> 'id' from jsonb_array_elements(public.get_account() -> 'bubbles') b where b ->> 'name' = 'Fancy'), 'retrying the same request returns the same bubble');

select * from finish();
rollback;
