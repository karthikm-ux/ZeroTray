import { useEffect, useRef } from 'react';

export function usePoll(fn, intervalFor, enabled = true) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const intervalRef = useRef(intervalFor);
  intervalRef.current = intervalFor;
  useEffect(() => {
    if (!enabled) return undefined;
    let timer;
    let stopped = false;
    const tick = async () => {
      try {
        await fnRef.current();
      } finally {
        if (!stopped) timer = setTimeout(tick, intervalRef.current());
      }
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [enabled]);
}

export function queueBackoff() {
  let lastActive = 0;
  return {
    seen(hasJobs) {
      if (hasJobs) lastActive = Date.now();
    },
    interval: () => (Date.now() - lastActive < 60_000 ? 2500 : 9000),
  };
}
