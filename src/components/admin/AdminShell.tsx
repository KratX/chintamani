import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  FolderArchive,
  LogOut,
  Menu,
  Search,
  Shield,
  X,
} from 'lucide-react';
import {
  ADMIN_MODULE_GROUPS,
  ADMIN_MODULES,
  findAdminModule,
  type AdminModuleDefinition,
} from '../../data/admin-modules.ts';
import { SEED_CATEGORIES, SEED_PRODUCTS } from '../../data/seed-catalog-preview.ts';
import {
  authApi,
  type AdminSecurityOverviewDto,
  type AuthSessionUser,
} from '../../lib/auth-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';
import { AdminCatalogueWorkspace } from './AdminCatalogueWorkspace.tsx';
import { AdminBundlesWorkspace } from './AdminBundlesWorkspace.tsx';
import { AdminInventoryWorkspace } from './AdminInventoryWorkspace.tsx';
import { AdminPromotionsWorkspace } from './AdminPromotionsWorkspace.tsx';
import { AdminShippingWorkspace } from './AdminShippingWorkspace.tsx';
import { AdminHolidaysWorkspace } from './AdminHolidaysWorkspace.tsx';
import { AdminOrdersWorkspace } from './AdminOrdersWorkspace.tsx';
import { AdminCodRtoWorkspace } from './AdminCodRtoWorkspace.tsx';
import { AdminPaymentsReconWorkspace } from './AdminPaymentsReconWorkspace.tsx';
import { AdminGstInvoicesWorkspace } from './AdminGstInvoicesWorkspace.tsx';

export interface AdminShellProps {
  activeModuleSlug: string;
  ownerUser: AuthSessionUser;
  authToken: string;
  onSignOut: () => Promise<void>;
  onNavigate: (path: string) => void;
}

export function AdminShell({
  activeModuleSlug,
  ownerUser,
  authToken,
  onSignOut,
  onNavigate,
}: AdminShellProps) {
  const [sidebarQuery, setSidebarQuery] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [securityOverview, setSecurityOverview] = useState<AdminSecurityOverviewDto | null>(null);

  useEffect(() => {
    let active = true;
    authApi
      .getAdminSecurityOverview(authToken)
      .then((data) => {
        if (active) setSecurityOverview(data);
      })
      .catch(() => {
        // Non-blocking; audit table shows empty fallback if request fails
      });
    return () => {
      active = false;
    };
  }, [authToken, activeModuleSlug]);

  const activeModule = useMemo(
    () => findAdminModule(activeModuleSlug),
    [activeModuleSlug],
  );

  const filteredModules = useMemo(() => {
    const q = sidebarQuery.trim().toLowerCase();
    if (!q) return ADMIN_MODULES;
    return ADMIN_MODULES.filter(
      (m) =>
        m.label.toLowerCase().includes(q) ||
        m.group.toLowerCase().includes(q) ||
        m.stageNumber.toLowerCase().includes(q),
    );
  }, [sidebarQuery]);

  const handleSelectModule = (slug: string) => {
    setMobileNavOpen(false);
    onNavigate(`/admin/${slug}`);
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-white border-r border-[#DFD6C7]">
      <div className="flex h-16 items-center justify-between border-b border-[#DFD6C7] px-5">
        <button
          type="button"
          onClick={() => handleSelectModule('overview')}
          className="text-left cursor-pointer"
        >
          <span className="block font-display text-xl font-semibold tracking-[0.14em] text-[#7C2D12]">
            CHINTAMANI
          </span>
          <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-[#5A4F47]">
            Owner Console &middot; 20 Modules
          </span>
        </button>
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1 text-[#5A4F47] hover:text-[#1C1714] cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="border-b border-[#E6DDD0] p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#786B60]" />
          <input
            type="search"
            value={sidebarQuery}
            onChange={(e) => setSidebarQuery(e.target.value)}
            placeholder="Filter 20 modules..."
            aria-label="Filter admin modules"
            className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] py-1.5 pl-8 pr-3 text-xs text-[#1C1714] placeholder:text-[#786B60] focus:border-[#9A6B2F] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Owner Admin Modules">
        {ADMIN_MODULE_GROUPS.map((group) => {
          const items = filteredModules.filter((m) => m.group === group);
          if (items.length === 0) return null;

          return (
            <div key={group}>
              <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#9A6B2F]">
                {group}
              </p>
              <ul className="space-y-0.5">
                {items.map((mod) => {
                  const isActive = mod.slug === activeModule.slug;
                  return (
                    <li key={mod.slug}>
                      <button
                        type="button"
                        onClick={() => handleSelectModule(mod.slug)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`w-full flex items-center justify-between px-2.5 py-2 text-left text-[13px] rounded-[2px] transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#F9F0EC] text-[#7C2D12] font-semibold border-l-2 border-[#7C2D12]'
                            : 'text-[#3E352F] hover:bg-[#FAF7F2] hover:text-[#1C1714]'
                        }`}
                      >
                        <span className="truncate">{mod.label}</span>
                        <span className="font-mono text-[10px] text-[#786B60] shrink-0 ml-2">
                          {mod.stageNumber.replace('Stage ', 'S')}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}

        {filteredModules.length === 0 && (
          <p className="px-2.5 text-xs text-[#5A4F47]">
            No modules match &ldquo;{sidebarQuery}&rdquo;.
          </p>
        )}
      </nav>

      <div className="border-t border-[#DFD6C7] bg-[#FAF7F2] px-4 py-3 text-xs text-[#5A4F47] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-medium text-[#1C1714] min-w-0">
            <Shield className="h-3.5 w-3.5 text-[#2D5A3D] shrink-0" />
            <span className="truncate">{ownerUser.name}</span>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            title="Sign out of Owner Admin"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7C2D12] hover:underline shrink-0 cursor-pointer"
          >
            <LogOut className="h-3 w-3" />
            <span>Lock</span>
          </button>
        </div>
        <p className="text-[11px] text-[#2D5A3D] font-medium">
          Owner RBAC &middot; TOTP MFA Verified
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1C1714] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[280px] max-w-[85vw] h-full shadow-lg">
            {renderSidebarContent()}
          </div>
          <button
            type="button"
            aria-label="Close sidebar overlay"
            onClick={() => setMobileNavOpen(false)}
            className="flex-1 bg-black/30 cursor-pointer"
          />
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb left, max 2 actions right */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#DFD6C7] bg-white px-5 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open admin menu"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 border border-[#DFD6C7] text-[#3E352F] hover:text-[#1C1714] cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs sm:text-sm truncate">
              <span className="text-[#5A4F47] hidden sm:inline">CHINTAMANI Admin</span>
              <span className="text-[#C6B9A6] hidden sm:inline">/</span>
              <span className="text-[#5A4F47] truncate">{activeModule.group}</span>
              <span className="text-[#C6B9A6]">/</span>
              <span className="font-semibold text-[#1C1714] truncate">{activeModule.label}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Button variant="secondary" size="sm" onClick={() => onNavigate('/downloads')}>
              <FolderArchive className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Patch ZIP</span>
            </Button>
            <Button variant="primary" size="sm" onClick={() => onNavigate('/')}>
              <span>View Storefront</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </header>

        <main className="flex-1 px-5 py-7 lg:px-8 max-w-6xl w-full mx-auto space-y-6">
          {activeModule.slug === 'overview' ? (
            <OverviewWorkspace onSelectModule={handleSelectModule} />
          ) : activeModule.slug === 'catalogue' ? (
            <AdminCatalogueWorkspace authToken={authToken} onSelectModule={handleSelectModule} />
          ) : activeModule.slug === 'bundles' ? (
            <AdminBundlesWorkspace authToken={authToken} />
          ) : activeModule.slug === 'inventory' ? (
            <AdminInventoryWorkspace authToken={authToken} />
          ) : activeModule.slug === 'promotions' ? (
            <AdminPromotionsWorkspace authToken={authToken} />
          ) : activeModule.slug === 'orders' ? (
            <AdminOrdersWorkspace authToken={authToken} />
          ) : activeModule.slug === 'cod-rto' ? (
            <AdminCodRtoWorkspace authToken={authToken} />
          ) : activeModule.slug === 'payments-recon' ? (
            <AdminPaymentsReconWorkspace authToken={authToken} />
          ) : activeModule.slug === 'invoices-gst' ? (
            <AdminGstInvoicesWorkspace authToken={authToken} />
          ) : activeModule.slug === 'pin-shipping' ? (
            <AdminShippingWorkspace
              authToken={authToken}
              onSelectModule={handleSelectModule}
            />
          ) : activeModule.slug === 'holidays' ? (
            <AdminHolidaysWorkspace
              authToken={authToken}
              onSelectModule={handleSelectModule}
            />
          ) : activeModule.slug === 'audit-logs' ? (
            <AuditLogsWorkspace overview={securityOverview} onSelectModule={handleSelectModule} />
          ) : (
            <ModuleShellWorkspace module={activeModule} onSelectModule={handleSelectModule} />
          )}
        </main>
      </div>
    </div>
  );
}

function OverviewWorkspace({ onSelectModule }: { onSelectModule: (slug: string) => void }) {
  const activeCategories = SEED_CATEGORIES.filter((c) => c.status === 'active');
  const draftCategories = SEED_CATEGORIES.filter((c) => c.status === 'draft');

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#DFD6C7] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Operations Command &middot; Pre-Launch Baseline
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold text-[#1C1714]">
            CHINTAMANI Store Overview
          </h1>
        </div>
        <StatusIndicator tone="nominal" label="Shell Verified · INR · IST" />
      </div>

      {/* Flat Single-Elevation 4-Column Stat Grid (Honest Baseline Only) */}
      <section
        aria-label="Store Baseline Summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-[#DFD6C7] bg-white divide-y sm:divide-y-0 sm:divide-x divide-[#DFD6C7]"
      >
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
            Live Orders (Today)
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#1C1714]">0</p>
          <p className="mt-1 text-xs text-[#5A4F47]">Checkout &amp; payment ledger wire in Stage 7</p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
            Active Seed Families
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#1C1714]">
            {activeCategories.length}
          </p>
          <p className="mt-1 text-xs text-[#5A4F47]">
            + {draftCategories.length} hidden draft ({draftCategories[0]?.name})
          </p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
            Dispatch Cutoff
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#1C1714]">14:00 IST</p>
          <p className="mt-1 text-xs text-[#5A4F47]">Mon–Sat working calendar · 2-day default</p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
            GST Invoicing
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#B45309]">OFF</p>
          <p className="mt-1 text-xs text-[#5A4F47]">Locked off until accountant GSTIN sign-off</p>
        </div>
      </section>

      {/* Delayed Backorders Alert Watchlist (Empty State per Blueprint v3.3) */}
      <section className="border border-[#DFD6C7] bg-white">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#E6DDD0] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 text-[#B45309] shrink-0" />
            <h2 className="font-sans text-sm font-semibold text-[#1C1714]">
              Delayed Backorders Alert Queue
            </h2>
          </div>
          <Button variant="secondary" size="sm" onClick={() => onSelectModule('inventory')}>
            Open Inventory Ledger
          </Button>
        </div>
        <div className="px-5 py-8 text-center">
          <p className="text-sm font-medium text-[#1C1714]">
            No overdue backorders pending customer notification.
          </p>
          <p className="mt-1 text-xs text-[#5A4F47] max-w-lg mx-auto">
            When an incoming artisan batch passes its promised restock date, affected orders surface here for 1-click honest delay updates via Email &amp; WhatsApp Utility.
          </p>
        </div>
      </section>

      {/* Compact High-Density Seed Catalogue & Category Readiness Table */}
      <section className="border border-[#DFD6C7] bg-white overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#E6DDD0] px-5 py-4">
          <div>
            <h2 className="font-sans text-sm font-semibold text-[#1C1714]">
              Seed Catalogue Readiness (Conceptual Placeholders)
            </h2>
            <p className="text-xs text-[#5A4F47]">
              Draft categories stay strictly hidden from public storefront and search results.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => onSelectModule('catalogue')}>
            Manage Catalogue
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DFD6C7] bg-[#FAF7F2] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                <th className="py-2.5 px-5 whitespace-nowrap">Category / Product</th>
                <th className="py-2.5 px-4 whitespace-nowrap">SKU</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Visibility</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Placeholder MRP</th>
                <th className="py-2.5 px-5 text-right whitespace-nowrap">Seed Units</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6DDD0] text-sm">
              {SEED_PRODUCTS.map((product) => {
                const primaryVariant = product.variants[0];
                const totalQty = product.variants.reduce((sum, v) => sum + v.availableQty, 0);
                return (
                  <tr key={product.id} className="hover:bg-[#FAF7F2] transition-colors">
                    <td className="py-3 px-5">
                      <p className="font-medium text-[#1C1714]">{product.title}</p>
                      <p className="text-xs text-[#5A4F47]">{product.categoryName}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#3E352F] whitespace-nowrap">
                      {primaryVariant.sku}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusIndicator
                        tone={primaryVariant.stockState === 'in_stock' ? 'nominal' : 'warning'}
                        label={primaryVariant.stockState === 'in_stock' ? 'Active · In Stock' : 'Active · Backorder'}
                      />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1C1714] whitespace-nowrap">
                      {formatInrMinor(primaryVariant.mrpMinor)}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-[#3E352F] whitespace-nowrap">
                      {totalQty}
                    </td>
                  </tr>
                );
              })}

              {draftCategories.map((draftCat) => (
                <tr key={draftCat.id} className="bg-[#FAF7F2]/60">
                  <td className="py-3 px-5">
                    <p className="font-medium text-[#5A4F47]">{draftCat.name}</p>
                    <p className="text-xs text-[#786B60]">{draftCat.description}</p>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-[#786B60]">—</td>
                  <td className="py-3 px-4">
                    <StatusIndicator tone="muted" label="Hidden Draft Category" />
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#786B60]">—</td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums text-[#786B60]">0</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function ModuleShellWorkspace({
  module,
  onSelectModule,
}: {
  module: AdminModuleDefinition;
  onSelectModule: (slug: string) => void;
}) {
  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#DFD6C7] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            {module.group} &middot; Wired in {module.stageNumber}
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold text-[#1C1714]">
            {module.label}
          </h1>
        </div>
        <StatusIndicator tone="muted" label={`Blueprint Shell · ${module.stageNumber}`} />
      </div>

      <section className="border border-[#DFD6C7] bg-white p-6 space-y-6">
        <p className="text-sm leading-relaxed text-[#3E352F] max-w-3xl">{module.summary}</p>

        <div className="border-t border-[#E6DDD0] pt-5">
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#5A4F47]">
            Enforced Architecture Invariants
          </h2>
          <ul className="mt-3 space-y-2.5">
            {module.keyInvariants.map((rule) => (
              <li key={rule} className="flex items-start gap-2.5 text-sm text-[#1C1714]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2D5A3D]" />
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="border border-dashed border-[#C6B9A6] bg-[#FAF7F2] px-6 py-8 text-center">
          <p className="text-sm font-medium text-[#1C1714]">
            {module.label} data tables &amp; live mutations connect in {module.stageNumber}.
          </p>
          <p className="mt-1 text-xs text-[#5A4F47]">
            This workspace shell locks the exact navigation route (<span className="font-mono">/admin/{module.slug}</span>) and owner workflows from Master Blueprint v3.3.
          </p>
          <div className="mt-4 flex items-center justify-center gap-3">
            <Button variant="secondary" size="sm" onClick={() => onSelectModule('overview')}>
              Return to Overview
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}

function AuditLogsWorkspace({
  overview,
  onSelectModule,
}: {
  overview: AdminSecurityOverviewDto | null;
  onSelectModule: (slug: string) => void;
}) {
  const events = overview?.recentAuditEvents ?? [];
  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#DFD6C7] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Governance &amp; Security &middot; Stage 3 Live
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold text-[#1C1714]">
            Immutable Audit Logs
          </h1>
        </div>
        <StatusIndicator
          tone="nominal"
          label={`MFA Active · ${overview?.mfa.remainingRecoveryCodes ?? 0} Recovery Codes`}
        />
      </div>

      <section className="border border-[#DFD6C7] bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E6DDD0] px-5 py-4">
          <p className="text-xs text-[#5A4F47]">
            Every owner claim, sign-in attempt, MFA verification, and sensitive mutation is recorded append-only.
          </p>
          <Button variant="secondary" size="sm" onClick={() => onSelectModule('overview')}>
            Overview
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DFD6C7] bg-[#FAF7F2] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                <th className="py-2.5 px-5 whitespace-nowrap">Timestamp (UTC)</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Action</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Actor</th>
                <th className="py-2.5 px-5">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6DDD0] text-xs">
              {events.map((evt) => (
                <tr key={evt.id} className="hover:bg-[#FAF7F2]">
                  <td className="py-3 px-5 font-mono text-[#5A4F47] whitespace-nowrap">
                    {evt.createdAt.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="py-3 px-4 font-mono font-medium text-[#1C1714] whitespace-nowrap">
                    {evt.action}
                  </td>
                  <td className="py-3 px-4 text-[#3E352F] whitespace-nowrap">{evt.actorType}</td>
                  <td className="py-3 px-5 text-[#5A4F47]">{evt.reason ?? '—'}</td>
                </tr>
              ))}
              {events.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-6 px-5 text-center text-[#5A4F47]">
                    No audit events recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
