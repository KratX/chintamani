import { Fragment, useEffect, type CSSProperties, type RefObject } from 'react';
import { splitWordsWithDelays } from '../../lib/editorial-choreography.ts';

export interface SplitWordSegment {
  text: string;
  italic?: boolean;
  script?: boolean;
  className?: string;
}

export interface SplitWordsProps {
  text?: string;
  segments?: SplitWordSegment[];
  baseDelayMs?: number;
  stepMs?: number;
  className?: string;
  immediate?: boolean;
}

/**
 * Splits any headline, lede, statement, column, or caption into per-word inline-block spans
 * rising 0.4em on a 38ms incremental stagger, each carrying its own data-rev and --d delay.
 * Spaces are kept outside the inline-block spans so browsers preserve natural kerning & line breaks.
 */
export function SplitWords({
  text,
  segments,
  baseDelayMs = 0,
  stepMs = 38,
  className = '',
  immediate = false,
}: SplitWordsProps) {
  const resolvedSegments: SplitWordSegment[] =
    segments && segments.length > 0 ? segments : text ? [{ text }] : [];

  let cursor = 0;

  return (
    <span className={className}>
      {resolvedSegments.map((seg, segIdx) => {
        const tokens = splitWordsWithDelays(seg.text, baseDelayMs + cursor * stepMs, stepMs);
        cursor += tokens.length;
        const hasNextSegment = segIdx < resolvedSegments.length - 1;

        const segClasses = [
          seg.italic ? 'italic font-normal' : '',
          seg.script ? 'ed-script' : '',
          seg.className ?? '',
        ]
          .filter(Boolean)
          .join(' ');

        if (seg.script) {
          return (
            <Fragment key={`seg-${segIdx}`}>
              <span className={`inline-block ${segClasses}`}>
                {tokens.map((tok, wIdx) => (
                  <Fragment key={`w-${segIdx}-${wIdx}`}>
                    <span
                      data-rev={immediate ? 'in' : ''}
                      className="ed-word"
                      style={{ '--d': `${tok.delayMs}ms` } as CSSProperties}
                    >
                      {tok.word}
                    </span>
                    {wIdx < tokens.length - 1 ? '\u00A0' : null}
                  </Fragment>
                ))}
              </span>
              {hasNextSegment ? ' ' : null}
            </Fragment>
          );
        }

        return (
          <Fragment key={`seg-${segIdx}`}>
            <span className={segClasses || undefined}>
              {tokens.map((tok, wIdx) => (
                <Fragment key={`w-${segIdx}-${wIdx}`}>
                  <span
                    data-rev={immediate ? 'in' : ''}
                    className="ed-word"
                    style={{ '--d': `${tok.delayMs}ms` } as CSSProperties}
                  >
                    {tok.word}
                  </span>
                  {wIdx < tokens.length - 1 ? ' ' : null}
                </Fragment>
              ))}
            </span>
            {hasNextSegment ? ' ' : null}
          </Fragment>
        );
      })}
    </span>
  );
}

/**
 * Attaches ONE single IntersectionObserver at threshold 0.12 across the document (or container)
 * to reveal every [data-rev] atom independently using its own CSS custom property --d delay.
 */
export function useEditorialReveal(
  rootRef?: RefObject<HTMLElement | null>,
  depKey?: string | number,
) {
  useEffect(() => {
    const scope: Node = rootRef?.current ?? document;
    const queryRoot: ParentNode = rootRef?.current ?? document;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || typeof IntersectionObserver === 'undefined') {
      const all = Array.from(queryRoot.querySelectorAll<HTMLElement>('[data-rev]'));
      for (const el of all) {
        el.setAttribute('data-rev', 'in');
      }
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.setAttribute('data-rev', 'in');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12 },
    );

    const registerElements = (elements: Iterable<HTMLElement>) => {
      const viewportH = window.innerHeight || 900;
      for (const el of elements) {
        if (el.getAttribute('data-rev') === 'in') continue;
        const rect = el.getBoundingClientRect();
        if (rect.top < viewportH * 0.96 && rect.bottom > 0) {
          el.setAttribute('data-rev', 'in');
        } else {
          observer.observe(el);
        }
      }
    };

    registerElements(queryRoot.querySelectorAll<HTMLElement>('[data-rev]'));

    const mutationObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver((mutations) => {
            const added: HTMLElement[] = [];
            for (const m of mutations) {
              for (const node of Array.from(m.addedNodes)) {
                if (node instanceof HTMLElement) {
                  if (node.hasAttribute('data-rev')) added.push(node);
                  added.push(...Array.from(node.querySelectorAll<HTMLElement>('[data-rev]')));
                }
              }
            }
            if (added.length > 0) {
              registerElements(added);
            }
          })
        : null;

    mutationObserver?.observe(scope, { childList: true, subtree: true });

    return () => {
      mutationObserver?.disconnect();
      observer.disconnect();
    };
  }, [rootRef, depKey]);
}
