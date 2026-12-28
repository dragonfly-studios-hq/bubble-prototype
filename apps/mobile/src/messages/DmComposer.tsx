import { api } from '@/lib/supabase';
import { AnswerBar } from './AnswerBar';
import { Composer } from './Composer';

export type PrivateReply = { postId: string | null; replyId: string | null; chatId: string | null; label: string };

type Props = {
  recipientId: string;
  recipientName: string;
  /** Set when this message answers a post, a reply or a chat message; the person can drop it to send an ordinary message. */
  replyingTo: PrivateReply | null;
  onDropReply(): void;
  onSent(sent: Awaited<ReturnType<typeof api.sendDm>>): void;
};

/** Writes to one person. */
export function DmComposer({ recipientId, recipientName, replyingTo, onDropReply, onSent }: Props) {
  return (
    <Composer
      target={{ recipientId }}
      name={recipientName}
      scope={`${replyingTo?.postId ?? ''}|${replyingTo?.replyId ?? ''}|${replyingTo?.chatId ?? ''}`}
      context={
        replyingTo ? (
          <AnswerBar
            title={`Replying privately to ${replyingTo.label}. Only ${recipientName} will see this.`}
            dropLabel="Send as an ordinary message instead"
            onDrop={onDropReply}
          />
        ) : null
      }
      onSend={async (draft) => {
        const source = replyingTo ? { postId: replyingTo.postId, replyId: replyingTo.replyId, chatId: replyingTo.chatId } : null;
        onSent(await api.sendDm({ recipientId, ...draft, source }));
        if (replyingTo) onDropReply();
      }}
    />
  );
}
