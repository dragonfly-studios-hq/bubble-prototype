// One post, with its replies.
import { Redirect } from 'expo-router';
import { use, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, ScrollView, Text, View , Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Celebrate } from './Celebrate';
import { Report, Ticket } from './Cards';
import { isLine, Line, postFlavor } from './Line';
import { Page, Tap, Who, type Room } from './parts';
import { PollCard } from './Poll';
import { Recommend } from './Recommend';
import { Back, postMenu, Said, SayBar, t, useGo } from './shared';
import { ME, nameOf, say, sayWithRec, useData } from './store';

export function PostPage({ room, id }: { room: Room; id: string }) {
  const inset = useSafeAreaInsets();
  const moves = useGo();
  const { go, back, person } = moves;
  const report = use(Report);
  const [leaving, setLeaving] = useState(false);
  const [recommending, setRecommending] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const sent = useRef(false);
  const data = useData(room.id);
  const post = data.posts.find((p) => p.id === id);
  const album = data.albums.find((a) => a.id === post?.eventId);
  const lists = [...new Set(data.items.map((i) => i.list))].filter(Boolean);
  const flavor = post ? postFlavor(post, data) : null;
  const canRecommend = !!post && post.by !== ME && flavor?.kind === 'question';
  // Older posts, and ones made in the chat, aren't on the front page. Their own screen shows them, or says they are gone.
  if (!post) return leaving ? <Page room={room}>{null}</Page> : <Redirect href={{ pathname: '/post/[postId]', params: { postId: id } }} />;
  return (
    <Page room={room}>
      <View style={[t.head, { justifyContent: 'space-between', paddingTop: inset.top + 4 }]}>
        <Back onPress={back} />
        <Pressable accessibilityLabel="More" accessibilityRole="button" hitSlop={12} onPress={() => postMenu(room.id, post, moves, report, () => { setLeaving(true); back(); })}><Icon name="ellipsis" size={21} color={colors.ink} /></Pressable>
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView onContentSizeChange={() => { if (sent.current) scroll.current?.scrollToEnd(); sent.current = false; }} ref={scroll} contentContainerStyle={{ gap: 18, padding: 14, paddingBottom: 30 }} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
          {post.kind === 'plan' ? (
            <>
              <Ticket full post={post} room={room} />
              {post.body ? <Text style={[t.body, { paddingHorizontal: 6 }]}>{post.body}</Text> : null}
              {([['In', post.going], ['Not sure', post.unsure]] as const).map(([label, all]) => all.length > 0 ? (
                <View key={label} style={{ gap: 10, paddingHorizontal: 6 }}><Text style={t.when}>{label}</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>{all.map((n) => <Pressable accessibilityRole="button" key={n} onPress={() => person(n)} style={{ alignItems: 'center', gap: 4 }}><Who id={n} size={44} /><Text style={t.when}>{nameOf(n)}</Text></Pressable>)}</View></View>
              ) : null)}
              {album ? <Tap icon="photo.on.rectangle" label="Shared album" onPress={() => go({ s: 'album', x: album.id })} quiet /> : null}
            </>
          ) : post.poll ? <PollCard full post={post} room={room} /> : !isLine(post, data) && flavor ? <Celebrate flavor={flavor} full post={post} room={room} /> : <Line data={data} full post={post} room={room} />}
          <View style={{ gap: 16, paddingHorizontal: 6, paddingTop: 4 }}>{post.replies.map((r) => <Said key={r.id} reply={r} size={32} />)}</View>
        </ScrollView>
        <View style={{ gap: 10, paddingBottom: Math.max(12, inset.bottom), paddingHorizontal: 14, paddingTop: 8 }}>
          {recommending ? (
            <Recommend lists={lists} onClose={() => { setRecommending(false); sent.current = true; }} onSend={({ thing, list, score, text }) => { sent.current = true; return sayWithRec(room.id, post.id, text || `Try ${thing}`, { thing, list, score }); }} suggested="" />
          ) : canRecommend ? (
            <Tap icon="star.fill" label="Recommend something" onPress={() => setRecommending(true)} />
          ) : null}
          <SayBar hint={`Reply to ${post.by === ME ? 'everyone' : nameOf(post.by)}`} onSend={(text) => { sent.current = true; return say(room.id, post.id, text); }} />
        </View>
      </KeyboardAvoidingView>
    </Page>
  );
}
