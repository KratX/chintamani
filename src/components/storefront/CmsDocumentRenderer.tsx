import type { CmsDocument } from '../../domain/cms-seo.ts';

/**
 * XSS-Safe Structured JSON Renderer for CHINTAMANI Editorial Journal & Policy Pages.
 * Renders strictly typed block nodes using safe React text bindings — NEVER uses
 * dangerouslySetInnerHTML or raw HTML injection.
 */
export function CmsDocumentRenderer({ doc }: { doc: CmsDocument }) {
  return (
    <div className="space-y-6 text-[var(--ink-soft)]">
      {doc.blocks.map((block, index) => {
        if (block.type === 'heading') {
          if (block.level === 3) {
            return (
              <h3
                key={index}
                className="pt-2 font-display text-[22px] font-normal leading-[1.25] text-[var(--ink)]"
              >
                {block.text}
              </h3>
            );
          }
          return (
            <h2
              key={index}
              className="pt-3 font-display text-[28px] font-normal leading-[1.2] tracking-[-0.02em] text-[var(--ink)] border-b border-[var(--line)] pb-2.5"
            >
              {block.text}
            </h2>
          );
        }

        if (block.type === 'paragraph') {
          return (
            <p key={index} className="text-[16px] leading-[1.72] text-[var(--ink-soft)]">
              {block.text}
            </p>
          );
        }

        if (block.type === 'bulletList') {
          return (
            <ul key={index} className="space-y-2.5 pl-1">
              {block.items.map((item, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 text-[16px] leading-[1.65] text-[var(--ink-soft)]"
                >
                  <span className="mt-0.5 text-[var(--action)] shrink-0">&ndash;</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'callout') {
          const isEmerald = block.tone === 'emerald';
          return (
            <aside
              key={index}
              className={`rounded-[var(--r-md)] border px-5 py-4 space-y-1.5 ${
                isEmerald
                  ? 'border-[var(--action)]/30 bg-[#e5ede8]'
                  : 'border-[var(--line)] bg-[var(--g-main)]'
              }`}
            >
              <p
                className={`text-[14px] font-medium ${
                  isEmerald ? 'text-[var(--action)]' : 'text-[var(--ink)]'
                }`}
              >
                {block.title}
              </p>
              <p className="text-[15px] leading-[1.6] text-[var(--ink-soft)]">{block.body}</p>
            </aside>
          );
        }

        if (block.type === 'quote') {
          return (
            <blockquote key={index} className="border-y border-[var(--line)] py-5 space-y-2">
              <p className="font-display text-[22px] leading-[1.35] text-[var(--ink)]">
                &ldquo;{block.text}&rdquo;
              </p>
              {block.attribution && (
                <footer className="text-[13px] font-mono text-[var(--muted)]">
                  &ndash; {block.attribution}
                </footer>
              )}
            </blockquote>
          );
        }

        return null;
      })}
    </div>
  );
}
