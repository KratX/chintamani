import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Layers, Plus, RefreshCw } from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import { catalogApi } from '../../lib/catalog-client.ts';
import type { CatalogCollection, CatalogProduct } from '../../services/catalog-store.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminCollectionsWorkspaceProps {
  authToken: string;
}

function slugifyTitle(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}

export function AdminCollectionsWorkspace({ authToken }: AdminCollectionsWorkspaceProps) {
  const [collections, setCollections] = useState<CatalogCollection[]>([]);
  const [activeProducts, setActiveProducts] = useState<CatalogProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'active' | 'draft'>('active');
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const overview = await catalogApi.getAdminOverview(authToken);
      setCollections(overview.collections);
      const livePublic = overview.products.filter(
        (p) => p.status === 'active' && p.categoryStatus === 'active',
      );
      setActiveProducts(livePublic);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load collections.',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const toggleProductSlug = (prodSlug: string) => {
    setSelectedSlugs((prev) =>
      prev.includes(prodSlug) ? prev.filter((s) => s !== prodSlug) : [...prev, prodSlug],
    );
  };

  const handleCreateCollection = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    const cleanSlug = (slug.trim() || slugifyTitle(title)).toLowerCase();
    if (!title.trim() || cleanSlug.length < 3) {
      setError('Enter a collection title and valid lowercase slug (at least 3 characters).');
      return;
    }
    if (selectedSlugs.length === 0) {
      setError('Select at least one active public product for this collection.');
      return;
    }

    setSaving(true);
    try {
      const created = await catalogApi.createCollection(authToken, {
        title: title.trim(),
        slug: cleanSlug,
        description: description.trim() || `Curated ${title.trim()} sacred craft selection.`,
        status,
        productSlugs: selectedSlugs,
      });
      setTitle('');
      setSlug('');
      setDescription('');
      setSelectedSlugs([]);
      setSuccessMsg(
        `Created ${created.status} collection "${created.title}" (${created.productSlugs.length} items) and recorded in audit_events.`,
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to create collection.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (col: CatalogCollection) => {
    setTogglingId(col.id);
    setError(null);
    setSuccessMsg(null);
    const nextStatus: 'active' | 'draft' = col.status === 'active' ? 'draft' : 'active';
    try {
      const updated = await catalogApi.updateCollectionStatus(authToken, col.id, nextStatus);
      setSuccessMsg(`Updated "${updated.title}" visibility to ${updated.status}.`);
      await loadData();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to update collection status.',
      );
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#DFD6C7] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Catalogue &middot; Occasion &amp; Festival Curation
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold text-[#1C1714]">
            Curated Collections
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <StatusIndicator tone="nominal" label="Draft Products Blocked" />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadData()}
            disabled={loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="border border-[#9F2D2D]/40 bg-[#FDF2F2] px-4 py-3 text-sm text-[#7F1D1D]"
        >
          {error}
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="border border-[#2D5A3D]/40 bg-[#F2F7F4] px-4 py-3 text-sm text-[#2D5A3D] flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Existing Collections List */}
        <section className="lg:col-span-7 border border-[#DFD6C7] bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E6DDD0] px-5 py-4">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[#9A6B2F]" />
              <h2 className="font-sans text-sm font-semibold text-[#1C1714]">
                Storefront Collections ({collections.length})
              </h2>
            </div>
            <span className="font-mono text-xs text-[#5A4F47]">
              {collections.filter((c) => c.status === 'active').length} active
            </span>
          </div>

          <div className="divide-y divide-[#E6DDD0]">
            {collections.map((col) => (
              <div key={col.id} className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h3 className="font-sans text-base font-semibold text-[#1C1714]">
                        {col.title}
                      </h3>
                      <StatusIndicator
                        tone={col.status === 'active' ? 'nominal' : 'muted'}
                        label={col.status === 'active' ? 'Active' : 'Draft'}
                      />
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-[#786B60]">
                      /collections/{col.slug}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={togglingId === col.id}
                    onClick={() => void handleToggleStatus(col)}
                  >
                    {col.status === 'active' ? 'Move to Draft' : 'Publish Active'}
                  </Button>
                </div>

                <p className="text-xs leading-relaxed text-[#5A4F47]">{col.description}</p>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {col.productSlugs.map((prodSlug) => {
                    const matched = activeProducts.find((p) => p.slug === prodSlug);
                    return (
                      <span
                        key={prodSlug}
                        className="border border-[#DFD6C7] bg-[#FAF7F2] px-2 py-0.5 text-[11px] text-[#3E352F]"
                      >
                        {matched?.title ?? prodSlug}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Create New Collection Form */}
        <section className="lg:col-span-5 border border-[#DFD6C7] bg-white p-5">
          <div className="flex items-center gap-2 border-b border-[#E6DDD0] pb-3.5">
            <Plus className="h-4 w-4 text-[#7C2D12]" />
            <h2 className="font-sans text-sm font-semibold text-[#1C1714]">
              Create Festival or Occasion Collection
            </h2>
          </div>

          <form onSubmit={(e) => void handleCreateCollection(e)} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="col-title"
                className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#5A4F47]"
              >
                Collection Title
              </label>
              <input
                id="col-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (!slug) {
                    setSlug(slugifyTitle(e.target.value));
                  }
                }}
                placeholder="e.g. Diwali Deepam & Aarti Edit"
                className="mt-1.5 w-full rounded-[2px] border border-[#DFD6C7] bg-white px-3 py-2 text-sm text-[#1C1714] focus:border-[#9A6B2F] focus:outline-none"
                required
              />
            </div>

            <div>
              <label
                htmlFor="col-slug"
                className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#5A4F47]"
              >
                Canonical Slug
              </label>
              <input
                id="col-slug"
                type="text"
                value={slug}
                onChange={(e) => setSlug(slugifyTitle(e.target.value))}
                placeholder="diwali-deepam-aarti-edit"
                className="mt-1.5 w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 font-mono text-xs text-[#1C1714] focus:border-[#9A6B2F] focus:bg-white focus:outline-none"
                required
              />
            </div>

            <div>
              <label
                htmlFor="col-desc"
                className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#5A4F47]"
              >
                Editorial Description
              </label>
              <textarea
                id="col-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Factual craft description for storefront shoppers..."
                className="mt-1.5 w-full rounded-[2px] border border-[#DFD6C7] bg-white px-3 py-2 text-sm text-[#1C1714] focus:border-[#9A6B2F] focus:outline-none"
                required
              />
            </div>

            <div>
              <label
                htmlFor="col-status"
                className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#5A4F47]"
              >
                Visibility
              </label>
              <select
                id="col-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as 'active' | 'draft')}
                className="mt-1.5 w-full rounded-[2px] border border-[#DFD6C7] bg-white px-3 py-2 text-sm text-[#1C1714] focus:border-[#9A6B2F] focus:outline-none"
              >
                <option value="active">Active (Live on Storefront)</option>
                <option value="draft">Draft (Hidden from Storefront)</option>
              </select>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                Include Active Public Products
              </p>
              <p className="mt-0.5 text-[11px] text-[#786B60]">
                Draft categories and staged items are strictly excluded.
              </p>
              <div className="mt-2 space-y-1.5 border border-[#E6DDD0] bg-[#FAF7F2] p-3">
                {activeProducts.map((prod) => (
                  <label
                    key={prod.id}
                    className="flex items-center gap-2.5 text-xs text-[#1C1714] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedSlugs.includes(prod.slug)}
                      onChange={() => toggleProductSlug(prod.slug)}
                      className="h-3.5 w-3.5 accent-[#7C2D12]"
                    />
                    <span className="font-medium">{prod.title}</span>
                    <span className="text-[#786B60]">({prod.categoryName})</span>
                  </label>
                ))}
              </div>
            </div>

            <Button type="submit" variant="primary" size="md" className="w-full" disabled={saving}>
              {saving ? 'Saving Collection...' : 'Create Collection'}
            </Button>
          </form>
        </section>
      </div>
    </div>
  );
}
