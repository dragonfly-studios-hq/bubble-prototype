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
create function tests.act_as(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', tests.uid(n), 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice, 2 Bob, 3 Cara, 4 Dan, 5 Eve (unverified), 6 Frank
insert into auth.users (id, email, email_confirmed_at) values
  (tests.uid(1), 'alice@example.test', now()), (tests.uid(2), 'bob@example.test', now()),
  (tests.uid(3), 'cara@example.test', now()), (tests.uid(4), 'dan@example.test', now()),
  (tests.uid(5), 'eve@example.test', null), (tests.uid(6), 'frank@example.test', now());

-- Access boundaries ---------------------------------------------------------------------------------
set local role anon;
select throws_like($$select public.get_account()$$, '%permission denied%', 'anonymous callers cannot read accounts');
reset role;
select tests.act_as(5);
select throws_ilike($$select public.save_profile('Eve')$$, '%verified email%', 'unverified email cannot create a profile');
reset role;
select tests.act_as(1);
select throws_like($$select * from bubble_private.members$$, '%permission denied%', 'clients cannot read private tables');
select throws_ilike($$select public.create_bubble('Early', '', gen_random_uuid())$$, '%display name%', 'a profile is required to create a bubble');

-- Creating a bubble ---------------------------------------------------------------------------------
select public.save_profile('Alice');
insert into tests.kv select 'bubble', (public.create_bubble('Saturday Brunch', 'Weekend plans', '10000000-0000-4000-8000-000000000001'::uuid))->>'bubbleId';
select is((public.get_account()->'bubbles'->0->>'role'), 'admin', 'the creator becomes the first admin');
select is((public.get_account()->'bubbles'->0->'members'->0->>'displayName'), 'Alice', 'the creator is listed as a member');
select is((public.create_bubble('Saturday Brunch', 'Weekend plans', '10000000-0000-4000-8000-000000000001'::uuid))->>'bubbleId',
  (select v from tests.kv where k = 'bubble'), 'retrying a request id returns the original bubble');
select is(jsonb_array_length(public.get_account()->'bubbles'), 1, 'the retry created no duplicate');
select throws_ilike($$select public.create_bubble('Other', '', '10000000-0000-4000-8000-000000000001'::uuid)$$,
  '%different input%', 'a request id cannot be reused with different input');

-- Invitations ---------------------------------------------------------------------------------------
insert into tests.kv select 'first', (public.create_invite(tests.get('bubble'), '  BOB@example.test '))->>'token';
insert into tests.kv select 'second', (public.create_invite(tests.get('bubble'), 'bob@example.test'))->>'token';
select is(jsonb_array_length(public.get_account()->'bubbles'->0->'invitations'), 1, 'reissuing keeps one pending invitation');
select is(public.get_account()->'bubbles'->0->'invitations'->0->>'email', 'bob@example.test', 'the invited address is normalized');
select throws_ilike($$select public.create_invite(tests.get('bubble'), 'not-an-email')$$, '%valid email%', 'invalid addresses are rejected');
reset role;

select tests.act_as(2);
select public.save_profile('Bob');
select throws_ilike($$select public.accept_invite((select v from tests.kv where k = 'first'))$$,
  '%No active invitation%', 'a reissued link no longer works');
select is(public.get_account((select v from tests.kv where k = 'second'))->'invitations'->0->>'fromLink', 'true',
  'the recipient sees which pending invitation matches the link');
select is(public.get_account()->'invitations'->0->>'bubbleName', 'Saturday Brunch', 'the recipient sees limited invitation details');
reset role;

select tests.act_as(3);
select public.save_profile('Cara');
select throws_ilike($$select public.accept_invite((select v from tests.kv where k = 'second'))$$,
  '%No active invitation%', 'a forwarded link fails for a different email');
select is(jsonb_array_length(public.get_account()->'invitations'), 0, 'other accounts see no invitation');
select throws_ilike($$select public.create_invite(tests.get('bubble'), 'dan@example.test')$$,
  '%Only a bubble admin%', 'a non-member cannot invite');
reset role;

select tests.act_as(2);
select lives_ok($$select public.accept_invite((select v from tests.kv where k = 'second'))$$, 'the invited person accepts by link');
select is(public.get_account()->'bubbles'->0->>'role', 'member', 'an invitee joins as a member');
select throws_ilike($$select public.accept_invite((select v from tests.kv where k = 'second'))$$,
  '%No active invitation%', 'a link cannot be reused');
select throws_ilike($$select public.accept_invite()$$, '%invitation link or%', 'acceptance needs a token or an id');
select is(jsonb_array_length(public.get_account()->'bubbles'->0->'invitations'), 0, 'members do not see sent invitations');
reset role;

-- Expiry, revocation and decline --------------------------------------------------------------------
select tests.act_as(1);
insert into tests.kv select 'cara', (public.create_invite(tests.get('bubble'), 'cara@example.test'))->>'invitationId';
reset role;
update bubble_private.invitations set expires_at = now() - interval '1 second' where id = tests.get('cara');
select tests.act_as(3);
select throws_ilike($$select public.accept_invite(null, tests.get('cara'))$$, '%No active invitation%', 'an expired invitation cannot be accepted');
select is(jsonb_array_length(public.get_account()->'invitations'), 0, 'an expired invitation is hidden');
reset role;

select tests.act_as(1);
insert into tests.kv select 'dan', (public.create_invite(tests.get('bubble'), 'dan@example.test'))->>'invitationId';
reset role;
select tests.act_as(2);
select throws_ilike($$select public.revoke_invite(tests.get('dan'))$$, '%No invitation available%', 'a member cannot revoke invitations');
reset role;
select tests.act_as(1);
select lives_ok($$select public.revoke_invite(tests.get('dan'))$$, 'an admin revokes an invitation');
reset role;
select tests.act_as(4);
select public.save_profile('Dan');
select throws_ilike($$select public.accept_invite(null, tests.get('dan'))$$, '%No active invitation%', 'a revoked invitation cannot be accepted');
reset role;
select tests.act_as(1);
insert into tests.kv select 'dan2', (public.create_invite(tests.get('bubble'), 'dan@example.test'))->>'invitationId';
reset role;
select tests.act_as(4);
select lives_ok($$select public.decline_invite(tests.get('dan2'))$$, 'the recipient declines');
select throws_ilike($$select public.accept_invite(null, tests.get('dan2'))$$, '%No active invitation%', 'a declined invitation cannot be accepted');
reset role;

-- Referrals -----------------------------------------------------------------------------------------
select tests.act_as(2);
select is(public.refer(tests.get('bubble'), 'dan@example.test')->>'status', 'pending', 'a member refers someone');
select is(public.refer(tests.get('bubble'), 'alice@example.test')->>'status', 'pending', 'referring an existing member gets the same answer');
select throws_ilike($$select public.review_referral(gen_random_uuid(), 'approve')$$, '%No referral available%', 'members cannot review referrals');
reset role;
select tests.act_as(3);
select throws_ilike($$select public.refer(tests.get('bubble'), 'x@example.test')$$, '%Bubble not found%', 'a non-member cannot refer');
reset role;
select tests.act_as(1);
select is(jsonb_array_length(public.get_account()->'bubbles'->0->'referrals'), 1, 'admins see exactly one pending referral');
select is(public.get_account()->'bubbles'->0->'referrals'->0->>'referredBy', 'Bob', 'admins see who referred the person');
insert into tests.kv select 'referral', public.get_account()->'bubbles'->0->'referrals'->0->>'id';
insert into tests.kv select 'dan3', (public.review_referral(tests.get('referral'), 'approve'))->>'invitationId';
select throws_ilike($$select public.review_referral(tests.get('referral'), 'approve')$$, '%No referral available%', 'a referral is reviewed only once');
reset role;
select tests.act_as(4);
select lives_ok($$select public.accept_invite(null, tests.get('dan3'))$$, 'approval creates an invitation the referred person accepts');
reset role;
select tests.act_as(2);
select public.refer(tests.get('bubble'), 'cara@example.test');
reset role;
select tests.act_as(1);
select is(public.review_referral((select (r->>'id')::uuid from jsonb_array_elements(public.get_account()->'bubbles'->0->'referrals') r), 'decline')->>'status',
  'declined', 'an admin declines a referral');
select is(jsonb_array_length(public.get_account()->'bubbles'->0->'referrals'), 0, 'a declined referral leaves the queue');
reset role;
select tests.act_as(2);
select lives_ok($$select public.refer(tests.get('bubble'), 'r' || n || '@example.test') from generate_series(1, 10) n$$, 'a member can queue ten referrals');
select throws_ilike($$select public.refer(tests.get('bubble'), 'r11@example.test')$$, '%too many pending referrals%', 'the eleventh pending referral is refused');
reset role;
delete from bubble_private.referrals;

-- Admin limits --------------------------------------------------------------------------------------
-- Members now: Alice (admin), Bob, Dan. Cara and Frank join to reach five.
select tests.act_as(1);
insert into tests.kv select 'cara2', (public.create_invite(tests.get('bubble'), 'cara@example.test'))->>'token';
insert into tests.kv select 'frank', (public.create_invite(tests.get('bubble'), 'frank@example.test'))->>'token';
reset role;
select tests.act_as(3);
select public.accept_invite((select v from tests.kv where k = 'cara2'));
reset role;
select tests.act_as(6);
select public.save_profile('Frank');
select public.accept_invite((select v from tests.kv where k = 'frank'));
select throws_ilike($$select public.set_member_role(tests.get('bubble'), tests.uid(6), 'admin')$$, '%Only a bubble admin%', 'a member cannot assign admins');
reset role;
select tests.act_as(1);
select lives_ok($$select public.set_member_role(tests.get('bubble'), tests.uid(2), 'admin')$$, 'a second admin is added');
select lives_ok($$select public.set_member_role(tests.get('bubble'), tests.uid(4), 'admin')$$, 'a third admin is added');
select throws_ilike($$select public.set_member_role(tests.get('bubble'), tests.uid(3), 'admin')$$, '%at most three admins%', 'a fourth admin is refused');
select throws_ilike($$select public.set_member_role(tests.get('bubble'), tests.uid(1), 'owner')$$, '%admin or member%', 'unknown roles are refused');
select lives_ok($$select public.set_member_role(tests.get('bubble'), tests.uid(4), 'member')$$, 'an admin is demoted');
select lives_ok($$select public.set_member_role(tests.get('bubble'), tests.uid(2), 'member')$$, 'a second demotion works while one admin remains');
select throws_ilike($$select public.set_member_role(tests.get('bubble'), tests.uid(1), 'member')$$, '%at least one admin%', 'the last admin cannot be demoted');
select throws_ilike($$select public.leave_bubble(tests.get('bubble'))$$, '%another member%', 'the last admin cannot leave without a successor');
select throws_ilike($$select public.leave_bubble(tests.get('bubble'), tests.uid(1))$$, '%another member%', 'an admin cannot name themselves successor');
select throws_ilike($$select public.leave_bubble(tests.get('bubble'), tests.uid(5))$$, '%another member%', 'the successor must be an active member');
reset role;

-- Removal and rejoining -----------------------------------------------------------------------------
select tests.act_as(2);
select throws_ilike($$select public.remove_member(tests.get('bubble'), tests.uid(3))$$, '%Only a bubble admin%', 'a member cannot remove people');
reset role;
select tests.act_as(1);
select throws_ilike($$select public.remove_member(tests.get('bubble'), tests.uid(1))$$, '%Use leave%', 'an admin removes themselves by leaving');
select lives_ok($$select public.remove_member(tests.get('bubble'), tests.uid(3))$$, 'an admin removes a member');
reset role;
select tests.act_as(3);
select is(jsonb_array_length(public.get_account()->'bubbles'), 0, 'a removed member no longer sees the bubble');
select throws_ilike($$select public.create_invite(tests.get('bubble'), 'z@example.test')$$, '%Only a bubble admin%', 'a removed member has no rights');
select throws_ilike($$select public.refer(tests.get('bubble'), 'z@example.test')$$, '%Bubble not found%', 'a removed member cannot refer');
reset role;
select tests.act_as(1);
insert into tests.kv select 'cara3', (public.create_invite(tests.get('bubble'), 'cara@example.test'))->>'token';
reset role;
select tests.act_as(3);
select lives_ok($$select public.accept_invite((select v from tests.kv where k = 'cara3'))$$, 'a removed member can rejoin with a new invitation');
select is(public.get_account()->'bubbles'->0->>'role', 'member', 'a rejoining member is not an admin');
reset role;

-- Profiles reveal only shared bubble names ----------------------------------------------------------
select tests.act_as(2);
select public.create_bubble('Private B', '', '10000000-0000-4000-8000-000000000002'::uuid);
reset role;
select tests.act_as(1);
select is(public.get_profile(tests.uid(2))->'sharedBubbles', '["Saturday Brunch"]'::jsonb, 'only shared bubble names are disclosed');
select is(public.get_profile(tests.uid(1))->>'displayName', 'Alice', 'a member can read their own profile');
reset role;
select tests.act_as(6);
select public.create_bubble('Frank Only', '', '10000000-0000-4000-8000-000000000003'::uuid);
reset role;
select tests.act_as(5);
select throws_ilike($$select public.get_profile(tests.uid(1))$$, '%verified email%', 'unverified accounts cannot read profiles');
reset role;
insert into auth.users (id, email, email_confirmed_at) values (tests.uid(7), 'gina@example.test', now());
select tests.act_as(7);
select public.save_profile('Gina');
select throws_ilike($$select public.get_profile(tests.uid(2))$$, '%Profile not available%', 'strangers cannot read a profile');
reset role;

-- Leaving and closing -------------------------------------------------------------------------------
select tests.act_as(1);
select lives_ok($$select public.leave_bubble(tests.get('bubble'), tests.uid(2))$$, 'the last admin leaves by transferring the role');
select is(jsonb_array_length(public.get_account()->'bubbles'), 0, 'the former admin no longer sees the bubble');
reset role;
select tests.act_as(2);
select is((select r->>'role' from jsonb_array_elements(public.get_account()->'bubbles') r where r->>'name' = 'Saturday Brunch'), 'admin',
  'the successor is now an admin');
insert into tests.kv select 'late', (public.create_invite(tests.get('bubble'), 'late@example.test'))->>'invitationId';
reset role;
select tests.act_as(4);
select throws_ilike($$select public.close_bubble(tests.get('bubble'))$$, '%Only a bubble admin%', 'a member cannot close the bubble');
reset role;
select tests.act_as(2);
select lives_ok($$select public.close_bubble(tests.get('bubble'))$$, 'an admin closes the bubble');
select throws_ilike($$select public.create_invite(tests.get('bubble'), 'later@example.test')$$, '%Bubble not found%', 'a closed bubble accepts no invitations');
reset role;
select is((select status from bubble_private.invitations where id = tests.get('late')), 'revoked', 'closing revokes pending invitations');

select * from finish();
rollback;
