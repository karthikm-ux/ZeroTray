// Shared motion preferences for the landing page. Every hook starts false, so the pre-rendered HTML and the first
// browser render match, then updates once the browser can answer.
import { useEffect, useState } from 'react';

export function useMedia(query) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mq = matchMedia(query);
    const update = () => setMatches(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return matches;
}

export const useReducedMotion = () => useMedia('(prefers-reduced-motion: reduce)');

// 3D tilt, magnetic pull and the like: only with a mouse or trackpad, and only when motion is welcome. Touch
// screens keep plain, smooth scrolling.
export function useCanTilt() {
  const fine = useMedia('(hover: hover) and (pointer: fine)');
  const reduced = useReducedMotion();
  return fine && !reduced;
}

// True while the element is on screen; used to pause loops nobody can see.
export function useInView(ref, rootMargin = '0px') {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, rootMargin]);
  return inView;
}

// Steps through `count` stages every `ms` while `running`. Choosing a stage by hand pauses the loop for a while.
export function useCycle(count, ms, running) {
  const [index, setIndex] = useState(0);
  const [pausedUntil, setPausedUntil] = useState(0);
  useEffect(() => {
    if (!running) return;
    const wait = Math.max(ms, pausedUntil - Date.now());
    const timer = setTimeout(() => setIndex((i) => (i + 1) % count), wait);
    return () => clearTimeout(timer);
  }, [index, count, ms, running, pausedUntil]);
  const choose = (i) => {
    setIndex(i);
    setPausedUntil(Date.now() + 8000);
  };
  return [index, choose];
}
