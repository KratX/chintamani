import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Download, Eye, EyeOff, Plus, Upload } from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import {
  catalogApi,
  type AdminCatalogOverviewDto,
  type CsvImportResultDto,
} from '../../lib/catalog-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminCatalogueWorkspaceProps {
  authToken: string;
  onSelectModule: (slug: string) => void;
}

export function AdminCatalogueWorkspace({
  authToken,
  onSelectModule,
}: AdminCatalogueWorkspaceProps) {
  const [overview, setOverview] = useState<AdminCatalogOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Inline Add Product form state
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newCategorySlug, setNewCategorySlug] = useState('brass-diya');
  const [newSku, setNewSku] = useState('');
  const [newVariantLabel, setNewVariantLabel] = useState('Standard');
  const [newMrpRupees, setNewMrpRupees] = useState('1499');
  const [newQty, setNewQty] = useState('15');
  const [newHsn, setNewHsn] = useState('83062990');

  // Bulk CSV panel state
  const [showCsvPanel, setShowCsvPanel] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvResult, setCsvResult] = useState<CsvImportResultDto | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await catalogApi.getAdminOverview(authToken);
      setOverview(data);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to load catalogue data.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleToggleCategory = async (categoryId: string, currentStatus: string) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    const nextStatus = currentStatus === 'active' ? 'draft' : 'active';
    try {
      const updated = await catalogApi.updateCategoryStatus(authToken, categoryId, nextStatus);
      setNoticeMsg(`Category "${updated.name}" is now ${updated.status}.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to update category.');
    }
  };

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNoticeMsg(null);
    const mrpMinor = Math.round(Number(newMrpRupees) * 100);
    const availableQty = Math.max(0, Math.round(Number(newQty)));

    try {
      const created = await catalogApi.createProduct(authToken, {
        categorySlug: newCategorySlug,
        slug: newSlug.trim().toLowerCase(),
        title: newTitle.trim(),
        subtitle: `${newTitle.trim()} — crafted for daily Indian home ritual`,
        materialSummary: 'Solid artisanal craft · Verified dimensions and box contents',
        status: 'active',
        occasionTags: ['Daily Puja'],
        whatsInBox: [`1 × ${newTitle.trim()}`],
        dimensionsSummary: 'Standard altar dimensions',
        weightGrams: 250,
        packagingNotes: 'Cushioned craft carton',
        careInstructions: 'Wipe gently with a soft dry cotton cloth.',
        countryOfOrigin: 'India',
        packerDetails: 'CHINTAMANI Crafts, India',
        hsnCode: newHsn.trim(),
        gstRateBps: 1200,
        variant: {
          sku: newSku.trim().toUpperCase(),
          label: newVariantLabel.trim(),
          mrpMinor,
          stockState: availableQty > 0 ? 'in_stock' : 'out_of_stock',
          availableQty,
        },
      });
      setNoticeMsg(
        `Created "${created.title}" with SKU ${created.variants[0]?.sku} and stock tracking unit.`,
      );
      setShowAddProduct(false);
      setNewTitle('');
      setNewSlug('');
      setNewSku('');
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to create product.');
    }
  };

  const handleLoadCurrentCsv = async () => {
    setErrorMsg(null);
    try {
      const text = await catalogApi.exportCsvText(authToken);
      setCsvText(text);
      setShowCsvPanel(true);
      setCsvResult(null);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to export CSV.');
    }
  };

  const handleRunCsvImport = async (dryRun: boolean) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await catalogApi.importCsv(authToken, csvText, dryRun);
      setCsvResult(res);
      if (res.applied) {
        setNoticeMsg(
          `Bulk CSV applied: ${res.createdCount} created, ${res.updatedCount} updated.`,
        );
        await loadOverview();
      }
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'CSV import failed.');
    }
  };

  if (loading && !overview) {
    return <p className="text-sm text-[#6E5F4E]">Loading CHINTAMANI Catalogue...</p>;
  }

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#E3D8C8] pb-5">
        <div>
          <p className="text-[12.5px] font-normal text-[#8B5E2A]">
            Catalogue
          </p>
          <h1 className="mt-1.5 font-display text-[32px] font-normal leading-[1.1] tracking-[-0.02em] text-[#211811]">
            Catalogue
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => void handleLoadCurrentCsv()}>
            <Download className="h-3.5 w-3.5" />
            <span>Bulk CSV</span>
          </Button>
          <Button variant="primary" size="sm" onClick={() => setShowAddProduct((p) => !p)}>
            <Plus className="h-3.5 w-3.5" />
            <span>{showAddProduct ? 'Close Form' : 'New Product'}</span>
          </Button>
        </div>
      </div>

      {errorMsg && (
        <div className="border-l-2 border-[#8F3426] bg-[#FBF1EE] px-4 py-3 text-xs text-[#8F3426]">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="border-l-2 border-[#2D5A3D] bg-[#EEF4EF] px-4 py-3 text-xs text-[#2D523A]">
          {noticeMsg}
        </div>
      )}

      {/* Media Adapter Readiness Strip */}
      {overview && (
        <section className="grid grid-cols-1 md:grid-cols-2 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] divide-y md:divide-y-0 md:divide-x divide-[#DFD6C7]">
          <div className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[12px] font-medium text-[#6E5F4E]">
                Product images
              </p>
              <p className="mt-0.5 text-[12.5px] text-[#524334]">
                Signed upload access for storefront photography.
              </p>
            </div>
            <StatusIndicator
              tone={overview.media.imageKitConfigured ? 'nominal' : 'muted'}
              label={overview.media.imageKitConfigured ? 'Connected' : 'Local assets'}
            />
          </div>
          <div className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[12px] font-medium text-[#6E5F4E]">
                Private file storage
              </p>
              <p className="mt-0.5 text-[12.5px] text-[#524334]">
                Protected storage for invoices, damage photos, and CSV exports.
              </p>
            </div>
            <StatusIndicator
              tone={overview.media.b2Configured ? 'nominal' : 'muted'}
              label={overview.media.b2Configured ? 'Connected' : 'Local mode'}
            />
          </div>
        </section>
      )}

      {/* Inline Add Product Form */}
      {showAddProduct && overview && (
        <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#211811]">
            Add product &amp; first variant
          </h2>
          <form onSubmit={handleCreateProduct} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => {
                setNewTitle(e.target.value);
                if (!newSlug) {
                  setNewSlug(
                    e.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/(^-|-$)/g, ''),
                  );
                }
              }}
              placeholder="Product title"
              className="sm:col-span-2 border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              value={newSlug}
              onChange={(e) => setNewSlug(e.target.value)}
              placeholder="url-slug"
              className="border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 font-mono text-xs"
            />
            <select
              value={newCategorySlug}
              onChange={(e) => setNewCategorySlug(e.target.value)}
              className="border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-xs"
            >
              {overview.categories.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name} ({c.status})
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={newSku}
              onChange={(e) => setNewSku(e.target.value.toUpperCase())}
              placeholder="SKU (e.g. CHIN-DIYA-BR-20)"
              className="border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 font-mono text-xs"
            />
            <input
              type="text"
              required
              value={newVariantLabel}
              onChange={(e) => setNewVariantLabel(e.target.value)}
              placeholder="Variant label"
              className="border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-xs"
            />
            <input
              type="number"
              min="1"
              required
              value={newMrpRupees}
              onChange={(e) => setNewMrpRupees(e.target.value)}
              placeholder="MRP (INR ₹)"
              className="border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 font-mono text-xs"
            />
            <div className="flex gap-2">
              <input
                type="number"
                min="0"
                required
                value={newQty}
                onChange={(e) => setNewQty(e.target.value)}
                placeholder="Qty"
                className="w-20 border border-[#C6B9A6] bg-[#FAF4EC] px-2.5 py-2 font-mono text-xs"
              />
              <input
                type="text"
                required
                value={newHsn}
                onChange={(e) => setNewHsn(e.target.value)}
                placeholder="HSN"
                className="flex-1 border border-[#C6B9A6] bg-[#FAF4EC] px-2.5 py-2 font-mono text-xs"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
              <Button type="submit" variant="primary" size="sm">
                Create Product &amp; Sellable Unit
              </Button>
            </div>
          </form>
        </section>
      )}

      {/* Bulk CSV Export / Dry-Run Import Drawer */}
      {showCsvPanel && (
        <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#211811]">
                Bulk CSV Export &amp; Dry-Run Import
              </h2>
              <p className="text-xs text-[#6E5F4E]">
                Exports sanitize spreadsheet formulas automatically. Always validate with Dry-Run before committing updates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCsvPanel(false)}
              className="text-xs text-[#6E5F4E] hover:text-[#211811] cursor-pointer"
            >
              Close
            </button>
          </div>
          <textarea
            rows={7}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full border border-[#C6B9A6] bg-[#FAF4EC] p-3 font-mono text-[11px] text-[#211811] focus:border-[#211811] focus:bg-white focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="secondary" size="sm" onClick={() => void handleRunCsvImport(true)}>
              Validate Dry-Run
            </Button>
            <Button variant="primary" size="sm" onClick={() => void handleRunCsvImport(false)}>
              <Upload className="h-3.5 w-3.5" />
              <span>Commit CSV Import</span>
            </Button>
          </div>
          {csvResult && (
            <div className="border border-[#E3D8C8] bg-[#FAF4EC] p-3.5 text-xs space-y-1.5">
              <p className="font-semibold text-[#211811]">
                {csvResult.dryRun ? 'Dry-Run Preview:' : 'Import Committed:'}{' '}
                {csvResult.validRowCount} valid row(s) &middot; {csvResult.createdCount} new &middot;{' '}
                {csvResult.updatedCount} updated &middot; {csvResult.errors.length} error(s)
              </p>
              {csvResult.errors.map((e, i) => (
                <p key={`${e.rowNumber}-${e.field}-${i}`} className="text-[#8F3426] font-mono">
                  Row {e.rowNumber} ({e.field}): {e.message}
                </p>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Categories & Draft Visibility Control */}
      {overview && (
        <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#EAE0D3] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#211811]">
              Categories ({overview.categories.length})
            </h2>
            <span className="text-xs text-[#6E5F4E]">
              Draft categories stay strictly hidden from public API &amp; search.
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                  <th className="py-2.5 px-5">Category</th>
                  <th className="py-2.5 px-4">Slug</th>
                  <th className="py-2.5 px-4">Visibility</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0D3] text-xs">
                {overview.categories.map((cat) => (
                  <tr key={cat.id} className="hover:bg-[#FAF4EC]">
                    <td className="py-3 px-5">
                      <p className="font-medium text-[#211811]">{cat.name}</p>
                      <p className="text-[#6E5F4E]">{cat.description}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-[#524334] whitespace-nowrap">{cat.slug}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusIndicator
                        tone={cat.status === 'active' ? 'nominal' : 'muted'}
                        label={cat.status === 'active' ? 'Active Public' : 'Hidden Draft'}
                      />
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleToggleCategory(cat.id, cat.status)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#211811] hover:underline cursor-pointer"
                      >
                        {cat.status === 'active' ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" />
                            <span>Move to Draft</span>
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            <span>Publish</span>
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Sellable Units & Variant Ledger Table */}
      {overview && (
        <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#EAE0D3] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#211811]">
              Canonical Sellable Units ({overview.sellableUnits.length})
            </h2>
            <Button variant="secondary" size="sm" onClick={() => onSelectModule('bundles')}>
              Manage Ritual Bundles
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                  <th className="py-2.5 px-5">Product &amp; Variant</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">SKU</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">MRP (INR)</th>
                  <th className="py-2.5 px-5 text-right whitespace-nowrap">Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0D3] text-xs">
                {overview.sellableUnits.map((unit) => (
                  <tr key={unit.id} className="hover:bg-[#FAF4EC]">
                    <td className="py-3 px-5">
                      <p className="font-medium text-[#211811]">{unit.productTitle}</p>
                      <p className="text-[#6E5F4E]">{unit.variantLabel}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-[#524334] whitespace-nowrap">
                      {unit.sku}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusIndicator
                        tone={
                          !unit.active
                            ? 'muted'
                            : unit.stockState === 'in_stock'
                              ? 'nominal'
                              : 'warning'
                        }
                        label={
                          !unit.active
                            ? 'Draft Hidden'
                            : unit.stockState === 'in_stock'
                              ? 'Active · In Stock'
                              : 'Active · Backorder'
                        }
                      />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#211811] whitespace-nowrap">
                      {formatInrMinor(unit.mrpMinor)}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-[#524334] whitespace-nowrap">
                      {unit.availableQty}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
