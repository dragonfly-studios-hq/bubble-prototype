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
create function tests.names(j jsonb) returns text language sql immutable as
  $$ select coalesce(string_agg(x ->> 'displayName', ',' order by x ->> 'displayName'), '') from jsonb_array_elements(j) x $$;
create function tests.invitation_of(a int, b int) returns uuid language sql security definer as
  $$ select id from bubble_private.invitations where bubble_id = 'b0000000-0000-4000-8000-000000000001'
     and invited_user = tests.uid(b) and invited_by = tests.uid(a) and status = 'pending' $$;
create function tests.notified(n int) returns int language sql security definer as
  $$ select count(*)::int from bubble_private.notifications where user_id = tests.uid(n) and kind = 'invitation' $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice hosts Brunch (Bob is in it) and Hiking (Cara and Erin are in it). 4 Dan is alone in Chess.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now()
  from (values (1, 'alice'), (2, 'bob'), (3, 'cara'), (4, 'dan'), (5, 'erin')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan'), (5, 'Erin')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000002', 'Hiking', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000003', 'Chess', tests.uid(4));
insert into bubble_private.members (bubble_id, user_id, role) values
  ('b0000000-0000-4000-8000-000000000001', tests.uid(1), 'admin'), ('b0000000-0000-4000-8000-000000000001', tests.uid(2), 'member'),
  ('b0000000-0000-4000-8000-000000000002', tests.uid(1), 'admin'), ('b0000000-0000-4000-8000-000000000002', tests.uid(3), 'member'),
  ('b0000000-0000-4000-8000-000000000002', tests.uid(5), 'member'),
  ('b0000000-0000-4000-8000-000000000003', tests.uid(4), 'admin');

-- Who a host can add ------------------------------------------------------------------------------------------
select tests.act_as(1);
select is(tests.names(public.list_invite_candidates('b0000000-0000-4000-8000-000000000001')), 'Cara,Erin',
  'a host can add connections who are not already in the bubble, and nobody else');
select tests.act_as(2);
select throws_ilike($$select public.list_invite_candidates('b0000000-0000-4000-8000-000000000001')$$, '%admin%', 'only a host sees the candidates');
select throws_ilike($$select public.invite_connection('b0000000-0000-4000-8000-000000000001', tests.uid(3))$$, '%admin%', 'and only a host can add');

-- Adding ---------------------------------------------------------------------------------------------------------
select tests.act_as(1);
select throws_ilike($$select public.invite_connection('b0000000-0000-4000-8000-000000000001', tests.uid(4))$$, 'Person not found%',
  'a stranger cannot be added');
select throws_ilike($$select public.invite_connection('b0000000-0000-4000-8000-000000000001', tests.uid(2))$$, '%already a member%',
  'nor can someone who is already in');
select throws_ilike($$select public.invite_connection('b0000000-0000-4000-8000-000000000001', null)$$, 'Person not found%', 'nor nobody');
select ok((public.invite_connection('b0000000-0000-4000-8000-000000000001', tests.uid(3))) ? 'invitationId', 'adding a connection works');
select ok(not (public.invite_connection('b0000000-0000-4000-8000-000000000001', tests.uid(5))) ? 'token', 'and no link or token comes back');
select throws_ilike($$select public.invite_connection('b0000000-0000-4000-8000-000000000001', tests.uid(3))$$, '%already has a pending%',
  'asking twice is refused');
select is(tests.names(public.list_invite_candidates('b0000000-0000-4000-8000-000000000001')), '', 'invited people drop out of the candidates');
select is((select string_agg(i ->> 'kind' || ':' || (i ->> 'name'), ',' order by i ->> 'name')
    from jsonb_array_elements(public.get_account() -> 'bubbles' -> 0 -> 'invitations') i),
  'person:Cara,person:Erin', 'the hosts see who was asked');

-- The invitee -----------------------------------------------------------------------------------------------------
select tests.act_as(3);
select is(public.get_account() -> 'invitations' -> 0 ->> 'bubbleName', 'Brunch', 'it appears in their Invitations');
select is(public.get_account() -> 'invitations' -> 0 ->> 'invitedBy', 'Alice', 'from the host who asked');
select is(public.get_account() -> 'invitations' -> 0 -> 'bubble' ->> 'name', 'Brunch', 'with the look of the bubble');
select ok((public.get_account() -> 'invitations' -> 0 ->> 'members')::int > 0, 'and how many are in it');
select ok(not (public.get_account() -> 'invitations' -> 0)::text like '%displayName%', 'but not who they are');
select is(tests.notified(3), 1, 'and they are notified');
select tests.act_as(2);
select is(jsonb_array_length(public.get_account() -> 'invitations'), 0, 'nobody else sees it');
select throws_ilike($$select public.accept_invite(null, tests.invitation_of(1, 3))$$, 'No active invitation%', 'nobody else can accept it');

select tests.act_as(3);
select is(public.accept_invite(null, tests.invitation_of(1, 3)) ->> 'bubbleId', 'b0000000-0000-4000-8000-000000000001', 'accepting joins the bubble');
select is((select count(*)::int from jsonb_array_elements(public.get_account() -> 'bubbles') b where b ->> 'name' = 'Brunch'), 1,
  'and it shows in their bubbles');
select is(jsonb_array_length(public.get_account() -> 'invitations'), 0, 'and nothing is left pending for them');

-- Declining and revoking ----------------------------------------------------------------------------------------
select tests.act_as(5);
select lives_ok($$select public.decline_invite(tests.invitation_of(1, 5), 'Too busy')$$, 'declining works');
select tests.act_as(1);
select is((public.get_account() -> 'bubbles' -> 0 -> 'inviteReplies' -> 0) ->> 'reason', 'Too busy', 'the host sees the reason');
select is(tests.names(public.list_invite_candidates('b0000000-0000-4000-8000-000000000001')), 'Erin', 'and can ask again');
select ok((public.invite_connection('b0000000-0000-4000-8000-000000000001', tests.uid(5))) ? 'invitationId', 'asking again works');
select lives_ok($$select public.revoke_invite(tests.invitation_of(1, 5))$$, 'a host can withdraw it');
select tests.act_as(5);
select is(jsonb_array_length(public.get_account() -> 'invitations'), 0, 'and it leaves their Invitations');

-- Blocking ----------------------------------------------------------------------------------------------------------
select public.set_block(tests.uid(1), true);
select tests.act_as(1);
select is(tests.names(public.list_invite_candidates('b0000000-0000-4000-8000-000000000001')), '', 'someone who blocked the host is not offered');
select throws_ilike($$select public.invite_connection('b0000000-0000-4000-8000-000000000001', tests.uid(5))$$, 'Person not found%',
  'and cannot be added');

select * from finish();
rollback;
