/** The first letter or emoji of a bubble's name, drawn inside a bubble that has no photo. Empty when the name has nothing to show. */
export function initialOf(name: string): string {
  const first = Array.from(name.trim())[0];
  return first ? first.toUpperCase() : '';
}
