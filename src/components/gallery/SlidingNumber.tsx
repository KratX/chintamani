import { AnimatePresence, motion } from 'motion/react';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { tokenizeFormattedNumber } from '../../lib/gallery-interactions.ts';
import { usePrefersReducedMotion } from '../motion/AnimePrimitives.tsx';

function RollingToken({ char, isDigit, reduced }: { char: string; isDigit: boolean; reduced: boolean }) {
  if (!isDigit || reduced) {
    return <span className="inline-block">{char}</span>;
  }

  return (
    <span className="relative inline-flex h-[1.15em] w-[0.62em] overflow-hidden align-baseline justify-center">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={char}
          initial={{ y: '75%', opacity: 0 }}
          animate={{ y: '0%', opacity: 1 }}
          exit={{ y: '-75%', opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="inline-block will-change-transform"
        >
          {char}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * 21st.dev motion-primitives inspired tabular SlidingNumber for live INR pricing.
 */
export function SlidingInrPrice({
  minorPaise,
  className = '',
}: {
  minorPaise: number;
  className?: string;
}) {
  const reduced = usePrefersReducedMotion();
  const formatted = formatInrMinor(minorPaise);
  const tokens = tokenizeFormattedNumber(formatted);

  return (
    <span
      className={`inline-flex items-baseline font-mono tabular-nums ${className}`}
      aria-label={formatted}
    >
      <span className="sr-only">{formatted}</span>
      <span aria-hidden="true" className="inline-flex items-baseline">
        {tokens.map((t) => (
          <RollingToken key={`${t.index}-${t.isDigit ? 'd' : t.char}`} char={t.char} isDigit={t.isDigit} reduced={reduced} />
        ))}
      </span>
    </span>
  );
}

/**
 * 21st.dev SlidingNumber for live integer counts (bag count, catalog matches, quantities).
 */
export function SlidingCount({
  value,
  className = '',
}: {
  value: number;
  className?: string;
}) {
  const reduced = usePrefersReducedMotion();
  const formatted = String(value);
  const tokens = tokenizeFormattedNumber(formatted);

  return (
    <span className={`inline-flex items-baseline font-mono tabular-nums ${className}`}>
      {tokens.map((t) => (
        <RollingToken key={`${t.index}-${t.isDigit ? 'd' : t.char}`} char={t.char} isDigit={t.isDigit} reduced={reduced} />
      ))}
    </span>
  );
}
