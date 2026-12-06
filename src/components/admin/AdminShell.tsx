import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Eye,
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
} from '../../data/admin-modules.ts';
import {
  authApi,
  type AdminSecurityOverviewDto,
  type AuthSessionUser,
} from '../../lib/auth-client.ts';
import { Button } from '../ui/Primitives.tsx';
import { AdminOverviewWorkspace } from './AdminOverviewWorkspace.tsx';
import { AdminCatalogueWorkspace } from './AdminCatalogueWorkspace.tsx';
import { AdminBundlesWorkspace } from './AdminBundlesWorkspace.tsx';
import { AdminCollectionsWorkspace } from './AdminCollectionsWorkspace.tsx';
import { AdminInventoryWorkspace } from './AdminInventoryWorkspace.tsx';
import { AdminPromotionsWorkspace } from './AdminPromotionsWorkspace.tsx';
import { AdminShippingWorkspace } from './AdminShippingWorkspace.tsx';
import { AdminHolidaysWorkspace } from './AdminHolidaysWorkspace.tsx';
import { AdminOrdersWorkspace } from './AdminOrdersWorkspace.tsx';
import { AdminCodRtoWorkspace } from './AdminCodRtoWorkspace.tsx';
import { AdminPaymentsReconWorkspace } from './AdminPaymentsReconWorkspace.tsx';
import { AdminGstInvoicesWorkspace } from './AdminGstInvoicesWorkspace.tsx';
import { AdminReportsExportsWorkspace } from './AdminReportsExportsWorkspace.tsx';
import { AdminKafkaAuditWorkspace } from './AdminKafkaAuditWorkspace.tsx';
import { AdminMarketingConsentsWorkspace } from './AdminMarketingConsentsWorkspace.tsx';
import { AdminSupportWorkspace } from './AdminSupportWorkspace.tsx';
import { AdminReviewsWorkspace } from './AdminReviewsWorkspace.tsx';
import { AdminJournalCmsWorkspace } from './AdminJournalCmsWorkspace.tsx';
import { AdminHomepagePagesWorkspace } from './AdminHomepagePagesWorkspace.tsx';
import { AdminAiConsoleWorkspace } from './AdminAiConsoleWorkspace.tsx';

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
  const isDemoViewer = ownerUser.role === 'demo_viewer';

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
        m.group.toLowerCase().includes(q),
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
            {isDemoViewer ? 'Read-Only Preview' : 'Owner Console'}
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
            placeholder="Search console..."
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
            {isDemoViewer ? (
              <Eye className="h-3.5 w-3.5 text-[#9A6B2F] shrink-0" />
            ) : (
              <Shield className="h-3.5 w-3.5 text-[#2D5A3D] shrink-0" />
            )}
            <span className="truncate">{ownerUser.name}</span>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            title={isDemoViewer ? 'Exit Read-Only Demo' : 'Sign out of Owner Admin'}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7C2D12] hover:underline shrink-0 cursor-pointer"
          >
            <LogOut className="h-3 w-3" />
            <span>{isDemoViewer ? 'Exit Demo' : 'Lock'}</span>
          </button>
        </div>
        <p className={`text-[11px] font-medium ${isDemoViewer ? 'text-[#9A6B2F]' : 'text-[#2D5A3D]'}`}>
          {isDemoViewer ? 'Read-Only Demo · Writes Blocked' : 'Owner RBAC · TOTP MFA Verified'}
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
            <Button variant="primary" size="sm" onClick={() => onNavigate('/')}>
              <span>View Storefront</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </header>

        <main className="flex-1 px-5 py-7 lg:px-8 max-w-6xl w-full mx-auto space-y-6">
          {isDemoViewer && (
            <div
              role="status"
              className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border border-[#DFD6C7] border-l-2 border-l-[#9A6B2F] bg-white px-4 py-3 text-xs text-[#3E352F]"
            >
              <div className="flex items-start gap-2.5 flex-1 min-w-0">
                <Eye className="mt-0.5 h-4 w-4 text-[#9A6B2F] shrink-0" />
                <p className="leading-relaxed">
                  <strong className="font-semibold text-[#1C1714]">
                    Portfolio Demo Mode (Read-Only)
                  </strong>
                  {' — '}
                  Browse all commerce &amp; operations dashboards live. Creating, editing, or deleting records is blocked on the server and requires Owner Admin MFA sign-in.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="self-start sm:self-center shrink-0 border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#7C2D12] hover:border-[#7C2D12] hover:bg-white cursor-pointer"
              >
                Owner Sign In
              </button>
            </div>
          )}

          {activeModule.slug === 'overview' ? (
            <AdminOverviewWorkspace
              authToken={authToken}
              onSelectModule={handleSelectModule}
            />
          ) : activeModule.slug === 'catalogue' ? (
            <AdminCatalogueWorkspace authToken={authToken} onSelectModule={handleSelectModule} />
          ) : activeModule.slug === 'bundles' ? (
            <AdminBundlesWorkspace authToken={authToken} />
          ) : activeModule.slug === 'collections' ? (
            <AdminCollectionsWorkspace authToken={authToken} />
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
          ) : activeModule.slug === 'reports-exports' ? (
            <AdminReportsExportsWorkspace authToken={authToken} />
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
          ) : activeModule.slug === 'kafka-audit' || activeModule.slug === 'audit-logs' ? (
            <AdminKafkaAuditWorkspace
              authToken={authToken}
              securityOverview={securityOverview}
            />
          ) : activeModule.slug === 'marketing-consents' ? (
            <AdminMarketingConsentsWorkspace authToken={authToken} />
          ) : activeModule.slug === 'support' ? (
            <AdminSupportWorkspace authToken={authToken} />
          ) : activeModule.slug === 'reviews' ? (
            <AdminReviewsWorkspace authToken={authToken} />
          ) : activeModule.slug === 'journal-cms' ? (
            <AdminJournalCmsWorkspace authToken={authToken} />
          ) : activeModule.slug === 'homepage-pages' ? (
            <AdminHomepagePagesWorkspace authToken={authToken} />
          ) : activeModule.slug === 'ai-console' ? (
            <AdminAiConsoleWorkspace authToken={authToken} />
          ) : (
            <AdminOverviewWorkspace
              authToken={authToken}
              onSelectModule={handleSelectModule}
            />
          )}
        </main>
      </div>
    </div>
  );
}
