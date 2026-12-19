// A call to action with a little physical feedback: it drifts toward the pointer (magnetic pull), springs back when
// the pointer leaves, and squishes slightly when pressed. Routes stay exactly as before: `to` for app pages,
// `href` for downloads and outside links.
import { motion, useMotionValue, useSpring } from 'motion/react';
import { Link } from 'react-router-dom';
import { useCanTilt } from './prefs.js';

const MotionLink = motion.create(Link);
const SPRING = { stiffness: 260, damping: 16, mass: 0.5 };
const PULL = 0.28;
const LIMIT = 10;

export default function MagneticButton({ to, href, variant = 'lp-primary', className = '', children }) {
  const canTilt = useCanTilt();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, SPRING);
  const sy = useSpring(y, SPRING);
  const clamp = (v) => Math.max(-LIMIT, Math.min(LIMIT, v));

  const props = {
    className: `lp-btn ${variant} ${className}`.trim(),
    style: canTilt ? { x: sx, y: sy } : undefined,
    whileTap: { scale: 0.97 },
    transition: { type: 'spring', stiffness: 500, damping: 24 },
    onPointerMove: (e) => {
      if (!canTilt) return;
      const r = e.currentTarget.getBoundingClientRect();
      x.set(clamp((e.clientX - (r.left + r.width / 2)) * PULL));
      y.set(clamp((e.clientY - (r.top + r.height / 2)) * PULL));
    },
    onPointerLeave: () => {
      x.set(0);
      y.set(0);
    },
  };
  const body = <span className="lp-btn-label">{children}</span>;
  return to ? (
    <MotionLink to={to} {...props}>
      {body}
    </MotionLink>
  ) : (
    <motion.a href={href} {...props}>
      {body}
    </motion.a>
  );
}
