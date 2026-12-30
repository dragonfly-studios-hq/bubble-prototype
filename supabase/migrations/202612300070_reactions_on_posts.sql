begin;

-- Any reaction the chat takes, on posts too: the six, any other emoji, and the words.
do $$
declare src text; fixed text;
begin
  src := pg_get_functiondef('public.set_reaction(uuid, uuid, text, boolean, uuid)'::regprocedure);
  fixed := replace(src, 'if p_reaction not in (''like'', ''love'', ''laugh'', ''wow'', ''sad'', ''celebrate'') then',
    'if p_reaction is null or not bubble_private.is_chat_reaction(p_reaction) then');
  if fixed = src then raise exception 'set_reaction changed shape'; end if;
  execute fixed;

  -- Who gave each one. The heart has its own place on a post, so it is not repeated here.
  src := pg_get_functiondef('bubble_private.front_post_json(bubble_private.posts, uuid)'::regprocedure);
  fixed := replace(src, E'    ''replies'', (select', E'    ''reacts'', (select coalesce(jsonb_object_agg(y.reaction, y.who), ''{}''::jsonb) from (\n'
    || E'      select x.reaction, jsonb_agg(x.user_id order by x.created_at) as who from bubble_private.reactions x\n'
    || E'      where x.post_id = p.id and x.reaction <> ''love'' and not bubble_private.is_blocked(p_viewer, x.user_id) group by x.reaction) y),\n'
    || '    ''replies'', (select');
  if fixed = src then raise exception 'front_post_json changed shape'; end if;
  execute fixed;
end $$;

commit;
