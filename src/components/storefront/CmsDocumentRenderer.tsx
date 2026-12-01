import type { CmsDocument } from '../../domain/cms-seo.ts';

/**
 * XSS-Safe Structured JSON Renderer for CHINTAMANI Editorial Journal & Policy Pages.
 * Renders strictly typed block nodes using safe React text bindings — NEVER uses
 * dangerouslySetInnerHTML or raw HTML injection.
 */
export function CmsDocumentRenderer({ doc }: { doc: CmsDocument }) {
  return (
    <div className="space-y-6 text-[#3E352F]">
      {doc.blocks.map((block, index) => {
        if (block.type === 'heading') {
          if (block.level === 3) {
            return (
              <h3
                key={index}
                className="pt-2 font-display text-xl font-semibold text-[#1C1714]"
              >
                {block.text}
              </h3>
            );
          }
          return (
            <h2
              key={index}
              className="pt-3 font-display text-2xl font-semibold text-[#1C1714] border-b border-[#E6DDD0] pb-2"
            >
              {block.text}
            </h2>
          );
        }

        if (block.type === 'paragraph') {
          return (
            <p key={index} className="text-[15px] leading-[1.78] text-[#3E352F]">
              {block.text}
            </p>
          );
        }

        if (block.type === 'bulletList') {
          return (
            <ul key={index} className="space-y-2.5 pl-1">
              {block.items.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-[15px] leading-relaxed">
                  <span className="mt-0.5 font-mono text-[#9A6B2F] shrink-0">&mdash;</span>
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
              className={`border-l-2 px-5 py-4 space-y-1.5 ${
                isEmerald
                  ? 'border-[#2D5A3D] bg-[#F2F7F4]'
                  : 'border-[#9A6B2F] bg-[#FAF7F2]'
              }`}
            >
              <p
                className={`text-xs font-semibold uppercase tracking-[0.16em] ${
                  isEmerald ? 'text-[#2D5A3D]' : 'text-[#9A6B2F]'
                }`}
              >
                {block.title}
              </p>
              <p className="text-sm leading-relaxed text-[#3E352F]">{block.body}</p>
            </aside>
          );
        }

        if (block.type === 'quote') {
          return (
            <blockquote
              key={index}
              className="border-l-2 border-[#7C2D12] pl-5 py-1 space-y-1.5"
            >
              <p className="font-display text-xl italic text-[#1C1714]">
                &ldquo;{block.text}&rdquo;
              </p>
              {block.attribution && (
                <footer className="text-xs font-mono uppercase tracking-[0.14em] text-[#786B60]">
                  &mdash; {block.attribution}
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
