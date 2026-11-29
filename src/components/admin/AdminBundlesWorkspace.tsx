import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Package, Plus } from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import { catalogApi, type AdminCatalogOverviewDto } from '../../lib/catalog-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminBundlesWorkspaceProps {
  authToken: string;
}

export function AdminBundlesWorkspace({ authToken }: AdminBundlesWorkspaceProps) {
  const [overview, setOverview] = useState<AdminCatalogOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [bundleType, setBundleType] = useState<'fixed' | 'custom_kit'>('fixed');
  const [priceRupees, setPriceRupees] = useState('2299');
  const [unitA, setUnitA] = useState('');
  const [unitB, setUnitB] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await catalogApi.getAdminOverview(authToken);
      setOverview(data);
      const activeUnits = data.sellableUnits.filter((u) => u.active);
      if (activeUnits.length >= 2) {
        setUnitA((prev) => prev || activeUnits[0].id);
        setUnitB((prev) => prev || activeUnits[1].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to load bundles.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateBundle = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNoticeMsg(null);
    if (!unitA || !unitB || unitA === unitB) {
      setErrorMsg('Select two distinct sellable units for the ritual bundle.');
      return;
    }

    try {
      const created = await catalogApi.createBundle(authToken, {
        slug: slug.trim().toLowerCase(),
        title: title.trim(),
        subtitle: 'Curated CHINTAMANI ritual set mapped to live sellable_units',
        bundleType,
        status: 'active',
        priceMinor: Math.round(Number(priceRupees) * 100),
        occasionTags: ['Festivals', 'Gifting'],
        components: [
          { sellableUnitId: unitA, quantity: 1 },
          { sellableUnitId: unitB, quantity: 1 },
        ],
      });
      setNoticeMsg(`Created ritual bundle "${created.title}" (${created.components.length} SKUs).`);
      setShowCreate(false);
      setTitle('');
      setSlug('');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to create bundle.');
    }
  };

  if (loading && !overview) {
    return <p className="text-sm text-[#5A4F47]">Loading Bundles &amp; Collections...</p>;
  }

  const activeUnits = overview?.sellableUnits.filter((u) => u.active) ?? [];

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#DFD6C7] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Catalogue &amp; Merchandising &middot; Stage 4 Live
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold text-[#1C1714]">
            Bundles &amp; Collections
          </h1>
        </div>
        <Button variant="primary" size="sm" onClick={() => setShowCreate((p) => !p)}>
          <Plus className="h-3.5 w-3.5" />
          <span>{showCreate ? 'Close Form' : 'New Ritual Bundle'}</span>
        </Button>
      </div>

      {errorMsg && (
        <div className="border-l-2 border-[#991B1B] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B]">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="border-l-2 border-[#2D5A3D] bg-[#F2F7F4] px-4 py-3 text-xs text-[#2D5A3D]">
          {noticeMsg}
        </div>
      )}

      {showCreate && (
        <section className="border border-[#DFD6C7] bg-white p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#1C1714]">
            Create Fixed or Custom Ritual Bundle (Mapped to Canonical sellable_units)
          </h2>
          <form onSubmit={handleCreateBundle} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (!slug) {
                  setSlug(
                    e.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/(^-|-$)/g, ''),
                  );
                }
              }}
              placeholder="Bundle title (e.g. Diwali Sanctum Set)"
              className="border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="diwali-sanctum-set"
              className="border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 font-mono text-xs"
            />
            <select
              value={bundleType}
              onChange={(e) => setBundleType(e.target.value as 'fixed' | 'custom_kit')}
              className="border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 text-xs"
            >
              <option value="fixed">Fixed Puja Set</option>
              <option value="custom_kit">Custom Blessing Kit</option>
            </select>
            <input
              type="number"
              min="1"
              required
              value={priceRupees}
              onChange={(e) => setPriceRupees(e.target.value)}
              placeholder="Bundle price (INR ₹)"
              className="border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 font-mono text-xs"
            />
            <select
              value={unitA}
              onChange={(e) => setUnitA(e.target.value)}
              className="border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 text-xs"
            >
              {activeUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  Component 1: {u.sku} — {u.productTitle}
                </option>
              ))}
            </select>
            <select
              value={unitB}
              onChange={(e) => setUnitB(e.target.value)}
              className="border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 text-xs"
            >
              {activeUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  Component 2: {u.sku} — {u.productTitle}
                </option>
              ))}
            </select>
            <div className="sm:col-span-2 flex justify-end">
              <Button type="submit" variant="primary" size="sm">
                Save Ritual Bundle
              </Button>
            </div>
          </form>
        </section>
      )}

      {overview && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {overview.bundles.map((bundle) => (
            <article key={bundle.id} className="border border-[#DFD6C7] bg-white p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-[#E6DDD0] pb-3.5">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#9A6B2F]">
                    {bundle.bundleType === 'fixed' ? 'Fixed Set' : 'Custom Kit'} &middot; {bundle.slug}
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-semibold text-[#1C1714]">
                    {bundle.title}
                  </h2>
                </div>
                <StatusIndicator tone="nominal" label={formatInrMinor(bundle.priceMinor)} />
              </div>

              <p className="text-xs text-[#5A4F47]">{bundle.subtitle}</p>

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                  Expanded Sellable Units (Locked Ascending at Checkout)
                </p>
                <ul className="divide-y divide-[#E6DDD0] border border-[#E6DDD0] bg-[#FAF7F2]">
                  {bundle.components.map((comp) => (
                    <li
                      key={`${bundle.id}-${comp.sellableUnitId}`}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                    >
                      <span className="flex items-center gap-2 text-[#1C1714] min-w-0">
                        <Package className="h-3.5 w-3.5 text-[#9A6B2F] shrink-0" />
                        <span className="truncate">
                          {comp.quantity}× {comp.titleSnapshot}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-[#5A4F47] shrink-0">
                        {comp.sku}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-center justify-between pt-1 text-xs text-[#5A4F47]">
                <span>Separate MRP: {formatInrMinor(bundle.compareAtMinor)}</span>
                <span className="font-medium text-[#2D5A3D]">
                  Set savings: {formatInrMinor(bundle.savingsMinor)}
                </span>
              </div>
            </article>
          ))}
        </section>
      )}
    </>
  );
}
