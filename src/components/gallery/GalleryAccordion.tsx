import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Minus, Plus } from 'lucide-react';
import { usePrefersReducedMotion } from '../motion/AnimePrimitives.tsx';

export interface AccordionEntry {
  id: string;
  title: string;
  meta?: string;
  content: ReactNode;
}

/**
 * 21st.dev inspired hairline architectural accordion with smooth spring reveal.
 */
export function GalleryAccordion({
  items,
  defaultOpenId,
  className = '',
}: {
  items: AccordionEntry[];
  defaultOpenId?: string;
  className?: string;
}) {
  const [openId, setOpenId] = useState<string | null>(defaultOpenId ?? items[0]?.id ?? null);
  const reduced = usePrefersReducedMotion();

  return (
    <div className={`border-t border-[#E2E1D9] divide-y divide-[#E2E1D9] ${className}`}>
      {items.map((item) => {
        const isOpen = openId === item.id;
        return (
          <div key={item.id}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenId(isOpen ? null : item.id)}
              className="w-full py-4 flex items-center justify-between gap-4 text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8C5A2B]"
            >
              <div className="flex items-baseline gap-3 min-w-0">
                <span className="font-display text-[17px] font-normal text-[#161614] group-hover:text-[#8C5A2B] transition-colors">
                  {item.title}
                </span>
                {item.meta && (
                  <span className="text-xs text-[#727068] truncate">{item.meta}</span>
                )}
              </div>
              <span className="text-[#575650] group-hover:text-[#161614] shrink-0">
                {isOpen ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              </span>
            </button>

            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  initial={reduced ? { opacity: 1 } : { height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
                  transition={{ duration: reduced ? 0 : 0.24, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <div className="pb-5 text-sm leading-relaxed text-[#575650]">
                    {item.content}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
