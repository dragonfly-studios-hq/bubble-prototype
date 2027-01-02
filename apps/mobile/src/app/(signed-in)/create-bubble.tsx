import { schemas, type BubbleTheme, type BubbleVibe } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { problemOf, setCover, type CoverChoice } from '@/create/bubble';
import { Frame } from '@/create/Frame';
import { InviteStep } from '@/create/InviteStep';
import { CoverStep, DescribeStep, VibeStep } from '@/create/Steps';
import { api } from '@/lib/supabase';
import { pickPhoto } from '@/media/pick';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { useAction } from '@/ui/useAction';

const STEPS = 4;
const TITLES = [
  { title: 'What’s your bubble about?', subtitle: 'A line or two is plenty. We’ll suggest names from it.' },
  { title: 'What’s the vibe?', subtitle: 'It sets the tone of the bubble. You can change it later.' },
  { title: 'Pick a cover', subtitle: 'This is what everyone sees first.' },
  { title: 'Bring your people in', subtitle: 'Invite from your connections, or share a link anywhere.' },
] as const;

/** Four steps: what it is and what to call it, its vibe, its cover, and who to invite. The bubble is made at the end of the third. */
export default function CreateBubble() {
  const router = useRouter();
  const { refresh } = useAccount();
  const making = useAction();
  const [step, setStep] = useState(0);
  const [description, setDescription] = useState('');
  const [name, setName] = useState('');
  const [vibe, setVibe] = useState<BubbleVibe>('chill');
  const [cover, setCover_] = useState<CoverChoice>({ kind: 'theme', theme: 'pearl' });
  const [coverNote, setCoverNote] = useState<string | null>(null);
  const [fieldProblem, setFieldProblem] = useState<string | null>(null);
  const [bubbleId, setBubbleId] = useState<string | null>(null);
  // One id per form, so a retry after a dropped connection returns the same bubble instead of a second one.
  const [requestId] = useState(() => randomUUID());
  const [coverRequestId] = useState(() => randomUUID());

  const finalName = name.trim();
  const tone: BubbleTheme = step >= 2 && cover.kind === 'theme' ? cover.theme : vibe === 'chill' ? 'lagoon' : 'cherry';
  const open = (id: string) => router.replace({ pathname: '/front/[id]', params: { id } });

  async function choosePhoto() {
    setCoverNote(null);
    try {
      const { files, problems } = await pickPhoto();
      if (problems[0]) setCoverNote(problems[0]);
      if (files[0]) setCover_({ kind: 'photo', file: files[0] });
    } catch (error) {
      setCoverNote(error instanceof Error && error.message ? error.message : 'We couldn’t open that photo. Try another one.');
    }
  }

  async function create() {
    const parsed = schemas.createBubbleInput.safeParse({ name: finalName, description, vibe, requestId });
    if (!parsed.success) {
      setFieldProblem(parsed.error.issues[0]?.message ?? 'Check the details and try again.');
      return;
    }
    setFieldProblem(null);
    const done = await making.run(async () => {
      const made = await api.createBubble(parsed.data);
      setBubbleId(made.bubbleId);
      // Made, but a cover that failed is said here, and the button tries it again on the same bubble.
      await setCover(made.bubbleId, cover, coverRequestId).catch((error) => {
        throw new Error(`Your bubble is made, but the cover didn’t save: ${problemOf(error)}`);
      });
      await refresh();
    });
    if (done) setStep(3);
  }

  const back = step > 0 && step < 3 ? () => setStep(step - 1) : undefined;
  const problem = fieldProblem ?? making.problem;

  const footer =
    step === 0 ? (
      <Button label="Next" disabled={finalName === ''} onPress={() => setStep(1)} />
    ) : step === 1 ? (
      <Button label="Next" onPress={() => setStep(2)} />
    ) : step === 2 ? (
      <>
        {problem ? (
          <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 15, textAlign: 'center' }}>
            {problem}
          </Text>
        ) : null}
        <Button label="Create bubble" busy={making.busy} onPress={() => void create()} />
      </>
    ) : undefined;

  return (
    <Frame step={step} steps={STEPS} tone={tone} {...TITLES[step]!} onBack={back} onClose={step < 3 ? () => router.back() : undefined} footer={footer}>
      {step === 0 ? <DescribeStep description={description} onDescription={setDescription} name={name} onName={setName} /> : null}
      {step === 1 ? <VibeStep vibe={vibe} onVibe={setVibe} /> : null}
      {step === 2 ? <CoverStep name={finalName} cover={cover} onCover={setCover_} onPhoto={() => void choosePhoto()} note={coverNote} /> : null}
      {step === 3 && bubbleId ? <InviteStep bubbleId={bubbleId} bubbleName={finalName} onDone={() => open(bubbleId)} /> : null}
    </Frame>
  );
}
