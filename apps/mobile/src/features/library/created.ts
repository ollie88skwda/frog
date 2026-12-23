// A screen that sent you to "New exercise" waits here for the result, so you come back to where you were.
let waiting: ((id: string) => void) | null = null;
export const expectCreated = (then: (id: string) => void) => {
  waiting = then;
};
export const created = (id: string) => {
  const then = waiting;
  waiting = null;
  then?.(id);
};
