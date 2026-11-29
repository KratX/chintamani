/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Download, FileText, FolderArchive, CheckCircle2, FileCode2 } from 'lucide-react';

const DOCX_URL = '/hindu_spiritual_ecommerce_master_blueprint_v3_3.docx';
const DOCX_FILENAME = 'hindu_spiritual_ecommerce_master_blueprint_v3_3.docx';

const PATCH_ZIP_URL = '/chintamani-changes.zip';
const PATCH_ZIP_FILENAME = 'chintamani-changes.zip';

interface PatchManifest {
  label: string;
  archiveName: string;
  fileCount: number;
  bytes: number;
  files: string[];
  updatedAt: string;
}

const HIGHLIGHTS = [
  'Step 1 Complete: Express modular monolith, Zod env guards, Pino PII redaction, Neon Drizzle pool, and uniform API envelopes',
  'Step 1.5 Complete: Atomic Upstash Redis REST rate limiter (Lua EVAL + local memory fallback) keeping Neon Free compute asleep',
  'Brand & Tooling Locked: CHINTAMANI brand identity + pnpm primary package manager',
  'Delta Patch Workflow: Download ZIP contains only the changed and affected files from the latest update (extract over repo root)',
];

export default function App() {
  const [manifest, setManifest] = useState<PatchManifest | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/latest-patch.json', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PatchManifest | null) => {
        if (active && data) setManifest(data);
      })
      .catch(() => {
        // Non-fatal in preview
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="min-h-screen bg-[#FBF8F3] text-[#1F1A17] flex items-center justify-center p-6">
      <div className="w-full max-w-2xl border border-[#D8CEC0] bg-white shadow-sm">
        <div className="border-b border-[#D8CEC0] bg-[#F5EFE6] px-8 py-7">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Build Workspace &middot; {manifest?.label ?? 'Latest Changed Files'}
          </p>
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-[#7C2D12]">
            CHINTAMANI
          </h1>
          <p className="mt-1.5 text-sm text-[#5C524A]">
            Sacred Craft &amp; Devotional E-Commerce Platform &middot; pnpm + Neon + Upstash Redis
          </p>
        </div>

        <div className="px-8 py-7 space-y-5">
          <div className="border border-[#D8CEC0] bg-[#FBF8F3] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center border border-[#D8CEC0] bg-white text-[#7C2D12]">
                  <FolderArchive className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#1F1A17] break-all">
                    {PATCH_ZIP_FILENAME}
                  </p>
                  <p className="mt-0.5 text-xs text-[#5C524A]">
                    Changed &amp; affected files only ({manifest?.fileCount ?? '—'} files) &middot; Extract over your local repo root
                  </p>
                </div>
              </div>

              <a
                href={PATCH_ZIP_URL}
                download={PATCH_ZIP_FILENAME}
                className="inline-flex shrink-0 items-center justify-center gap-2 bg-[#7C2D12] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#64230D] focus:outline-none focus:ring-2 focus:ring-[#9A6B2F] focus:ring-offset-2"
              >
                <Download className="h-4 w-4" />
                Download Changes
              </a>
            </div>

            {manifest && manifest.files.length > 0 && (
              <div className="border-t border-[#E7DFD3] pt-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5C524A] mb-2">
                  Included in this patch
                </p>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {manifest.files.map((file) => (
                    <li key={file} className="flex items-center gap-1.5 font-mono text-xs text-[#3A322C]">
                      <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#9A6B2F]" />
                      <span className="truncate">{file}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border border-[#E7DFD3] bg-white p-5">
            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center border border-[#D8CEC0] bg-[#FBF8F3] text-[#4A553B]">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#1F1A17] break-all">
                  {DOCX_FILENAME}
                </p>
                <p className="mt-0.5 text-xs text-[#5C524A]">
                  Master Engineering &amp; Product Blueprint v3.3 (.docx)
                </p>
              </div>
            </div>

            <a
              href={DOCX_URL}
              download={DOCX_FILENAME}
              className="inline-flex shrink-0 items-center justify-center gap-2 border border-[#7C2D12] bg-white px-5 py-2.5 text-sm font-medium text-[#7C2D12] transition-colors hover:bg-[#F5EFE6] focus:outline-none focus:ring-2 focus:ring-[#9A6B2F] focus:ring-offset-2"
            >
              <Download className="h-4 w-4" />
              Download .docx
            </a>
          </div>

          <div className="space-y-3 pt-1">
            <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#4A553B]">
              Current Milestone Status
            </h2>
            <ul className="space-y-2.5">
              {HIGHLIGHTS.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm leading-relaxed text-[#3A322C]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4A553B]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </main>
  );
}
