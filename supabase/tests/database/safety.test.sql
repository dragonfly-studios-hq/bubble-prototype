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
create function tests.req(n int) returns uuid language sql immutable as
  $$ select ('30000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function tests.push_count() returns int language sql security definer as
  $$ select count(*)::int from bubble_private.push_jobs $$;
create function tests.signals(n int, scope text) returns int language sql security definer as
  $$ select count(*)::int from realtime.messages where topic = 'user:' || tests.uid(n) and payload ->> 'scope' = scope $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice (admin), 2 Bob, 3 Cara, 4 Dan (member, later alone), 5 Eve (outsider)
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now()
  from (values (1, 'alice'), (2, 'bob'), (3, 'cara'), (4, 'dan'), (5, 'eve')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan'), (5, 'Eve')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000002', 'Solo', tests.uid(4));
insert into tests.kv values ('bubble', 'b0000000-0000-4000-8000-000000000001'),
  ('solo', 'b0000000-0000-4000-8000-000000000002');
insert into bubble_private.members (bubble_id, user_id, role, joined_at) values
  (tests.get('bubble'), tests.uid(1), 'admin', now() - interval '3 days'),
  (tests.get('bubble'), tests.uid(2), 'member', now() - interval '2 days'),
  (tests.get('bubble'), tests.uid(3), 'member', now() - interval '1 day'),
  (tests.get('solo'), tests.uid(4), 'admin', now());
insert into bubble_private.device_tokens (token, user_id, platform) values
  ('ExponentPushToken[alice-phone]', tests.uid(1), 'ios'), ('ExponentPushToken[bob-phone]', tests.uid(2), 'ios');

-- Mute ---------------------------------------------------------------------------------------------------
select tests.act_as(2);
insert into tests.kv select 'post', (public.create_post(tests.get('bubble'), 'update', 'Bob''s post', tests.req(1)))->>'id';
select is(public.list_mutes(), '[]'::jsonb, 'nothing is muted to begin with');
select is(public.set_mute(tests.get('bubble'), true), jsonb_build_array(tests.get('bubble')), 'muting returns the muted bubbles');
select is(public.set_mute(tests.get('bubble'), true), jsonb_build_array(tests.get('bubble')), 'and is safe to repeat');
select throws_ok($$select public.set_mute(tests.get('solo'), true)$$, 'Bubble not found.', 'you cannot mute a bubble you are not in');
select throws_ok($$select public.set_mute(tests.get('bubble'), null)$$, 'Choose mute or unmute.', 'mute needs a clear choice');
select tests.act_as(5);
select throws_ok($$select public.set_mute(tests.get('bubble'), true)$$, 'Bubble not found.', 'an outsider cannot mute it either');
select is(public.list_mutes(), '[]'::jsonb, 'and sees no mutes');

select tests.act_as(1);
select public.add_reply(tests.get('post'), null, 'Alice to Bob', tests.req(2));
reset role;
select is((select count(*)::int from bubble_private.notifications where user_id = tests.uid(2) and kind = 'reply'), 1,
  'a muted bubble still records the notification in the inbox');
select is(tests.push_count(), 0, 'but queues no push');

select tests.act_as(2);
select is(public.set_mute(tests.get('bubble'), false), '[]'::jsonb, 'unmuting empties the list');
select tests.act_as(1);
select public.add_reply(tests.get('post'), null, 'Alice again', tests.req(3));
reset role;
select is(tests.push_count(), 1, 'an unmuted bubble queues push again');

-- Muting after a push is already waiting cancels it.
select tests.act_as(2);
select public.set_mute(tests.get('bubble'), true);
reset role;
select is(public.claim_push_jobs(10), '[]'::jsonb, 'a push queued before the mute is dropped at send time');
select is((select status from bubble_private.push_jobs limit 1), 'dead', 'and marked cancelled');
select tests.act_as(2);
select public.set_mute(tests.get('bubble'), false);

-- Leaving forgets the mute.
select tests.act_as(3);
select public.set_mute(tests.get('bubble'), true);
select public.leave_bubble(tests.get('bubble'));
select is(public.list_mutes(), '[]'::jsonb, 'a mute for a bubble you left is ignored');
reset role;
update bubble_private.members set status = 'active', left_at = null where bubble_id = tests.get('bubble') and user_id = tests.uid(3);
select tests.act_as(3);
select is(public.list_mutes(), jsonb_build_array(tests.get('bubble')), 'and returns if you rejoin before it is swept');
select public.set_mute(tests.get('bubble'), false);

-- Reports on posts and replies ---------------------------------------------------------------------------
select tests.act_as(3);
insert into tests.kv select 'reply', (public.add_reply(tests.get('post'), null, 'Cara says something rude', tests.req(4)))->>'id';
select tests.act_as(2);
select throws_ok($$select public.report_content(tests.get('post'), null, null, 'spam')$$, 'You can’t report your own post. Delete it instead.',
  'you cannot report your own post');
select throws_ok($$select public.report_content(null, null, null, 'spam')$$, 'Choose one thing to report.', 'a report needs a target');
select throws_ok($$select public.report_content(tests.get('post'), tests.get('reply'), null, 'spam')$$, 'Choose one thing to report.',
  'and only one');
select throws_ok($$select public.report_content(null, tests.get('reply'), null, 'boring')$$, 'Choose a reason.', 'the reason must be one we know');
select throws_ok($$select public.report_content(null, tests.get('reply'), null, 'spam', repeat('x', 501))$$, 'Use up to 500 characters of detail.',
  'detail is limited');
insert into tests.kv values ('sig1', tests.signals(1, 'members')::text), ('sig2', tests.signals(2, 'members')::text);
insert into tests.kv select 'report', (public.report_content(null, tests.get('reply'), null, 'harassment', ' rude to me '))->>'id';
select is(public.report_content(null, tests.get('reply'), null, 'harassment')->>'id', tests.get('report')::text,
  'reporting the same thing twice returns the same report');
select tests.act_as(5);
select throws_ok($$select public.report_content(null, tests.get('reply'), null, 'spam')$$, 'Content not found.',
  'an outsider cannot report content they cannot see');
select throws_ok($$select public.list_reports(tests.get('bubble'))$$, 'Only a bubble admin can see reports.', 'or read reports');
select tests.act_as(2);
select throws_ok($$select public.list_reports(tests.get('bubble'))$$, 'Only a bubble admin can see reports.', 'a regular member cannot read them');
select tests.act_as(3);
select throws_ok($$select public.list_reports(tests.get('bubble'))$$, 'Only a bubble admin can see reports.', 'nor can the person reported');
select tests.act_as(1);
select is(jsonb_array_length(public.list_reports(tests.get('bubble'))), 1, 'the admin sees the open report');
select is(public.list_reports(tests.get('bubble')) -> 0 ->> 'excerpt', 'Cara says something rude', 'with what was said');
select is(public.list_reports(tests.get('bubble')) -> 0 ->> 'reason', 'harassment', 'why it was reported');
select is(public.list_reports(tests.get('bubble')) -> 0 -> 'author' ->> 'displayName', 'Cara', 'and who wrote it');
select is(public.list_reports(tests.get('bubble')) -> 0 ->> 'postId', tests.get('post')::text, 'and which post it is under');
select ok(not public.list_reports(tests.get('bubble'))::text ~ 'reporter|Bob', 'but never who reported it');
select is(tests.signals(1, 'members') - (select v::int from tests.kv where k = 'sig1'), 1, 'the admin is told with a live signal');
select is(tests.signals(2, 'members') - (select v::int from tests.kv where k = 'sig2'), 0, 'the reporter is not');
select throws_ok($$select public.resolve_report(tests.get('report'), 'burn')$$, 'Choose remove or keep.', 'resolving needs a known action');
select tests.act_as(2);
select throws_ok($$select public.resolve_report(tests.get('report'), 'remove')$$, 'Only a bubble admin can review reports.', 'a member cannot resolve');
select tests.act_as(1);
select public.resolve_report(tests.get('report'), 'remove');
select is((select count(*)::int from public.get_post(tests.get('post')) g, jsonb_array_elements(g -> 'replies') r
  where r ->> 'id' = tests.get('reply')::text), 0, 'removing deletes the reply');
select is(public.list_reports(tests.get('bubble')), '[]'::jsonb, 'and closes the report');
select lives_ok($$select public.resolve_report(tests.get('report'), 'dismiss')$$, 'resolving again is harmless');

-- Dismissing keeps the content and closes every report about it.
select tests.act_as(2);
insert into tests.kv select 'reply2', (public.add_reply(tests.get('post'), null, 'Fine reply', tests.req(5)))->>'id';
select tests.act_as(3);
insert into tests.kv select 'r3', (public.report_content(null, tests.get('reply2'), null, 'spam'))->>'id';
select tests.act_as(1);
insert into tests.kv select 'r1', (public.report_content(null, tests.get('reply2'), null, 'other'))->>'id';
select tests.act_as(2);
select throws_ok($$select public.report_content(null, tests.get('reply2'), null, 'spam')$$, 'You can’t report your own post. Delete it instead.',
  'you cannot report your own reply');
select tests.act_as(3);
select public.report_content(null, tests.get('reply2'), null, 'other');
select tests.act_as(1);
select is(jsonb_array_length(public.list_reports(tests.get('bubble'))), 2, 'two people reported the reply');
select public.resolve_report(tests.get('r3'), 'dismiss');
select is(public.list_reports(tests.get('bubble')), '[]'::jsonb, 'dismissing closes all of them');
select is((select count(*)::int from public.get_post(tests.get('post')) g, jsonb_array_elements(g -> 'replies') r
  where r ->> 'id' = tests.get('reply2')::text), 1, 'and keeps the reply');
select tests.act_as(3);
select ok(public.report_content(null, tests.get('reply2'), null, 'spam')->>'id' <> tests.get('r3')::text,
  'a closed report does not block reporting again');

-- A report keeps what was reported even if it is edited or deleted.
select tests.act_as(2);
insert into tests.kv select 'post2', (public.create_post(tests.get('bubble'), 'update', 'Original wording', tests.req(6)))->>'id';
select tests.act_as(3);
insert into tests.kv select 'rp', (public.report_content(tests.get('post2'), null, null, 'inappropriate'))->>'id';
select tests.act_as(2);
select public.edit_post(tests.get('post2'), 'Innocent wording', 1);
select tests.act_as(1);
select is((select i ->> 'excerpt' from jsonb_array_elements(public.list_reports(tests.get('bubble'))) i
  where i ->> 'id' = tests.get('rp')::text), 'Innocent wording', 'the admin sees what the post says now');
reset role;
select is((select excerpt from bubble_private.reports where id = tests.get('rp')), 'Original wording',
  'while the report keeps what it said when reported');
select tests.act_as(2);
select public.delete_post(tests.get('post2'));
select tests.act_as(1);
select is((select count(*)::int from jsonb_array_elements(public.list_reports(tests.get('bubble'))) i
  where i ->> 'id' = tests.get('rp')::text), 0, 'a report about deleted content is no longer listed');

select tests.act_as(3);
select throws_ok($$select public.report_content(null, null, tests.get('post'), 'spam')$$, 'Message not found.',
  'an id that is not a message is not found');

-- Report rate limit
reset role;
insert into bubble_private.reports (kind, reporter_id, bubble_id, target_key, reason)
  select 'post', tests.uid(3), tests.get('bubble'), 'post:' || gen_random_uuid(), 'spam' from generate_series(1, 20);
select tests.act_as(3);
select throws_ok($$select public.report_content(tests.get('post'), null, null, 'spam')$$, 'You have sent a lot of reports today. Try again tomorrow.',
  'reports are rate limited');
reset role;
delete from bubble_private.reports where reporter_id = tests.uid(3) and post_id is null and reply_id is null;

-- Reports on private messages ----------------------------------------------------------------------------
select tests.act_as(2);
insert into tests.kv select 'dm', (public.send_dm(tests.uid(3), 'Private words from Bob', tests.req(20))->'message'->>'id');
select tests.act_as(1);
select throws_ok($$select public.report_content(null, null, tests.get('dm'), 'spam')$$, 'Message not found.',
  'a bubble admin who is not in the conversation cannot report it, or learn it exists');
select tests.act_as(2);
select throws_ok($$select public.report_content(null, null, tests.get('dm'), 'spam')$$, 'You can’t report your own message.',
  'you cannot report your own message');
select tests.act_as(3);
insert into tests.kv select 'dmr', (public.report_content(null, null, tests.get('dm'), 'harassment', 'please look'))->>'id';
select is(public.report_content(null, null, tests.get('dm'), 'harassment')->>'id', tests.get('dmr')::text, 'reporting a message is safe to repeat');
select tests.act_as(1);
select ok(not public.list_reports(tests.get('bubble'))::text ilike '%Private words%', 'bubble admins never see a private-message report');
reset role;
select is((select excerpt from bubble_private.reports where id = tests.get('dmr')), 'Private words from Bob', 'the operator queue keeps a copy');
select is(jsonb_array_length(public.operator_reports()), 1, 'and lists it');
select is(public.operator_reports() -> 0 ->> 'excerpt', 'Private words from Bob', 'with the message');
select throws_ok($$select public.close_operator_report(tests.get('dmr'), 'whatever')$$, 'Choose dismissed or actioned.', 'closing needs a known outcome');
select public.close_operator_report(tests.get('dmr'), 'actioned');
select is((select excerpt from bubble_private.reports where id = tests.get('dmr')), null, 'closing deletes the copy of the message');
select is(public.operator_reports(), '[]'::jsonb, 'and empties the queue');
select throws_ok($$select public.close_operator_report(tests.get('dmr'), 'actioned')$$, 'Report not found.', 'a closed report cannot be closed again');

-- Privileges ---------------------------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'public.operator_reports(integer)', 'execute'), 'members cannot read the operator queue');
select ok(not has_function_privilege('authenticated', 'public.prepare_account_deletion(uuid)', 'execute'), 'or prepare a deletion');
select ok(not has_function_privilege('authenticated', 'public.due_account_deletions(integer)', 'execute'), 'or list due deletions');
select ok(not has_function_privilege('anon', 'public.report_content(uuid, uuid, uuid, text, text)', 'execute'), 'signed-out callers cannot report');
select ok(has_function_privilege('service_role', 'public.close_operator_report(uuid, text)', 'execute'), 'the service role can close reports');
select tests.act_as(2);
select throws_ok($$select * from bubble_private.reports$$, '42501', null, 'members cannot read the reports table');
reset role;

-- Account deletion ---------------------------------------------------------------------------------------
select tests.act_as(2);
select is(public.get_account_deletion(), null, 'no deletion is pending to begin with');
select ok(public.request_account_deletion() ->> 'deleteAfter' is not null, 'requesting starts a grace period');
select is(public.request_account_deletion() ->> 'requestedAt', public.get_account_deletion() ->> 'requestedAt',
  'asking again keeps the original date');
select public.cancel_account_deletion();
select is(public.get_account_deletion(), null, 'cancelling withdraws the request');
select public.request_account_deletion();
select tests.act_as(3);
select is(public.get_account_deletion(), null, 'and nobody else sees it');
reset role;

select is(public.due_account_deletions(), '[]'::jsonb, 'nothing is due during the grace period');
select throws_ok($$select public.prepare_account_deletion(tests.uid(2))$$, 'This account has no deletion due.', 'and nothing can be prepared early');
update bubble_private.deletion_requests set requested_at = now() - interval '8 days';
select is(public.due_account_deletions(), jsonb_build_array(tests.uid(2)), 'once the period ends the account is due');

-- Bob's files are detached and his content goes with the account.
insert into bubble_private.media_objects (id, bubble_id, owner_id, content_type, byte_size, state)
  values ('d0000000-0000-4000-8000-000000000001', tests.get('bubble'), tests.uid(2), 'image/jpeg', 1000, 'ready');
insert into bubble_private.attachments (media_id, post_id, position)
  values ('d0000000-0000-4000-8000-000000000001', tests.get('post'), 0);
select public.prepare_account_deletion(tests.uid(2));
select is((select count(*)::int from bubble_private.attachments where media_id = 'd0000000-0000-4000-8000-000000000001'), 0,
  'preparing detaches the files');
select is(jsonb_array_length(public.stale_media()), 1, 'so cleanup can remove them');
select is((select role from bubble_private.members where bubble_id = tests.get('bubble') and user_id = tests.uid(1)), 'admin',
  'and leaves a bubble that already has another admin alone');
select lives_ok($$select public.prepare_account_deletion(tests.uid(2))$$, 'preparing twice is harmless');
delete from auth.users where id = tests.uid(2);
select is((select count(*)::int from bubble_private.profiles where user_id = tests.uid(2)), 0, 'deleting the account removes the profile');
select is((select count(*)::int from bubble_private.posts where id = tests.get('post')), 0, 'and their posts');
select is((select count(*)::int from bubble_private.messages where id = tests.get('dm')), 0, 'and their messages');
select is((select count(*)::int from bubble_private.device_tokens where user_id = tests.uid(2)), 0, 'and their devices');
select is((select count(*)::int from bubble_private.media_objects where id = 'd0000000-0000-4000-8000-000000000001'), 1,
  'but the file record stays until storage is cleaned');
select is((select owner_id from bubble_private.media_objects where id = 'd0000000-0000-4000-8000-000000000001'), null, 'with no owner');
select is(public.stale_media() -> 0 ->> 'id', 'd0000000-0000-4000-8000-000000000001', 'and is listed for cleanup');
select is((select count(*)::int from bubble_private.reports where reporter_id is null), 1, 'reports they filed are kept, without their name');

-- A bubble the person alone administers passes to its longest-standing member.
select tests.act_as(1);
select public.request_account_deletion();
reset role;
update bubble_private.deletion_requests set requested_at = now() - interval '8 days' where user_id = tests.uid(1);
select public.prepare_account_deletion(tests.uid(1));
select is((select role from bubble_private.members where bubble_id = tests.get('bubble') and user_id = tests.uid(3)), 'admin',
  'the longest-standing member takes over as admin');
select is((select status from bubble_private.bubbles where id = tests.get('bubble')), 'active', 'and the bubble stays open');

-- A bubble nobody else is in is closed, with its invitations revoked.
insert into bubble_private.invitations (bubble_id, email, token_digest, invited_by)
  values (tests.get('solo'), 'friend@example.test', sha256('t'::bytea), tests.uid(4));
select tests.act_as(4);
select public.request_account_deletion();
reset role;
update bubble_private.deletion_requests set requested_at = now() - interval '8 days' where user_id = tests.uid(4);
select public.prepare_account_deletion(tests.uid(4));
select is((select status from bubble_private.bubbles where id = tests.get('solo')), 'closed', 'a bubble left with nobody is closed');
select is((select status from bubble_private.invitations where bubble_id = tests.get('solo')), 'revoked', 'and its invitations are revoked');

select * from finish();
rollback;
