// The rules of a press on a touch screen, without timers or the page, so they can be tested.
// Held still long enough, a press ticks the row; moved first, it was a scroll; a click right after a hold is dropped.
// Taken from Kumbara's table, where these rules settled four bugs on real phones.

/** How far a finger may drift, in pixels, before a hold counts as a scroll. */
export const MOVE_CANCEL_THRESHOLD = 10;

export interface Press {
  down: (x: number, y: number) => void;
  /** "cancelled" when the move turned the hold into a scroll; moves after the hold never cancel it. */
  move: (x: number, y: number) => "cancelled" | "holding";
  /** The hold time passed. False when a scroll already cancelled it. */
  fire: () => boolean;
  held: () => boolean;
  end: () => void;
  /** True for the one click that follows a hold, which must not open the row. */
  swallowClick: () => boolean;
}

export function createPress(): Press {
  let held = false;
  let cancelled = false;
  let x0 = 0;
  let y0 = 0;
  return {
    down: (x, y) => {
      held = false;
      cancelled = false;
      x0 = x;
      y0 = y;
    },
    move: (x, y) => {
      if (held) return "holding";
      if (Math.hypot(x - x0, y - y0) > MOVE_CANCEL_THRESHOLD) {
        cancelled = true;
        return "cancelled";
      }
      return "holding";
    },
    fire: () => {
      if (cancelled) return false;
      held = true;
      return true;
    },
    held: () => held,
    end: () => {
      cancelled = true;
    },
    swallowClick: () => {
      if (!held) return false;
      held = false;
      return true;
    },
  };
}
