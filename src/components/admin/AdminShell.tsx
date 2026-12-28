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
    <div className="flex h-full flex-col bg-[#FFFDF9] border-r border-[rgba(33,24,17,0.1)]">
      <div className="flex h-16 items-center justify-between border-b border-[rgba(33,24,17,0.08)] px-5">
        <button
          type="button"
          onClick={() => handleSelectModule('overview')}
          className="text-left cursor-pointer"
        >
          <span className="block font-display text-[21px] font-medium leading-none tracking-[-0.015em] text-[#211811]">
            Chintamani
          </span>
          <span className="mt-1 block text-[11.5px] font-normal text-[#766756]">
            {isDemoViewer ? 'Read-only preview' : 'Owner console'}
          </span>
        </button>
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden h-8 w-8 rounded-full inline-flex items-center justify-center text-[#524334] hover:bg-[#F2E6D3] hover:text-[#211811] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="px-3.5 py-3 border-b border-[rgba(33,24,17,0.07)]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#766756]" />
          <input
            type="search"
            value={sidebarQuery}
            onChange={(e) => setSidebarQuery(e.target.value)}
            placeholder="Find a section..."
            aria-label="Filter admin modules"
            className="w-full h-9 rounded-full border border-transparent bg-[#F2E6D3]/70 pl-8 pr-3 text-[13px] text-[#211811] placeholder:text-[#766756] focus:border-[rgba(33,24,17,0.22)] focus:bg-[#FAF4EC] focus:outline-none transition-colors"
          />
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Owner Admin Modules">
        {ADMIN_MODULE_GROUPS.map((group) => {
          const items = filteredModules.filter((m) => m.group === group);
          if (items.length === 0) return null;

          return (
            <div key={group}>
              <p className="px-3 pb-1.5 text-[11.5px] font-medium text-[#8B5E2A]">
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
                        className={`w-full flex items-center justify-between px-3 py-2 text-left text-[13.5px] rounded-[10px] transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#F2E6D3] text-[#211811] font-medium'
                            : 'text-[#524334] hover:bg-[#FAF4EC] hover:text-[#211811]'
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
          <p className="px-3 text-[13px] text-[#766756]">
            No sections match &ldquo;{sidebarQuery}&rdquo;.
          </p>
        )}
      </nav>

      <div className="border-t border-[rgba(33,24,17,0.08)] bg-[#FAF4EC] px-4 py-3.5 text-xs text-[#524334] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-medium text-[#211811] min-w-0">
            {isDemoViewer ? (
              <Eye className="h-3.5 w-3.5 text-[#8B5E2A] shrink-0" />
            ) : (
              <Shield className="h-3.5 w-3.5 text-[#2D523A] shrink-0" />
            )}
            <span className="truncate">{ownerUser.name}</span>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            title={isDemoViewer ? 'Exit preview' : 'Sign out'}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-[#211811] hover:text-[#8B5E2A] shrink-0 cursor-pointer transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{isDemoViewer ? 'Exit' : 'Lock'}</span>
          </button>
        </div>
        <p className={`text-[11.5px] font-normal ${isDemoViewer ? 'text-[#8B5E2A]' : 'text-[#2D523A]'}`}>
          {isDemoViewer ? 'Preview mode · View only' : 'Owner · Two-factor active'}
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF4EC] text-[#2A2118] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[256px] shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[276px] max-w-[85vw] h-full shadow-2xl">
            {renderSidebarContent()}
          </div>
          <button
            type="button"
            aria-label="Close sidebar overlay"
            onClick={() => setMobileNavOpen(false)}
            className="flex-1 bg-[#211811]/35 cursor-pointer"
          />
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar: Quiet Breadcrumb left, single Storefront CTA right */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[rgba(33,24,17,0.08)] bg-[#FAF4EC] px-5 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open admin menu"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden h-9 w-9 rounded-full inline-flex items-center justify-center border border-[rgba(33,24,17,0.14)] text-[#2A2118] hover:bg-[#F2E6D3] cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[13.5px] truncate">
              <span className="text-[#766756] hidden sm:inline">{activeModule.group}</span>
              <span className="text-[#C8B9A6] hidden sm:inline">/</span>
              <span className="font-medium text-[#211811] truncate">{activeModule.label}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Button variant="primary" size="sm" onClick={() => onNavigate('/')}>
              <span>View storefront</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </header>

        <main className="flex-1 px-5 py-7 lg:px-8 max-w-6xl w-full mx-auto space-y-6">
          {isDemoViewer && (
            <div
              role="status"
              className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-[14px] border border-[rgba(139,94,42,0.22)] bg-[#F2E6D3]/65 px-5 py-3.5 text-[13.5px] text-[#3A2E23]"
            >
              <div className="flex items-start gap-2.5 flex-1 min-w-0">
                <Eye className="mt-0.5 h-4 w-4 text-[#8B5E2A] shrink-0" />
                <p className="leading-relaxed">
                  <strong className="font-medium text-[#211811]">Read-only preview</strong>
                  {' — '}
                  Explore live products, orders, collections, and journal notes. Making changes requires owner sign-in.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="self-start sm:self-center shrink-0 h-8 px-4 rounded-full border border-[rgba(33,24,17,0.18)] bg-[#FFFDF9] text-[12.5px] font-medium text-[#211811] hover:bg-[#211811] hover:text-[#F6EEE2] hover:border-[#211811] transition-colors cursor-pointer"
              >
                Owner sign in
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
