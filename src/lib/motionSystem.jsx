import React from 'react';
import { motion, AnimatePresence, MotionConfig, useReducedMotion, useScroll, useSpring } from 'framer-motion';

export const ELZ_EASE = [0.22, 1, 0.36, 1];
export const ELZ_SPRING = { type: 'spring', stiffness: 380, damping: 32, mass: 0.85 };
export const ELZ_SPRING_GENTLE = { type: 'spring', stiffness: 280, damping: 28, mass: 0.9 };

export const elzFadeUp = {
  hidden: { opacity: 0, y: 18 },
  visible: (i = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.42, delay: Math.min(i * 0.045, 0.36), ease: ELZ_EASE }
  }),
  exit: { opacity: 0, y: -10, transition: { duration: 0.18, ease: ELZ_EASE } }
};

export const elzScaleIn = {
  hidden: { opacity: 0, scale: 0.94, y: 10 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: ELZ_SPRING
  },
  exit: { opacity: 0, scale: 0.96, y: 8, transition: { duration: 0.16, ease: ELZ_EASE } }
};

/**
 * Root motion provider respecting user prefers-reduced-motion automatically.
 */
export function ElzMotionProvider({ children }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ ease: ELZ_EASE, duration: 0.32 }}>
      {children}
    </MotionConfig>
  );
}

/**
 * Ultra-thin GPU-composited reading/browsing progress hairline pinned at top of viewport.
 */
export function MotionScrollProgressBar({ className = '' }) {
  const prefersReduced = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 220, damping: 30, restDelta: 0.001 });
  if (prefersReduced) return null;
  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX, transformOrigin: '100% 50%' }}
      className={`fixed top-0 inset-x-0 h-[2.5px] z-[70] pointer-events-none bg-gradient-to-l from-[#0071E3] via-[#38BDF8] to-[#6366F1] ${className}`}
    />
  );
}

/**
 * Smooth page/view transition wrapper for storefront & admin views.
 */
export function MotionPageTransition({ viewKey, children, className = '' }) {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={viewKey}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.24, ease: ELZ_EASE }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/**
 * Scroll-triggered section reveal with GPU-only transform + opacity.
 */
export function MotionReveal({ children, className = '', delay = 0, y = 18 }) {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.08 }}
      transition={{ duration: 0.44, delay, ease: ELZ_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Staggered container for grids & card rails.
 */
export function MotionStaggerGrid({ children, className = '', stagger = 0.045 }) {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.05 }}
      variants={{
        hidden: {},
        visible: { transition: { staggerChildren: stagger } }
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function MotionStaggerItem({ children, className = '' }) {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 16 },
        visible: { opacity: 1, y: 0, transition: { duration: 0.36, ease: ELZ_EASE } }
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Tactile interactive card with subtle lift on hover & gentle spring tap.
 */
export function MotionCard({ children, className = '', onClick, index = 0, ...rest }) {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return <div onClick={onClick} className={className} {...rest}>{children}</div>;
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.05 }}
      transition={{ duration: 0.34, delay: Math.min(index * 0.035, 0.24), ease: ELZ_EASE }}
      whileHover={{ y: -4, transition: { duration: 0.2, ease: ELZ_EASE } }}
      whileTap={{ scale: 0.985, transition: { duration: 0.1 } }}
      onClick={onClick}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

/**
 * Shared layoutId sliding pill indicator for navigation & admin sub-tabs.
 */
export function MotionTabPill({ layoutId = 'elz-active-pill', className = '' }) {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return <span className={className} aria-hidden="true" />;
  }
  return (
    <motion.span
      layoutId={layoutId}
      transition={ELZ_SPRING}
      className={className}
      aria-hidden="true"
    />
  );
}

/**
 * Spring pop-in badge for dynamic cart/notification counters.
 */
export function MotionCartBadge({ count, className = '' }) {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return <span className={className}>{count}</span>;
  }
  return (
    <motion.span
      key={String(count)}
      initial={{ scale: 0.65, opacity: 0.6 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={ELZ_SPRING}
      className={className}
    >
      {count}
    </motion.span>
  );
}

/**
 * Accessible animated modal backdrop + Escape handler + spring dialog panel.
 */
export function MotionModalBackdrop({ open, onClose, children, zIndex = 'z-[160]', className = '', ariaLabel = '' }) {
  const prefersReduced = useReducedMotion();

  React.useEffect(() => {
    if (!open || typeof onClose !== 'function') return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel || undefined}
          initial={prefersReduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReduced ? undefined : { opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => {
            if (e.target === e.currentTarget && typeof onClose === 'function') onClose();
          }}
          className={`fixed inset-0 bg-slate-950/75 backdrop-blur-md ${zIndex} flex items-center justify-center p-3 sm:p-4 overflow-y-auto ${className}`}
        >
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReduced ? undefined : { opacity: 0, scale: 0.96, y: 10 }}
            transition={ELZ_SPRING}
            className="w-full flex items-center justify-center my-auto"
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Animated KPI stat card for Admin Dashboard.
 */
export function MotionKpiCard({ children, className = '', index = 0, onClick }) {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return (
      <div onClick={onClick} className={className}>
        {children}
      </div>
    );
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -3, transition: { duration: 0.18, ease: ELZ_EASE } }}
      whileTap={onClick ? { scale: 0.985 } : undefined}
      transition={{ duration: 0.34, delay: Math.min(index * 0.045, 0.3), ease: ELZ_EASE }}
      onClick={onClick}
      className={className}
    >
      {children}
    </motion.div>
  );
}
