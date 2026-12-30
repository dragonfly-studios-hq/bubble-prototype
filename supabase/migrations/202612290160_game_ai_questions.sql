begin;

-- Questions written by the AI wait in the same line as the host's own. The host's go first, then these, then the bank.
-- The edge function that writes them runs as the service, so these two calls are for it alone and check the host again.

do $$
declare src text; fixed text;
begin
  src := pg_get_functiondef('bubble_private.question_for(uuid, date)'::regprocedure);
  fixed := replace(src, 'and not skipped order by created_at, id limit 1', 'and not skipped order by (source = ''host'') desc, created_at, id limit 1');
  if fixed = src then raise exception 'question_for changed shape'; end if;
  execute fixed;
end $$;

-- What the writer needs to know: the theme, the questions it must not repeat, and how many more fit in the line.
create function public.game_ai_brief(p_user uuid, p_game uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g bubble_private.games; room integer;
begin
  select * into g from bubble_private.games where id = p_game;
  if g.id is null or not bubble_private.is_admin(g.bubble_id, p_user) then raise exception 'Game not found.'; end if;
  if g.kind <> 'question' or g.status <> 'active' then raise exception 'This game takes no more questions.'; end if;
  room := 60 - (select count(*) from bubble_private.game_questions where game_id = p_game and day is null and not skipped);
  return jsonb_build_object('theme', g.theme, 'room', greatest(room, 0),
    'avoid', coalesce((select jsonb_agg(q.question order by q.created_at desc) from (
      select question, created_at from bubble_private.game_questions where game_id = p_game order by created_at desc limit 40) q), '[]'::jsonb));
end $$;

-- Adds the questions that pass every check again here. Anything odd is skipped rather than failing the batch.
create function public.queue_ai_questions(p_user uuid, p_game uuid, p_items jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare g bubble_private.games; item jsonb; text_ text; opts text[]; o jsonb; ans integer; made integer := 0; room integer; ok boolean;
begin
  select * into g from bubble_private.games where id = p_game;
  if g.id is null or not bubble_private.is_admin(g.bubble_id, p_user) then raise exception 'Game not found.'; end if;
  if g.kind <> 'question' or g.status <> 'active' then raise exception 'This game takes no more questions.'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' then return 0; end if;
  room := 60 - (select count(*) from bubble_private.game_questions where game_id = p_game and day is null and not skipped);
  for item in select * from jsonb_array_elements(p_items) loop
    exit when made >= least(room, 10);
    ok := jsonb_typeof(item -> 'question') = 'string' and jsonb_typeof(item -> 'options') = 'array' and jsonb_typeof(item -> 'answer') = 'number';
    continue when not ok;
    text_ := btrim(item ->> 'question');
    continue when char_length(text_) not between 1 and 200;
    continue when jsonb_array_length(item -> 'options') not between 2 and 4;
    opts := '{}';
    ok := true;
    for o in select * from jsonb_array_elements(item -> 'options') loop
      if jsonb_typeof(o) <> 'string' or char_length(btrim(o #>> '{}')) not between 1 and 80 then ok := false; exit; end if;
      opts := array_append(opts, btrim(o #>> '{}'));
    end loop;
    continue when not ok;
    ans := (item ->> 'answer')::numeric::integer;
    continue when ans < 0 or ans >= cardinality(opts) or (item ->> 'answer')::numeric <> ans;
    continue when (select count(distinct lower(x)) from unnest(opts) x) <> cardinality(opts);
    continue when exists (select from bubble_private.game_questions where game_id = p_game and lower(question) = lower(text_));
    insert into bubble_private.game_questions (game_id, source, question, options, answer, created_at)
      values (p_game, 'ai', text_, opts, ans, now() + made * interval '1 millisecond');
    made := made + 1;
  end loop;
  return made;
end $$;

revoke all on function public.game_ai_brief(uuid, uuid), public.queue_ai_questions(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.game_ai_brief(uuid, uuid), public.queue_ai_questions(uuid, uuid, jsonb) to service_role;

commit;
