import { floatSpots } from '@/home/spots';

const PAGE = 393;

describe('where bubbles float', () => {
  it('fits up to six on the page, and lets more follow sideways with the next one showing', () => {
    for (let count = 1; count <= 6; count += 1) {
      const { spots, width } = floatSpots(count, PAGE);
      expect(spots).toHaveLength(count);
      expect(width).toBe(PAGE);
      for (const { x, size } of spots) {
        expect(x - size / 2).toBeGreaterThanOrEqual(0);
        expect(x + size / 2).toBeLessThanOrEqual(PAGE);
      }
    }
    const { spots, width } = floatSpots(7, PAGE);
    expect(width).toBeGreaterThan(PAGE);
    expect(spots[6]!.x - spots[6]!.size / 2).toBeLessThan(PAGE - 16);
  });

  it('never lets two bubbles touch, however many there are', () => {
    for (let count = 1; count <= 40; count += 1) {
      const { spots, height, width } = floatSpots(count, PAGE);
      spots.forEach((a, i) => {
        expect(a.top + a.size).toBeLessThan(height);
        expect(a.x + a.size / 2).toBeLessThanOrEqual(width);
        for (const b of spots.slice(i + 1)) {
          expect(Math.hypot(a.x - b.x, a.top + a.size / 2 - b.top - b.size / 2)).toBeGreaterThan((a.size + b.size) / 2);
        }
      });
    }
  });

  it('keeps the first six in place as more arrive, so the most important stay in view', () => {
    const at = (count: number) => floatSpots(count, PAGE).spots.slice(0, 6);
    expect(at(20)).toEqual(at(7));
  });
});
