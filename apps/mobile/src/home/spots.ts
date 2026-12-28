export type Spot = { /** The middle, from the left. */ x: number; top: number; size: number };
export type Field = { spots: Spot[]; height: number; width: number; /** How wide a bubble and its name may be. */ room: number };

const TOP = [{ top: 14, size: 92 }, { top: 0, size: 108 }, { top: 26, size: 82 }];
const LOW = [{ top: 160, size: 76 }, { top: 170, size: 84 }, { top: 158, size: 90 }];
const NAME = 26;

// [middle across as a share of the page, top, size] while there are only a few.
const FEW: Record<number, [number, number, number][]> = {
  1: [[0.5, 0, 132]],
  2: [[0.34, 0, 136], [0.74, 44, 92]],
  3: [[0.2, 20, 96], [0.54, 0, 118], [0.84, 36, 80]],
  4: [[0.28, 0, 112], [0.72, 16, 98], [0.25, 168, 84], [0.7, 172, 78]],
  5: [[0.18, 14, 92], [0.5, 0, 108], [0.83, 26, 82], [0.33, 170, 86], [0.68, 164, 80]],
};

/**
 * Where each bubble floats, most important first. Six fit on the page in two rows; from the seventh on, the columns sit a
 * little closer so the next one shows at the edge, and the rest follow it sideways.
 */
export function floatSpots(count: number, page: number): Field {
  const few = FEW[count];
  if (few) {
    const spots = few.map(([x, top, size]) => ({ x: x * page, top, size }));
    // With one row, a name on two lines needs its own space.
    return { spots, height: heightOf(spots) + (count < 4 ? 14 : 0), width: page, room: page * 0.31 };
  }
  const pitch = page * (count > 6 ? 0.285 : 0.32);
  const start = page * (count > 6 ? 0.165 : 0.18);
  const spots = Array.from({ length: count }, (_, i) => {
    const column = i < 6 ? i % 3 : 3 + Math.floor((i - 6) / 2);
    const low = i < 6 ? i > 2 : i % 2 === 1;
    return { x: start + column * pitch, ...(low ? LOW : TOP)[column % 3]! };
  });
  const width = count > 6 ? Math.max(...spots.map((spot) => spot.x)) + start : page;
  return { spots, height: heightOf(spots), width, room: pitch };
}

const heightOf = (spots: Spot[]) => Math.max(...spots.map((spot) => spot.top + spot.size)) + NAME;
