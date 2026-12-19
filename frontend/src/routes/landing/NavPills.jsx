import { MotionConfig, motion } from 'motion/react';
import { useEffect, useState } from 'react';

// The top-bar links with one pill behind them that glides to whatever you point at or tap, then settles on the
// section you are reading.
export default function NavPills({ links, label }) {
  const [hover, setHover] = useState(null);
  const [current, setCurrent] = useState(null);

  useEffect(() => {
    const sections = links.map(([id]) => document.getElementById(id)).filter(Boolean);
    const seen = new Map();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => seen.set(e.target.id, e.isIntersecting));
        setCurrent(links.map(([id]) => id).find((id) => seen.get(id)) ?? null);
      },
      { rootMargin: '-35% 0px -60% 0px' },
    );
    sections.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, [links]);

  const lit = hover ?? current;
  return (
    <MotionConfig reducedMotion="user">
      <nav className="lp-links" aria-label={label} onPointerLeave={() => setHover(null)}>
        {links.map(([id, text]) => (
          <a
            key={id}
            href={`#${id}`}
            className={lit === id ? 'lit' : undefined}
            aria-current={current === id ? 'location' : undefined}
            onPointerEnter={() => setHover(id)}
            onFocus={() => setHover(id)}
            onBlur={() => setHover(null)}
            onClick={() => {
              setCurrent(id);
              setHover(null);
            }}
          >
            {lit === id && (
              <motion.span
                layoutId="lp-nav-pill"
                className="lp-nav-pill"
                transition={{ type: 'spring', stiffness: 520, damping: 40, mass: 0.8 }}
                aria-hidden="true"
              />
            )}
            <span className="lp-link-text">{text}</span>
          </a>
        ))}
      </nav>
    </MotionConfig>
  );
}
