import { toBubbleError, type ChatMessage, type ReactionSummary } from '@bubble/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';

/** One thread, oldest first, from any message in it. A failed refresh keeps what is shown. */
export function useThread(messageId: string, bubbleId: string | undefined) {
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [rootId, setRootId] = useState(messageId);
  const [problem, setProblem] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const thread = await api.getThread(messageId);
      setMessages(thread.messages);
      setRootId(thread.rootId);
      setProblem(null);
    } catch (error) {
      setProblem(toBubbleError(error).message);
    }
  }, [messageId]);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  useLive(['chat', 'lore'], refresh, bubbleId);

  const replace = useCallback((message: ChatMessage) => setMessages((all) => all?.map((m) => (m.id === message.id ? message : m)) ?? null), []);
  const setReactions = useCallback((id: string, reactions: ReactionSummary[]) => setMessages((all) => all?.map((m) => (m.id === id ? { ...m, reactions } : m)) ?? null), []);
  const removed = useCallback((id: string) => setMessages((all) => all?.filter((m) => m.id !== id) ?? null), []);
  const sent = useCallback((message: ChatMessage) => setMessages((all) => [...(all ?? []).filter((m) => m.id !== message.id), message]), []);
  return { messages, rootId, problem, refresh, replace, setReactions, removed, sent };
}
