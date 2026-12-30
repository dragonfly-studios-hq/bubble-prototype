// TRIAL: the bubble as a front page instead of a chat. It works, but saves on this phone only. Never merged.
import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Appearance } from 'react-native';
import { useAccount } from '@/account/AccountProvider';
import { setCardLook } from '@/looks/cardLook';
import { themeOf } from '@/looks/looks';
import { AlbumPage } from '@/try/AlbumPage';
import { Front } from '@/try/Front';
import { ItemPage } from '@/try/ItemPage';
import { PlanPage } from '@/try/PlanPage';
import { PollPage } from '@/try/PollPage';
import { PostPage } from '@/try/PostPage';
import { ROOMS, type Room } from '@/try/parts';
import type { Params } from '@/try/shared';
import { TeaPage } from '@/try/TeaPage';
import { LinePage, Write } from '@/try/Write';

export default function Try() {
  const p = useLocalSearchParams<Params>();
  useEffect(() => {
    if (p.mode) Appearance.setColorScheme(p.mode as 'dark');
  }, [p.mode]);
  useEffect(() => {
    if (p.card) setCardLook(p.card as 'soap');
  }, [p.card]);
  const { account } = useAccount();
  const own = account?.bubbles.find((bubble) => bubble.id === p.id);
  const room: Room = own ? { id: own.id, name: own.name, look: own.look, theme: themeOf(own.id, own.look) } : ROOMS.friends!;
  if (p.s === 'tea') return <TeaPage room={room} />;
  if (p.s === 'poll') return <PollPage room={room} />;
  if (p.s === 'plan') return <PlanPage room={room} />;
  if (p.s === 'write') return <Write room={room} />;
  if (p.s === 'line') return <LinePage room={room} text={p.x} by={p.k} />;
  if (p.s === 'post') return <PostPage room={room} id={p.x!} />;
  if (p.s === 'item') return <ItemPage room={room} id={p.x!} />;
  if (p.s === 'album') return <AlbumPage room={room} id={p.x!} />;
  return <Front key={`${p.s}${p.y}`} own={!!own} room={room} tab={p.s === 'lists' || p.s === 'lore' ? p.s : 'lately'} y={Number(p.y ?? 0)} />;
}
