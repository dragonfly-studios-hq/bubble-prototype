begin;
select no_plan();

create schema tests;
create table tests.kv (k text primary key, v text);
grant usage on schema tests to anon, authenticated;
grant all on tests.kv to authenticated;
create function tests.uid(n int) returns uuid language sql immutable as
  $$ select ('00000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function tests.get(key text) returns uuid language sql stable as
  $$ select v::uuid from tests.kv where k = key $$;
create function tests.txt(key text) returns text language sql stable as
  $$ select v from tests.kv where k = key $$;
create function tests.act_as(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', tests.uid(n), 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create function tests.req(n int) returns uuid language sql immutable as
  $$ select ('30000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function tests.inv_id(token text) returns text language sql stable security definer as
  $$ select id::text from bubble_private.invitations where token_digest = sha256(convert_to(token, 'UTF8')) $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice (host of Brunch), 2 Bob and 3 Cara (members), 4 Dan and 5 Eve (outsiders)
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now()
  from (values (1, 'alice'), (2, 'bob'), (3, 'cara'), (4, 'dan'), (5, 'eve')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan'), (5, 'Eve')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1));
insert into tests.kv values ('bubble', 'b0000000-0000-4000-8000-000000000001');
insert into bubble_private.members (bubble_id, user_id, role, joined_at) values
  (tests.get('bubble'), tests.uid(1), 'admin', now() - interval '3 days'),
  (tests.get('bubble'), tests.uid(2), 'member', now() - interval '2 days'),
  (tests.get('bubble'), tests.uid(3), 'member', now() - interval '1 day');

-- Creating a link ------------------------------------------------------------------------------------------
select tests.act_as(2);
select throws_ok($$select public.create_invite_link(tests.get('bubble'))$$, 'Only a bubble admin can invite people.',
  'a member cannot create an invite link');
select tests.act_as(4);
select throws_ok($$select public.create_invite_link(tests.get('bubble'))$$, 'Only a bubble admin can invite people.',
  'neither can an outsider');

select tests.act_as(1);
insert into tests.kv select 'link1', public.create_invite_link(tests.get('bubble'))->>'token';
select public.create_invite_link(tests.get('bubble'));
insert into tests.kv select 'link1id', tests.inv_id(tests.txt('link1'));
select matches(tests.txt('link1'), '^[0-9a-f]{64}$', 'the token is 64 hex characters');
select is((select jsonb_array_length(public.get_account(null) -> 'bubbles' -> 0 -> 'invitations')), 2,
  'the host sees both pending links');
select is(public.get_account(null) -> 'bubbles' -> 0 -> 'invitations' -> 0 ->> 'kind', 'link', 'and they are marked as links');
select is(public.get_account(null) -> 'bubbles' -> 0 -> 'invitations' -> 0 -> 'email', 'null'::jsonb, 'with no email');
reset role;
select is((select expires_at::date from bubble_private.invitations where id = tests.get('link1id')),
  (now() + interval '7 days')::date, 'a link lasts 7 days');
select is((select invited_by from bubble_private.invitations where id = tests.get('link1id')), tests.uid(1),
  'and remembers the host who made it');
-- Keep only link1 for the rest of the link tests.
update bubble_private.invitations set status = 'revoked', resolved_at = now() where id <> tests.get('link1id');

-- Opening a link claims it ---------------------------------------------------------------------------------
select tests.act_as(5);
select is(public.get_account(tests.txt('link1')) -> 'invitations', '[]'::jsonb, 'an unclaimed link is not listed by itself');
select is(public.claim_invite_link(tests.txt('link1')), jsonb_build_object('invitationId', tests.get('link1id')),
  'opening the link claims it');
select is(public.claim_invite_link(tests.txt('link1')), jsonb_build_object('invitationId', tests.get('link1id')),
  'claiming again is harmless');
select is(public.get_account(tests.txt('link1')) -> 'invitations' -> 0 ->> 'bubbleName', 'Brunch', 'it now shows in Invitations');
select is(public.get_account(tests.txt('link1')) -> 'invitations' -> 0 ->> 'invitedBy', 'Alice', 'from the host who made it');
select is(public.get_account(tests.txt('link1')) -> 'invitations' -> 0 -> 'fromLink', 'true'::jsonb, 'and is flagged as the opened link');
select is(public.get_account(null) -> 'invitations' -> 0 -> 'fromLink', 'false'::jsonb, 'but not once the app no longer holds the token');

select tests.act_as(4);
select throws_ok($$select public.claim_invite_link(tests.txt('link1'))$$,
  'That invitation link can’t be used. It may have expired or already been used.', 'someone else cannot claim a claimed link');
select throws_ok($$select public.join_with_link(tests.txt('link1'))$$,
  'That invitation link can’t be used. It may have expired or already been used.', 'or join with it');
select throws_ok($$select public.accept_invite(tests.txt('link1'), null)$$, 'No active invitation for this account.',
  'or accept it');
select throws_ok($$select public.decline_invite(tests.get('link1id'), 'nope')$$, 'No active invitation for this account.',
  'or decline it');
select throws_ok($$select public.claim_invite_link('not-a-token')$$,
  'That invitation link can’t be used. It may have expired or already been used.', 'a made-up token reads the same');
select throws_ok($$select public.claim_invite_link(null)$$,
  'That invitation link can’t be used. It may have expired or already been used.', 'and so does a missing one');

-- Declining with a reason -----------------------------------------------------------------------------------
select tests.act_as(5);
select throws_ok($$select public.decline_invite(tests.get('link1id'), repeat('x', 145))$$, 'Keep the reason to 144 characters.',
  'a reason is capped at 144 characters');
select lives_ok($$select public.decline_invite(tests.get('link1id'), repeat('x', 144))$$, 'exactly 144 is fine');
reset role;
update bubble_private.invitations set status = 'pending', resolved_at = null, decline_reason = null, responder_id = null
  where id = tests.get('link1id');
select tests.act_as(5);
select lives_ok($$select public.decline_invite(tests.get('link1id'), '  Not for me, thanks  ')$$, 'declining works');
select is(public.get_account(null) -> 'invitations', '[]'::jsonb, 'and clears the invitation');
select throws_ok($$select public.claim_invite_link(tests.txt('link1'))$$,
  'That invitation link can’t be used. It may have expired or already been used.', 'a declined link is used up');

select tests.act_as(1);
select ok(jsonb_path_exists(public.get_account(null) -> 'bubbles' -> 0 -> 'inviteReplies',
  '$[*] ? (@.reason == "Not for me, thanks" && @.name == "Eve")'), 'the host sees the trimmed reason and who sent it');
select is(jsonb_array_length(public.get_account(null) -> 'bubbles' -> 0 -> 'invitations'), 0, 'the link is no longer pending');
select tests.act_as(2);
select is(public.get_account(null) -> 'bubbles' -> 0 -> 'inviteReplies', '[]'::jsonb, 'a member who is not a host sees no replies');
reset role;
select is((select decline_reason from bubble_private.invitations where id = tests.get('link1id')), 'Not for me, thanks',
  'the reason is stored without the padding');

-- Declining without a reason stores nothing.
select tests.act_as(1);
insert into tests.kv select 'link2', public.create_invite_link(tests.get('bubble'))->>'token';
select tests.act_as(5);
select public.claim_invite_link(tests.txt('link2'));
select public.decline_invite((public.get_account(null) -> 'invitations' -> 0 ->> 'id')::uuid, '   ');
reset role;
select is((select count(*)::int from bubble_private.invitations where status = 'declined' and decline_reason is null), 1,
  'a blank reason is stored as nothing');

-- Joining by pasting a link --------------------------------------------------------------------------------
select tests.act_as(1);
insert into tests.kv select 'link3', public.create_invite_link(tests.get('bubble'))->>'token';
select tests.act_as(4);
select is(public.join_with_link(tests.txt('link3')), jsonb_build_object('bubbleId', tests.get('bubble')), 'pasting a link joins');
select ok(jsonb_path_exists(public.get_account(null) -> 'bubbles' -> 0 -> 'members',
  '$[*] ? (@.displayName == "Dan" && @.role == "member")'), 'as a member');
select tests.act_as(5);
select throws_ok($$select public.join_with_link(tests.txt('link3'))$$,
  'That invitation link can’t be used. It may have expired or already been used.', 'a link works once');
select tests.act_as(1);
select is(jsonb_array_length(public.get_account(null) -> 'bubbles' -> 0 -> 'invitations'), 0, 'and is no longer pending for the host');

-- A member opening a link to their own bubble gets a plain message, and the link stays usable.
insert into tests.kv select 'link4', public.create_invite_link(tests.get('bubble'))->>'token';
select tests.act_as(2);
select throws_ok($$select public.join_with_link(tests.txt('link4'))$$, 'You’re already in that bubble.',
  'a member cannot use a link to their own bubble');
select tests.act_as(5);
select is(public.join_with_link(tests.txt('link4')), jsonb_build_object('bubbleId', tests.get('bubble')),
  'and it was not used up by that');

-- Expired, revoked and closed -----------------------------------------------------------------------------
select tests.act_as(1);
insert into tests.kv select 'link5', public.create_invite_link(tests.get('bubble'))->>'token';
insert into tests.kv select 'link5id', tests.inv_id(tests.txt('link5'));
reset role;
update bubble_private.invitations set expires_at = now() - interval '1 minute' where id = tests.get('link5id');
select tests.act_as(3);
select throws_ok($$select public.claim_invite_link(tests.txt('link5'))$$,
  'That invitation link can’t be used. It may have expired or already been used.', 'an expired link cannot be used');
select tests.act_as(1);
insert into tests.kv select 'link6', public.create_invite_link(tests.get('bubble'))->>'token';
insert into tests.kv select 'link6id', tests.inv_id(tests.txt('link6'));
select lives_ok($$select public.revoke_invite(tests.get('link6id'))$$, 'the host can revoke a link');
select tests.act_as(5);
select throws_ok($$select public.claim_invite_link(tests.txt('link6'))$$,
  'That invitation link can’t be used. It may have expired or already been used.', 'a revoked link cannot be used');

-- Email invitations still work, and carry a reason too ----------------------------------------------------
select tests.act_as(1);
select public.create_invite(tests.get('bubble'), 'zed@example.test');
reset role;
insert into auth.users (id, email, email_confirmed_at) values (tests.uid(6), 'zed@example.test', now());
insert into bubble_private.profiles (user_id, display_name) values (tests.uid(6), 'Zed');
select tests.act_as(6);
select is(jsonb_array_length(public.get_account(null) -> 'invitations'), 1, 'an email invitation is still listed by address');
select lives_ok($$select public.decline_invite((public.get_account(null) -> 'invitations' -> 0 ->> 'id')::uuid, 'Too busy')$$,
  'and can be declined with a reason');
select tests.act_as(1);
select ok(jsonb_path_exists(public.get_account(null) -> 'bubbles' -> 0 -> 'inviteReplies',
  '$[*] ? (@.reason == "Too busy" && @.name == "Zed")'), 'which the host sees');

-- Hosting limit ----------------------------------------------------------------------------------------------
select tests.act_as(5);
select lives_ok($$select public.create_bubble('One', '', tests.req(1))$$, 'a person can host a bubble');
select lives_ok($$select public.create_bubble('Two', '', tests.req(2))$$, 'two');
select lives_ok($$select public.create_bubble('Three', '', tests.req(3))$$, 'three');
select throws_ok($$select public.create_bubble('Four', '', tests.req(4))$$,
  'You can host at most three bubbles. Hand one over or close it first.', 'but not a fourth');
select lives_ok($$select public.create_bubble('Three', '', tests.req(3))$$, 'repeating an earlier request still replays');
select is((select public.get_account(null) -> 'hosting'), '3'::jsonb, 'the account says how many you host');

reset role;
-- Dan and Bob already host three bubbles each.
insert into bubble_private.bubbles (id, name, created_by)
  select ('b1000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'Hosted ' || n, tests.uid(n / 10)
  from generate_series(41, 43) n union all
  select ('b1000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'Hosted ' || n, tests.uid(2)
  from generate_series(21, 23) n;
insert into bubble_private.members (bubble_id, user_id, role)
  select ('b1000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, tests.uid(n / 10), 'admin'
  from generate_series(41, 43) n union all
  select ('b1000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, tests.uid(2), 'admin'
  from generate_series(21, 23) n;
select is(bubble_private.hosted_count(tests.uid(4)), 3, 'Dan hosts three');
select tests.act_as(1);
select throws_ok($$select public.set_member_role(tests.get('bubble'), tests.uid(4), 'admin')$$,
  'That person already hosts three bubbles.', 'a host cannot be made a fourth bubble''s host');
select lives_ok($$select public.set_member_role(tests.get('bubble'), tests.uid(3), 'admin')$$, 'someone with free seats can');
select lives_ok($$select public.set_member_role(tests.get('bubble'), tests.uid(3), 'member')$$, 'and be set back');
select throws_ok($$select public.leave_bubble(tests.get('bubble'), tests.uid(4))$$,
  'That member already hosts three bubbles. Choose someone else.', 'a bubble cannot be handed to someone at the limit');
select lives_ok($$select public.leave_bubble(tests.get('bubble'), tests.uid(3))$$, 'but can be handed to someone else');
reset role;
select is((select role from bubble_private.members where bubble_id = tests.get('bubble') and user_id = tests.uid(3)), 'admin',
  'who becomes its host');

-- Deleting an account passes a bubble to the first member with a free seat, skipping those at the limit.
insert into bubble_private.members (bubble_id, user_id, role, joined_at)
  values (tests.get('bubble'), tests.uid(1), 'member', now() - interval '30 days')
  on conflict (bubble_id, user_id) do update set status = 'active', role = 'member', joined_at = now() - interval '30 days';
update bubble_private.members set role = 'member' where bubble_id = tests.get('bubble') and user_id = tests.uid(3);
update bubble_private.members set role = 'admin' where bubble_id = tests.get('bubble') and user_id = tests.uid(1);
insert into bubble_private.deletion_requests (user_id, requested_at) values (tests.uid(1), now() - interval '8 days');
select is(bubble_private.hosted_count(tests.uid(2)), 3, 'Bob, who joined next, is at the limit');
select lives_ok($$select public.prepare_account_deletion(tests.uid(1))$$, 'preparing the deletion works');
select is((select role from bubble_private.members where bubble_id = tests.get('bubble') and user_id = tests.uid(2)), 'member',
  'Bob is skipped');
select is((select role from bubble_private.members where bubble_id = tests.get('bubble') and user_id = tests.uid(3)), 'admin',
  'the next member takes over');
select is((select status from bubble_private.bubbles where id = tests.get('bubble')), 'active', 'and the bubble stays open');

select * from finish();
rollback;
