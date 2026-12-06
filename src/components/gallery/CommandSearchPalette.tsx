import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, BookOpen, CornerDownLeft, FileText, Layers, Search, X } from 'lucide-react';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { filterCommandEntries, type CommandSearchEntry } from '../../lib/gallery-interactions.ts';
import { usePrefersReducedMotion } from '../motion/AnimePrimitives.tsx';

const GROUP_ORDER: ReadonlyArray<CommandSearchEntry['group']> = [
  'Objects',
  'Collections',
  'Journal',
  'Policies',
];

function GroupIcon({ group }: { group: CommandSearchEntry['group'] }) {
  switch (group) {
    case 'Collections':
      return <Layers className="h-4 w-4 text-[var(--muted)]" strokeWidth={1.5} />;
    case 'Journal':
      return <BookOpen className="h-4 w-4 text-[var(--muted)]" strokeWidth={1.5} />;
    case 'Policies':
      return <FileText className="h-4 w-4 text-[var(--muted)]" strokeWidth={1.5} />;
    default:
      return <Search className="h-4 w-4 text-[var(--muted)]" strokeWidth={1.5} />;
  }
}

export function CommandSearchPalette({
  open,
  entries,
  onClose,
  onSelectPath,
}: {
  open: boolean;
  entries: CommandSearchEntry[];
  onClose: () => void;
  onSelectPath: (path: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const reduced = usePrefersReducedMotion();

  const filtered = useMemo(() => filterCommandEntries(entries, query), [entries, query]);

  const grouped = useMemo(() => {
    const groups: Array<{ group: CommandSearchEntry['group']; items: CommandSearchEntry[] }> = [];
    for (const g of GROUP_ORDER) {
      const items = filtered.filter((item) => item.group === g);
      if (items.length > 0) groups.push({ group: g, items });
    }
    return groups;
  }, [filtered]);

  const flatOrdered = useMemo(() => grouped.flatMap((g) => g.items), [grouped]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) => (flatOrdered.length === 0 ? 0 : (prev + 1) % flatOrdered.length));
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) =>
          flatOrdered.length === 0 ? 0 : (prev - 1 + flatOrdered.length) % flatOrdered.length,
        );
        return;
      }
      if (event.key === 'Enter' && flatOrdered[activeIndex]) {
        event.preventDefault();
        const chosen = flatOrdered[activeIndex];
        setQuery('');
        onSelectPath(chosen.path);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, flatOrdered, activeIndex, onClose, onSelectPath]);

  const handleSelect = (path: string) => {
    setQuery('');
    onSelectPath(path);
  };

  let runningIndex = -1;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.16 }}
          className="fixed inset-0 z-50 bg-[#161513]/55 flex items-start justify-center pt-16 sm:pt-24 px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Search catalogue"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={reduced ? undefined : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: 6 }}
            transition={{ duration: reduced ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-2xl rounded-[var(--r-lg)] bg-[var(--g-main)] border border-[var(--line-strong)] shadow-[0_16px_48px_rgba(22,21,19,0.22)] overflow-hidden"
          >
            <div className="flex items-center gap-3 border-b border-[var(--line)] bg-[var(--card)] px-4 py-3">
              <Search className="h-4 w-4 text-[var(--muted)] shrink-0" strokeWidth={1.5} />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search objects, collections or policies"
                aria-label="Search objects, collections, journal, and policies"
                className="w-full bg-transparent text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="Close search"
                className="h-9 w-9 rounded-[var(--r-btn)] inline-flex items-center justify-center text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto gallery-scroll p-3 space-y-4">
              {grouped.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <p className="font-display text-[20px] text-[var(--ink)]">No matching entries</p>
                  <p className="text-[14px] text-[var(--muted)]">
                    Try searching brass, Rudraksha, thali, or shipping.
                  </p>
                </div>
              ) : (
                grouped.map(({ group, items }) => (
                  <div key={group} className="space-y-1">
                    <p className="px-3 py-1 text-[13px] font-medium text-[var(--muted)]">{group}</p>
                    <div className="space-y-1">
                      {items.map((item) => {
                        runningIndex += 1;
                        const idx = runningIndex;
                        const isActive = idx === activeIndex;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onMouseEnter={() => setActiveIndex(idx)}
                            onClick={() => handleSelect(item.path)}
                            className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-[var(--r-md)] text-left transition-colors cursor-pointer ${
                              isActive
                                ? 'bg-[var(--card)] border border-[var(--line)] text-[var(--ink)]'
                                : 'border border-transparent text-[var(--ink-soft)] hover:bg-[var(--card)]/70'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {item.image ? (
                                <img
                                  src={item.image}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="h-12 w-14 rounded-[8px] object-cover bg-[var(--g-alt)] shrink-0 border border-[var(--line)]"
                                />
                              ) : (
                                <div className="h-10 w-10 rounded-[8px] bg-[var(--g-alt)] border border-[var(--line)] flex items-center justify-center shrink-0">
                                  <GroupIcon group={item.group} />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="text-[15px] font-medium text-[var(--ink)] truncate">
                                  {item.title}
                                </p>
                                <p className="text-[13px] text-[var(--muted)] truncate">
                                  {item.subtitle}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2.5 shrink-0">
                              {typeof item.priceMinor === 'number' && (
                                <span className="font-mono tabular-nums text-[14px] text-[var(--ink)]">
                                  {formatInrMinor(item.priceMinor)}
                                </span>
                              )}
                              <ArrowRight
                                className={`h-4 w-4 ${
                                  isActive ? 'text-[var(--action)]' : 'text-[var(--muted)]'
                                }`}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="border-t border-[var(--line)] bg-[var(--card)] px-5 py-3 flex items-center justify-between text-[13px] text-[var(--muted)]">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <kbd className="font-mono border border-[var(--line)] bg-[var(--g-main)] px-1.5 py-0.5 rounded-[6px] text-[12px]">
                    ↑↓
                  </kbd>
                  Navigate
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <kbd className="font-mono border border-[var(--line)] bg-[var(--g-main)] px-1.5 py-0.5 rounded-[6px] text-[12px] inline-flex items-center">
                    <CornerDownLeft className="h-3 w-3" />
                  </kbd>
                  Open
                </span>
              </div>
              <span className="font-mono tabular-nums">
                {flatOrdered.length} result{flatOrdered.length === 1 ? '' : 's'}
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
