import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Download,
  FileCode2,
  FileText,
  FolderArchive,
  PackageCheck,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '../ui/Primitives.tsx';

const DOCX_URL = '/hindu_spiritual_ecommerce_master_blueprint_v3_3.docx';
const DOCX_FILENAME = 'hindu_spiritual_ecommerce_master_blueprint_v3_3.docx';

const PATCH_ZIP_URL = '/chintamani-changes.zip';
const PATCH_ZIP_FILENAME = 'chintamani-changes.zip';

const FULL_ZIP_URL = '/chintamani-full-project.zip';
const FULL_ZIP_FILENAME = 'chintamani-full-project.zip';

interface ArchiveManifest {
  label: string;
  archiveName: string;
  fileCount: number;
  bytes: number;
  sha256?: string;
  files: string[];
  updatedAt: string;
}

function formatArchiveSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function DownloadsView({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [manifest, setManifest] = useState<ArchiveManifest | null>(null);
  const [fullManifest, setFullManifest] = useState<ArchiveManifest | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/latest-patch.json', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null),
      fetch('/full-project-manifest.json', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null),
    ]).then(([patchData, fullData]: [ArchiveManifest | null, ArchiveManifest | null]) => {
      if (!active) return;
      if (patchData) setManifest(patchData);
      if (fullData) setFullManifest(fullData);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1C1714]">
      <header className="border-b border-[#DFD6C7] bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-6">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#5A4F47] hover:text-[#1C1714] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Storefront
          </button>
          <span className="font-display text-xl font-semibold tracking-[0.14em] text-[#7C2D12]">
            CHINTAMANI
          </span>
          <Button variant="secondary" size="sm" onClick={() => onNavigate('/admin')}>
            Admin Console
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-12 space-y-6">
        <div className="border-b border-[#DFD6C7] pb-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Google Cloud Run + Cloud SQL Deployment Ready
          </p>
          <h1 className="mt-2 font-display text-3xl md:text-4xl font-semibold text-[#1C1714]">
            Project, Patch &amp; Blueprint Downloads
          </h1>
          <p className="mt-2 text-sm text-[#5A4F47]">
            Download the complete deployment-ready repository (including all 44 studio product images, GSAP storefront, Dockerfile, Cloud Build config, and Cloud Run deploy script) or the latest delta patch.
          </p>
        </div>

        {/* Complete Deployment-Ready Full Project Snapshot */}
        <section className="border border-[#DFD6C7] bg-white p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-[#DFD6C7] bg-[#F2F7F4] text-[#2D5A3D]">
                <PackageCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#2D5A3D]">
                  {fullManifest?.label ?? 'Complete Cloud Run + Cloud SQL Production Codebase'}
                </p>
                <p className="mt-0.5 text-base font-semibold text-[#1C1714] font-mono">
                  {FULL_ZIP_FILENAME}
                </p>
                <p className="mt-1 text-xs text-[#5A4F47]">
                  {fullManifest
                    ? `${fullManifest.fileCount} files · ${formatArchiveSize(fullManifest.bytes)}`
                    : 'Full repository snapshot (Stages 1-12 + 44 Product Images + Cloud Run + Cloud SQL)'}
                  {fullManifest?.sha256 ? ` · SHA-256 ${fullManifest.sha256.slice(0, 12)}` : ''}
                </p>
              </div>
            </div>

            <a
              href={
                fullManifest?.updatedAt
                  ? `${FULL_ZIP_URL}?v=${encodeURIComponent(fullManifest.updatedAt)}`
                  : FULL_ZIP_URL
              }
              download={FULL_ZIP_FILENAME}
              className="inline-flex items-center justify-center gap-2 rounded-[2px] bg-[#7C2D12] px-5 py-2.5 text-sm font-medium text-white whitespace-nowrap shrink-0 hover:bg-[#62220C] transition-colors"
            >
              <Download className="h-4 w-4" />
              Download Full Project (.zip)
            </a>
          </div>
        </section>

        {/* Latest Delta Patch */}
        <section className="border border-[#DFD6C7] bg-white p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-[#DFD6C7] bg-[#FAF7F2] text-[#7C2D12]">
                <FolderArchive className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#9A6B2F]">
                  {manifest?.label ?? 'Latest Delta Patch'}
                </p>
                <p className="mt-0.5 text-base font-semibold text-[#1C1714] font-mono">
                  {PATCH_ZIP_FILENAME}
                </p>
                <p className="mt-1 text-xs text-[#5A4F47]">
                  {manifest
                    ? `${manifest.fileCount} changed files · ${formatArchiveSize(manifest.bytes)}`
                    : 'Changed & affected files only'}{' '}
                  &middot; Extract over your existing repo root
                </p>
              </div>
            </div>

            <a
              href={
                manifest?.updatedAt
                  ? `${PATCH_ZIP_URL}?v=${encodeURIComponent(manifest.updatedAt)}`
                  : PATCH_ZIP_URL
              }
              download={PATCH_ZIP_FILENAME}
              className="inline-flex items-center justify-center gap-2 rounded-[2px] border border-[#7C2D12] bg-white px-5 py-2.5 text-sm font-medium text-[#7C2D12] whitespace-nowrap shrink-0 hover:bg-[#F9F0EC] transition-colors"
            >
              <Download className="h-4 w-4" />
              Download Patch (.zip)
            </a>
          </div>

          {manifest && manifest.files.length > 0 && (
            <div className="border-t border-[#E6DDD0] pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47] mb-3">
                Included Changed &amp; Affected Files
              </p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {manifest.files.map((file) => (
                  <li
                    key={file}
                    className="flex items-center gap-2 font-mono text-xs text-[#3E352F]"
                  >
                    <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#9A6B2F]" />
                    <span className="truncate">{file}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Master Blueprint DOCX */}
        <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border border-[#DFD6C7] bg-white p-6">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-[#DFD6C7] bg-[#FAF7F2] text-[#2D5A3D]">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-semibold text-[#1C1714] font-mono break-all">
                {DOCX_FILENAME}
              </p>
              <p className="mt-1 text-xs text-[#5A4F47]">
                Master Engineering &amp; Product Blueprint v3.3 (.docx) &middot; Full 12-Stage Architecture Reference
              </p>
            </div>
          </div>

          <a
            href={DOCX_URL}
            download={DOCX_FILENAME}
            className="inline-flex items-center justify-center gap-2 rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-5 py-2.5 text-sm font-medium text-[#1C1714] whitespace-nowrap shrink-0 hover:border-[#9A6B2F] transition-colors"
          >
            <Download className="h-4 w-4" />
            Download .docx
          </a>
        </section>

        <div className="flex items-center gap-2 text-xs text-[#5A4F47]">
          <ShieldCheck className="h-4 w-4 text-[#2D5A3D] shrink-0" />
          <span>
            Export guard strictly excludes <span className="font-mono">.env</span>,{' '}
            <span className="font-mono">node_modules</span>, <span className="font-mono">dist</span>,
            and non-<span className="font-mono">pnpm</span> lockfiles.
          </span>
        </div>
      </main>
    </div>
  );
}
