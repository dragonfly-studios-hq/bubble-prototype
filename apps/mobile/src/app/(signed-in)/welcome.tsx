import { Tour } from '@/welcome/Tour';
import { useTour } from '@/welcome/TourProvider';

/** Between choosing a name and landing on Home: what a bubble is for. Finishing it, or skipping, lets the gate through. */
export default function Welcome() {
  const { finish } = useTour();
  return <Tour onDone={finish} />;
}
