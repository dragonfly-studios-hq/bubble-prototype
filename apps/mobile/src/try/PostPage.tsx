// TRIAL: one tea or plan, with its replies.
import { useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, ScrollView, Text, View , Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Poll, Tea, Ticket } from './Cards';
import { Page, Tap, Who, type Room } from './parts';
import { Back, None, postMenu, Said, SayBar, t, useGo } from './shared';
import { fromDateString } from '@/events/rules';
import { openAlbum, say, useData } from './store';

export function PostPage({ room, id }: { room: Room; id: string }) {
  const inset = useSafeAreaInsets();
  const { go, back } = useGo();
  const [leaving, setLeaving] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const sent = useRef(false);
  const post = useData(room.id).posts.find((p) => p.id === id);
  if (!post) return <Page theme={room.theme}><View style={{ paddingHorizontal: 18, paddingTop: inset.top + 4 }}><Back onPress={back} /></View>{leaving ? null : <None title="It’s gone" text="Somebody took this post down." />}</Page>;
  return (
    <Page theme={room.theme}>
      <View style={[t.head, { justifyContent: 'space-between', paddingTop: inset.top + 4 }]}>
        <Back onPress={back} />
        <Pressable accessibilityLabel="More" accessibilityRole="button" hitSlop={12} onPress={() => postMenu(room.id, post, go, () => { setLeaving(true); back(); })}><Icon name="ellipsis" size={21} color={colors.ink} /></Pressable>
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView onContentSizeChange={() => { if (sent.current) scroll.current?.scrollToEnd(); sent.current = false; }} ref={scroll} contentContainerStyle={{ gap: 18, padding: 14, paddingBottom: 30 }} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
          {post.kind === 'plan' ? (
            <>
              <Ticket full post={post} room={room} />
              {post.body ? <Text style={[t.body, { paddingHorizontal: 6 }]}>{post.body}</Text> : null}
              {([['In', post.going], ['Not sure', post.unsure]] as const).map(([label, all]) => all.length > 0 ? (
                <View key={label} style={{ gap: 10, paddingHorizontal: 6 }}><Text style={t.when}>{label}</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>{all.map((n) => <View key={n} style={{ alignItems: 'center', gap: 4 }}><Who name={n} size={44} /><Text style={t.when}>{n}</Text></View>)}</View></View>
              ) : null)}
              <Tap icon="photo.on.rectangle" label="Shared album" onPress={() => go({ s: 'album', x: openAlbum(room.id, post.title, post.id, fromDateString(post.date!).getTime()) })} quiet />
            </>
          ) : post.kind === 'poll' ? <Poll full post={post} room={room} /> : <Tea full post={post} room={room} />}
          <View style={{ gap: 16, paddingHorizontal: 6, paddingTop: 4 }}>{post.replies.map((r) => <Pressable key={r.id} onLongPress={() => go({ s: 'line', x: r.text, k: r.by })}><Said reply={r} size={32} /></Pressable>)}</View>
        </ScrollView>
        <View style={{ paddingBottom: Math.max(12, inset.bottom), paddingHorizontal: 14, paddingTop: 8 }}><SayBar hint={`Reply to ${post.by === 'You' ? 'everyone' : post.by}`} onSend={(text) => { sent.current = true; say(room.id, post.id, text); }} /></View>
      </KeyboardAvoidingView>
    </Page>
  );
}
