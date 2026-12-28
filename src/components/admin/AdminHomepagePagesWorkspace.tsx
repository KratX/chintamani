import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  FileText,
  Globe,
  Home,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import { catalogApi } from '../../lib/catalog-client.ts';
import type { CatalogProduct } from '../../services/catalog-store.ts';
import {
  cmsDocToEditorialText,
  MAX_FEATURED_HOMEPAGE_PRODUCTS,
  parseEditorialTextToCmsDoc,
} from '../../domain/cms-seo.ts';
import { ApiClientError } from '../../lib/auth-client.ts';
import { cmsSeoApi } from '../../lib/cms-seo-client.ts';
import type {
  CmsPolicyPageDto,
  HomepageConfigDto,
  SeoRedirectDto,
} from '../../services/cms-seo-store.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminHomepagePagesWorkspaceProps {
  authToken: string;
}

type ActiveTab = 'homepage' | 'policies' | 'redirects';

export function AdminHomepagePagesWorkspace({ authToken }: AdminHomepagePagesWorkspaceProps) {
  const [tab, setTab] = useState<ActiveTab>('homepage');
  const [homepage, setHomepage] = useState<HomepageConfigDto | null>(null);
  const [policies, setPolicies] = useState<CmsPolicyPageDto[]>([]);
  const [redirects, setRedirects] = useState<SeoRedirectDto[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<CatalogProduct[]>([]);

  // Policy editor state
  const [selectedPolicySlug, setSelectedPolicySlug] = useState('order-finality');
  const [policyTitle, setPolicyTitle] = useState('');
  const [policySummary, setPolicySummary] = useState('');
  const [policyEffectiveDate, setPolicyEffectiveDate] = useState('2026-01-01');
  const [policyBodyText, setPolicyBodyText] = useState('');
  const [policyReason, setPolicyReason] = useState('Updated statutory clarity');

  // New redirect form state
  const [newSourcePath, setNewSourcePath] = useState('');
  const [newTargetPath, setNewTargetPath] = useState('');
  const [newStatusCode, setNewStatusCode] = useState<301 | 302>(301);
  const [newReason, setNewReason] = useState('');

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const hydratePolicyForm = useCallback((pol: CmsPolicyPageDto) => {
    setPolicyTitle(pol.title);
    setPolicySummary(pol.summary);
    setPolicyEffectiveDate(pol.effectiveDateIst);
    setPolicyBodyText(cmsDocToEditorialText(pol.contentDoc));
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [hpRes, polRes, redirRes, prodRes] = await Promise.all([
        cmsSeoApi.getAdminHomepage(authToken),
        cmsSeoApi.listAdminPolicies(authToken),
        cmsSeoApi.listAdminRedirects(authToken),
        catalogApi.searchPublicProducts({}),
      ]);
      setHomepage(hpRes.homepage);
      setPolicies(polRes.policies);
      setRedirects(redirRes.redirects);
      setCatalogProducts(prodRes.products);

      const activePol =
        polRes.policies.find((p) => p.slug === selectedPolicySlug) ?? polRes.policies[0];
      if (activePol) {
        setSelectedPolicySlug(activePol.slug);
        hydratePolicyForm(activePol);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to load storefront CMS settings.',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken, selectedPolicySlug, hydratePolicyForm]);

  useEffect(() => {
    void loadAll();
  }, [authToken]);

  const handleSaveHomepage = async (e: FormEvent) => {
    e.preventDefault();
    if (!homepage) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await cmsSeoApi.updateAdminHomepage(authToken, {
        announcementBarEnabled: homepage.announcementBarEnabled,
        announcementBarText: homepage.announcementBarText,
        heroEyebrow: homepage.heroEyebrow,
        heroHeadline: homepage.heroHeadline,
        heroSubheadline: homepage.heroSubheadline,
        heroPrimaryCtaLabel: homepage.heroPrimaryCtaLabel,
        heroPrimaryCtaPath: homepage.heroPrimaryCtaPath,
        featuredSectionTitle: homepage.featuredSectionTitle,
        featuredProductSlugs: homepage.featuredProductSlugs,
        journalSectionEnabled: homepage.journalSectionEnabled,
      });
      setHomepage(res.homepage);
      setNoticeMsg('Storefront homepage curation saved and logged to audit trail.');
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to save homepage configuration.',
      );
    } finally {
      setBusy(false);
    }
  };

  const toggleFeaturedSlug = (slug: string) => {
    if (!homepage) return;
    const has = homepage.featuredProductSlugs.includes(slug);
    if (has) {
      setHomepage({
        ...homepage,
        featuredProductSlugs: homepage.featuredProductSlugs.filter((s) => s !== slug),
      });
    } else {
      if (homepage.featuredProductSlugs.length >= MAX_FEATURED_HOMEPAGE_PRODUCTS) {
        setErrorMsg(
          `Calm storefront ceiling: select at most ${MAX_FEATURED_HOMEPAGE_PRODUCTS} featured products.`,
        );
        return;
      }
      setErrorMsg(null);
      setHomepage({
        ...homepage,
        featuredProductSlugs: [...homepage.featuredProductSlugs, slug],
      });
    }
  };

  const handleSavePolicy = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const { policy } = await cmsSeoApi.updateAdminPolicy(authToken, selectedPolicySlug, {
        title: policyTitle,
        summary: policySummary,
        effectiveDateIst: policyEffectiveDate,
        contentDoc: parseEditorialTextToCmsDoc(policyBodyText),
        reason: policyReason,
      });
      setPolicies((prev) => prev.map((p) => (p.slug === policy.slug ? policy : p)));
      hydratePolicyForm(policy);
      setNoticeMsg(
        `Policy "${policy.slug}" published as ${policy.versionLabel} (immutable audit logged).`,
      );
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to save policy page.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRedirect = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const { redirect } = await cmsSeoApi.createAdminRedirect(authToken, {
        sourcePath: newSourcePath,
        targetPath: newTargetPath,
        statusCode: newStatusCode,
        reason: newReason,
      });
      setRedirects((prev) => [redirect, ...prev]);
      setNewSourcePath('');
      setNewTargetPath('');
      setNewReason('');
      setNoticeMsg(
        `Active HTTP ${redirect.statusCode} redirect added: ${redirect.sourcePath} → ${redirect.targetPath}`,
      );
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to add redirect.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRedirect = async (redir: SeoRedirectDto) => {
    setErrorMsg(null);
    try {
      const { redirect } = await cmsSeoApi.toggleAdminRedirect(
        authToken,
        redir.id,
        !redir.isActive,
      );
      setRedirects((prev) => prev.map((r) => (r.id === redirect.id ? redirect : r)));
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to update redirect.');
    }
  };

  const handleDeleteRedirect = async (id: string) => {
    setErrorMsg(null);
    try {
      await cmsSeoApi.deleteAdminRedirect(authToken, id);
      setRedirects((prev) => prev.filter((r) => r.id !== id));
      setNoticeMsg('Redirect rule removed.');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to delete redirect.');
    }
  };

  const activePolicy = policies.find((p) => p.slug === selectedPolicySlug) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#E3D8C8] pb-5">
        <div>
          <p className="text-[12.5px] font-normal text-[#8B5E2A]">
            Editorial
          </p>
          <h1 className="mt-1.5 font-display text-[32px] font-normal leading-[1.1] tracking-[-0.02em] text-[#211811]">
            Storefront &amp; pages
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <StatusIndicator tone="nominal" label="Sitemap & Robots Live" />
          <Button variant="secondary" size="sm" onClick={() => void loadAll()}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: 'homepage', label: 'Homepage Curation', icon: Home },
            { key: 'policies', label: `Policy Pages (${policies.length})`, icon: FileText },
            { key: 'redirects', label: `SEO Redirects & Sitemap (${redirects.length})`, icon: Globe },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setTab(item.key);
                setErrorMsg(null);
                setNoticeMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border transition-colors cursor-pointer ${
                active
                  ? 'border-[#211811] bg-[#F9F0EC] text-[#211811]'
                  : 'border-[#E3D8C8] bg-white text-[#6E5F4E] hover:border-[#9A6B2F]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div className="border-l-2 border-[#8F3426] bg-[#FBF1EE] px-4 py-3 text-sm text-[#8F3426]">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="border-l-2 border-[#2D5A3D] bg-[#EEF4EF] px-4 py-3 text-sm text-[#2D523A]">
          {noticeMsg}
        </div>
      )}

      {loading ? (
        <div className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-8 text-sm text-[#6E5F4E]">
          Loading storefront CMS configuration...
        </div>
      ) : (
        <>
          {/* TAB 1: Homepage Curation */}
          {tab === 'homepage' && homepage && (
            <form
              onSubmit={handleSaveHomepage}
              className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-6 space-y-6"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex items-center gap-2.5 text-sm text-[#211811] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={homepage.announcementBarEnabled}
                    onChange={(e) =>
                      setHomepage({ ...homepage, announcementBarEnabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#7C2D12]"
                  />
                  <span>Show Top Announcement Strip</span>
                </label>

                <label className="flex items-center gap-2.5 text-sm text-[#211811] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={homepage.journalSectionEnabled}
                    onChange={(e) =>
                      setHomepage({ ...homepage, journalSectionEnabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#7C2D12]"
                  />
                  <span>Show Editorial Journal Band on Homepage</span>
                </label>
              </div>

              <div>
                <label
                  htmlFor="hp-announcement-text"
                  className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]"
                >
                  Announcement Bar Copy
                </label>
                <input
                  id="hp-announcement-text"
                  type="text"
                  value={homepage.announcementBarText}
                  onChange={(e) =>
                    setHomepage({ ...homepage, announcementBarText: e.target.value })
                  }
                  className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm text-[#211811]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="hp-hero-eyebrow"
                    className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]"
                  >
                    Hero Eyebrow
                  </label>
                  <input
                    id="hp-hero-eyebrow"
                    type="text"
                    value={homepage.heroEyebrow}
                    onChange={(e) => setHomepage({ ...homepage, heroEyebrow: e.target.value })}
                    className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm text-[#211811]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="hp-hero-headline"
                    className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]"
                  >
                    Hero Headline
                  </label>
                  <input
                    id="hp-hero-headline"
                    type="text"
                    value={homepage.heroHeadline}
                    onChange={(e) => setHomepage({ ...homepage, heroHeadline: e.target.value })}
                    className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm text-[#211811]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="hp-hero-subheadline"
                  className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]"
                >
                  Hero Subheadline
                </label>
                <textarea
                  id="hp-hero-subheadline"
                  rows={2}
                  value={homepage.heroSubheadline}
                  onChange={(e) => setHomepage({ ...homepage, heroSubheadline: e.target.value })}
                  className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm text-[#211811]"
                />
              </div>

              <div className="space-y-2.5 border-t border-[#EAE0D3] pt-4">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
                    Curated Featured Pieces (Calm Ceiling: Max {MAX_FEATURED_HOMEPAGE_PRODUCTS})
                  </p>
                  <span className="font-mono text-xs text-[#8B5E2A]">
                    {homepage.featuredProductSlugs.length}/{MAX_FEATURED_HOMEPAGE_PRODUCTS} selected
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {catalogProducts.map((p) => {
                    const checked = homepage.featuredProductSlugs.includes(p.slug);
                    return (
                      <label
                        key={p.slug}
                        className={`flex items-center justify-between border px-3.5 py-2.5 text-xs cursor-pointer ${
                          checked
                            ? 'border-[#211811] bg-[#F9F0EC] text-[#211811]'
                            : 'border-[#E3D8C8] bg-white text-[#6E5F4E]'
                        }`}
                      >
                        <span className="font-medium truncate pr-2">{p.title}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleFeaturedSlug(p.slug)}
                          className="h-4 w-4 accent-[#7C2D12] shrink-0"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end border-t border-[#EAE0D3] pt-4">
                <Button type="submit" variant="primary" size="sm" disabled={busy}>
                  <Save className="h-3.5 w-3.5" />
                  <span>{busy ? 'Saving...' : 'Save Homepage Curation'}</span>
                </Button>
              </div>
            </form>
          )}

          {/* TAB 2: Versioned Policy Pages */}
          {tab === 'policies' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              <ul className="xl:col-span-4 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] divide-y divide-[#EAE0D3]">
                {policies.map((pol) => {
                  const selected = pol.slug === selectedPolicySlug;
                  return (
                    <li key={pol.slug}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPolicySlug(pol.slug);
                          hydratePolicyForm(pol);
                          setErrorMsg(null);
                          setNoticeMsg(null);
                        }}
                        className={`w-full px-4 py-3.5 text-left cursor-pointer space-y-1 ${
                          selected
                            ? 'bg-[#F9F0EC] border-l-2 border-[#211811]'
                            : 'bg-white hover:bg-[#FAF4EC]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-[#211811]">
                            /policies/{pol.slug}
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-[#2D523A]">
                            {pol.versionLabel}
                          </span>
                        </div>
                        <p className="text-xs text-[#6E5F4E] truncate">{pol.title}</p>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {activePolicy && (
                <form
                  onSubmit={handleSavePolicy}
                  className="xl:col-span-8 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE0D3] pb-3.5">
                    <div>
                      <p className="font-mono text-xs text-[#8B5E2A]">
                        /policies/{activePolicy.slug} &middot; Current {activePolicy.versionLabel}
                      </p>
                      <h2 className="mt-0.5 font-display text-2xl font-semibold text-[#211811]">
                        {activePolicy.title}
                      </h2>
                    </div>
                    <StatusIndicator tone="nominal" label="Auto-Bumps Version on Save" />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
                        Policy Title
                      </label>
                      <input
                        type="text"
                        required
                        value={policyTitle}
                        onChange={(e) => setPolicyTitle(e.target.value)}
                        className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm text-[#211811]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
                        Effective Date (IST)
                      </label>
                      <input
                        type="date"
                        required
                        value={policyEffectiveDate}
                        onChange={(e) => setPolicyEffectiveDate(e.target.value)}
                        className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 font-mono text-xs text-[#211811]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
                      Summary
                    </label>
                    <input
                      type="text"
                      required
                      value={policySummary}
                      onChange={(e) => setPolicySummary(e.target.value)}
                      className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm text-[#211811]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
                      Structured Policy Clauses (## Heading, - Bullet)
                    </label>
                    <textarea
                      rows={8}
                      required
                      value={policyBodyText}
                      onChange={(e) => setPolicyBodyText(e.target.value)}
                      className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 font-mono text-xs leading-relaxed text-[#211811]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
                      Audit Update Reason
                    </label>
                    <input
                      type="text"
                      required
                      value={policyReason}
                      onChange={(e) => setPolicyReason(e.target.value)}
                      className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-xs text-[#211811]"
                    />
                  </div>

                  <div className="flex justify-end border-t border-[#EAE0D3] pt-4">
                    <Button type="submit" variant="primary" size="sm" disabled={busy}>
                      <Save className="h-3.5 w-3.5" />
                      <span>{busy ? 'Publishing...' : 'Publish Next Policy Version'}</span>
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* TAB 3: SEO Redirects & Sitemap */}
          {tab === 'redirects' && (
            <div className="space-y-6">
              {/* Sitemap & Robots Endpoints Summary */}
              <div className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8B5E2A]">
                    Crawl Discovery Endpoints
                  </p>
                  <p className="text-sm text-[#524334]">
                    Dynamic <span className="font-mono text-[#211811]">/sitemap.xml</span> includes
                    only active public products, published Journal editions, and Policy pages —
                    drafts and <span className="font-mono">/admin</span> are strictly excluded.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href="/sitemap.xml"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-1.5 font-mono text-xs text-[#211811] hover:border-[#211811]"
                  >
                    <span>/sitemap.xml</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                  <a
                    href="/robots.txt"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-1.5 font-mono text-xs text-[#211811] hover:border-[#211811]"
                  >
                    <span>/robots.txt</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>

              {/* Add Redirect Rule Form */}
              <form
                onSubmit={handleCreateRedirect}
                className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-5 space-y-4"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#211811]">
                  Add Same-Origin 301 / 302 Redirect (Open-Redirect &amp; Loop Protected)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="redir-source"
                      className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]"
                    >
                      Source Path
                    </label>
                    <input
                      id="redir-source"
                      type="text"
                      required
                      value={newSourcePath}
                      onChange={(e) => setNewSourcePath(e.target.value)}
                      placeholder="/old-slug"
                      className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 font-mono text-xs text-[#211811]"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label
                      htmlFor="redir-target"
                      className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]"
                    >
                      Internal Target Path
                    </label>
                    <input
                      id="redir-target"
                      type="text"
                      required
                      value={newTargetPath}
                      onChange={(e) => setNewTargetPath(e.target.value)}
                      placeholder="/product/hand-cast-sandhya-brass-diya"
                      className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 font-mono text-xs text-[#211811]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="redir-code"
                      className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]"
                    >
                      HTTP Code
                    </label>
                    <select
                      id="redir-code"
                      value={newStatusCode}
                      onChange={(e) => setNewStatusCode(Number(e.target.value) as 301 | 302)}
                      className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 font-mono text-xs text-[#211811]"
                    >
                      <option value={301}>301 Permanent</option>
                      <option value={302}>302 Temporary</option>
                    </select>
                  </div>
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="redir-reason"
                      className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]"
                    >
                      Audit Reason
                    </label>
                    <input
                      id="redir-reason"
                      type="text"
                      required
                      minLength={3}
                      value={newReason}
                      onChange={(e) => setNewReason(e.target.value)}
                      placeholder="Renamed product slug"
                      className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-xs text-[#211811]"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" variant="primary" size="sm" disabled={busy}>
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Redirect Rule</span>
                  </Button>
                </div>
              </form>

              {/* Redirects Table */}
              <div className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                      <th className="py-2.5 px-4 whitespace-nowrap">Source</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Target</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Code</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Hits</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">State</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE0D3] text-xs">
                    {redirects.map((r) => (
                      <tr key={r.id} className="hover:bg-[#FAF4EC]">
                        <td className="py-3 px-4 font-mono font-medium text-[#211811] whitespace-nowrap">
                          {r.sourcePath}
                        </td>
                        <td className="py-3 px-4 font-mono text-[#524334]">
                          <p className="truncate max-w-[260px]">{r.targetPath}</p>
                          <p className="font-sans text-[11px] text-[#786B60] truncate max-w-[260px]">
                            {r.reason}
                          </p>
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-[#8B5E2A] whitespace-nowrap">
                          {r.statusCode}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-[#524334] whitespace-nowrap">
                          {r.hitCount}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <StatusIndicator
                            tone={r.isActive ? 'nominal' : 'muted'}
                            label={r.isActive ? 'Active' : 'Paused'}
                          />
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => void handleToggleRedirect(r)}
                            >
                              {r.isActive ? 'Pause' : 'Enable'}
                            </Button>
                            <button
                              type="button"
                              aria-label={`Delete redirect ${r.sourcePath}`}
                              onClick={() => void handleDeleteRedirect(r.id)}
                              className="p-1.5 text-[#786B60] hover:text-[#8F3426] cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
