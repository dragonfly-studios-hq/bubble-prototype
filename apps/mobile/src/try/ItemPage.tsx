// TRIAL: one thing on a list. Everyone who has tried it slides once, and the score is all of them together.
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { Page, Pic, Slide, Tap, Who, wordFor, type Room } from './parts';
import { sortOf } from './read';
import { Back, None, t, useGo, type Params } from './shared';
import { editItem, ME, names, ranked, rate, scoreOf, toggle, useData } from './store';

export function ItemPage({ room, id }: { room: Room; id: string }) {
  const inset = useSafeAreaInsets();
  const { back } = useGo();
  const data = useData(room.id);
  const item = data.items.find((i) => i.id === id);
  const mine = item?.ratings.find((r) => r.by === ME);
  const [rating, setRating] = useState(useLocalSearchParams<Params>().k === 'rate');
  const [value, setValue] = useState(mine?.n ?? 8);
  const [text, setText] = useState(mine?.text ?? '');
  if (!item) return <Page theme={room.theme}><View style={{ paddingHorizontal: 18, paddingTop: inset.top + 4 }}><Back onPress={back} /></View><None title="It’s gone" text="Somebody took this off the list." /></Page>;
  const others = item.ratings.filter((r) => r.by !== item.by).map((r) => r.by);
  const place = ranked(data.items, item.list).findIndex((i) => i.id === id) + 1;
  const wanted = item.want.includes(ME);
  const replies = data.posts.filter((p) => p.itemId === id).flatMap((p) => p.replies);
  const save = () => {
    editItem(room.id, id, (i) => rate(i, value, text.trim()));
    setRating(false);
  };
  return (
    <Page theme={room.theme}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingBottom: 30, paddingTop: item.photo ? 0 : inset.top + 4 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
          {item.photo ? <Pic id={item.photo} style={{ height: 330, width: '100%' }} /> : <View style={{ height: 44 }} />}
          <View style={{ paddingHorizontal: 20 }}>
            <View style={{ alignItems: 'flex-end', flexDirection: 'row', gap: 16, paddingTop: 20 }}>
              <View style={{ flex: 1, gap: 4 }}><Text style={t.when}>No. {place} in {item.list}</Text><Text style={t.big}>{item.title}</Text></View>
              <Text style={t.huge}>{(scoreOf(item) ?? 0).toFixed(1)}</Text>
            </View>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, paddingBottom: 12, paddingTop: 20 }}>
              <Who name={item.by} size={30} />
              <Text style={t.said}><Text style={{ fontWeight: '700' }}>{item.by === ME ? 'Your find.' : `${item.by}’s find.`}</Text> {others.length > 0 ? `${names(others)} rated it too.` : 'Nobody else has rated it yet.'}</Text>
            </View>
            {item.ratings.map((r, i) => (
              <View key={r.by} style={[t.row, i > 0 && t.rule, { paddingVertical: 14 }]}>
                <Who name={r.by} size={36} />
                <View style={{ flex: 1, gap: 2 }}><Text style={t.name}>{r.by}</Text><Text style={t.said}>{r.text || wordFor(r.n)}</Text></View>
                <Text style={t.score}>{r.n.toFixed(1)}</Text>
              </View>
            ))}
            {item.want.length > 0 ? <Text style={[t.when, { paddingTop: 12 }]}>{names(item.want)} {item.want.length === 1 && !wanted ? 'wants' : 'want'} to</Text> : null}
            {replies.map((r) => <View key={r.id} style={{ flexDirection: 'row', gap: 9, paddingTop: 16 }}><Who name={r.by} size={24} /><Text style={t.said}><Text style={{ fontWeight: '700' }}>{r.by}</Text>  {r.text}</Text></View>)}
          </View>
        </ScrollView>
        <View style={[t.dock, { paddingBottom: Math.max(14, inset.bottom) }]}>
          {rating ? (
            <View style={{ gap: 12 }}>
              <Slide onChange={setValue} theme={room.theme} value={value} />
              <TextInput accessibilityLabel="Say why" maxLength={200} onChangeText={setText} placeholder="Say why, if you like" placeholderTextColor={colors.quiet} style={{ color: colors.ink, fontSize: 17, minHeight: 40 }} value={text} />
              <Tap label={mine ? 'Update my rating' : 'Add my rating'} onPress={save} />
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Tap icon={mine ? 'checkmark' : undefined} label={mine ? `You gave it ${mine.n.toFixed(1)}` : sortOf(item.list).done} onPress={() => setRating(true)} quiet={!!mine} wide />
              {mine ? null : <Tap icon={wanted ? 'bookmark.fill' : 'bookmark'} label={wanted ? 'Saved' : 'Want to'} onPress={() => editItem(room.id, id, (i) => ({ ...i, want: toggle(i.want) }))} quiet wide />}
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
      <View style={{ left: 14, position: 'absolute', top: inset.top + 4 }}>{item.photo ? <View style={{ backgroundColor: colors.card, alignItems: 'center', borderRadius: 22, height: 44, justifyContent: 'center', width: 44 }}><Back center onPress={back} /></View> : <Back onPress={back} />}</View>
    </Page>
  );
}
