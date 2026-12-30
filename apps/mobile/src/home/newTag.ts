/** The words on a bubble's unread tag: the count, kept short so it fits. Nothing when nothing is new. */
export const newTag = (count: number) => (count <= 0 ? null : count > 9 ? '9+' : String(count));
