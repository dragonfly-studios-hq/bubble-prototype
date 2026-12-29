import type { ReportTarget } from '@bubble/shared';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { AlbumPage } from '@/front/AlbumPage';
import { Report } from '@/front/Cards';
import { Front } from '@/front/Front';
import { ItemPage } from '@/front/ItemPage';
import { Page, type Room } from '@/front/parts';
import { PostPage } from '@/front/PostPage';
import { Back, None, useGo, type Params } from '@/front/shared';
import { useFront } from '@/front/store';
import { LinePage, Write } from '@/front/Write';
import { api } from '@/lib/supabase';
import { themeOf } from '@/looks/looks';
import { ReportSheet } from '@/safety/ReportSheet';
import { colors } from '@/theme';

/** Everything inside one bubble: its front page, and each thing you can open or write from there. */
export default function FrontScreen() {
  const { id, s, k, x } = useLocalSearchParams<{ id: string } & Params>();
  const inset = useSafeAreaInsets();
  const { back } = useGo();
  const { account } = useAccount();
  const { data, status, problem, refresh } = useFront(id);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const bubble = account?.bubbles.find((b) => b.id === id);
  const newest = data.posts.length;
  // Only a marker for the dot on the main page, so failing is fine. What arrives while it is open has been seen too.
  useEffect(() => {
    if (status === 'ready') void api.markBubbleSeen(id).catch(() => undefined);
  }, [id, status, newest]);

  if (!bubble) return account ? <Redirect href="/" /> : null;
  // A merge lasts one night: it has a chat and a plan, and nothing to keep.
  if (bubble.merge) return <Redirect href={{ pathname: '/feed/[id]', params: { id } }} />;
  const room: Room = { ...bubble, theme: themeOf(bubble.id, bubble.look) };

  if (status !== 'ready') {
    return (
      <Page theme={room.theme}>
        <View style={{ paddingHorizontal: 18, paddingTop: inset.top + 4 }}><Back onPress={back} /></View>
        {status === 'error' ? <None action="Try again" onAction={() => void refresh()} text={problem ?? ''} title="That didn’t load" /> : <ActivityIndicator accessibilityLabel="Loading" color={colors.brand} style={{ paddingTop: 120 }} />}
      </Page>
    );
  }
  const screen = () => {
    if (s === 'write') return <Write first={k as 'rec' | undefined} room={room} />;
    if (s === 'line') return <LinePage by={k} room={room} text={x} />;
    if (s === 'post' && x) return <PostPage id={x} room={room} />;
    if (s === 'item' && x) return <ItemPage id={x} room={room} />;
    if (s === 'album' && x) return <AlbumPage id={x} room={room} />;
    return <Front data={data} key={s} onRefresh={refresh} room={room} tab={s === 'lists' || s === 'lore' ? s : 'lately'} />;
  };
  return (
    <Report.Provider value={setReporting}>
      {screen()}
      <ReportSheet onClose={() => setReporting(null)} target={reporting} />
    </Report.Provider>
  );
}
