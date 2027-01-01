// Whether films say how fast they run (ui-contract speed-mark.ts): the campaign's choice, on unless the game master
// turned it off. The shell sets it, a players' screen from what it was sent, and SpeedMark reads it.
let on = $state(true);
export const speedMarks = {
  get on(): boolean {
    return on;
  },
  set on(v: boolean) {
    on = v;
  },
};
