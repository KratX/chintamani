import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Percent, Plus, ShieldCheck, Tag } from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import { commerceApi } from '../../lib/commerce-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import type { AdminPromotionDto } from '../../services/commerce-store.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminPromotionsWorkspaceProps {
  authToken: string;
}

export function AdminPromotionsWorkspace({ authToken }: AdminPromotionsWorkspaceProps) {
  const [promotions, setPromotions] = useState<AdminPromotionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  // Create form state
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [kind, setKind] = useState<'percentage' | 'flat_minor'>('percentage');
  const [percentVal, setPercentVal] = useState('10');
  const [flatRupees, setFlatRupees] = useState('200');
  const [maxCapRupees, setMaxCapRupees] = useState('500');
  const [minSubtotalRupees, setMinSubtotalRupees] = useState('1000');
  const [perCustomerLimit, setPerCustomerLimit] = useState('1');
  const [durationDays, setDurationDays] = useState('60');

  const loadPromotions = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await commerceApi.listAdminPromotions(authToken);
      setPromotions(res.promotions);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to load promotions.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadPromotions();
  }, [loadPromotions]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const now = new Date();
      const days = Math.max(1, Number.parseInt(durationDays, 10) || 30);
      const ends = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
      const value =
        kind === 'percentage'
          ? Math.round(Number.parseFloat(percentVal) * 100)
          : Math.round(Number.parseFloat(flatRupees) * 100);
      const maxDiscountMinor =
        kind === 'percentage' && maxCapRupees.trim()
          ? Math.round(Number.parseFloat(maxCapRupees) * 100)
          : null;
      const minSubtotalMinor = Math.max(
        0,
        Math.round((Number.parseFloat(minSubtotalRupees) || 0) * 100),
      );
      const limit = perCustomerLimit.trim()
        ? Math.max(1, Number.parseInt(perCustomerLimit, 10))
        : null;

      await commerceApi.createPromotion(authToken, {
        name,
        code: code.trim() ? code.trim().toUpperCase() : null,
        kind,
        value,
        maxDiscountMinor,
        minSubtotalMinor,
        startsAtIso: now.toISOString(),
        endsAtIso: ends.toISOString(),
        active: true,
        priority: code.trim() ? 10 : 25,
        perCustomerLimit: limit,
      });

      setName('');
      setCode('');
      setShowCreate(false);
      setNoticeMsg('Promotion created and live in the One-Best-Offer checkout engine.');
      await loadPromotions();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Could not create promotion.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (promo: AdminPromotionDto) => {
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await commerceApi.togglePromotionActive(authToken, promo.id, !promo.active);
      setNoticeMsg(`Promotion "${promo.name}" is now ${!promo.active ? 'Active' : 'Paused'}.`);
      await loadPromotions();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Could not update promotion.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#E3D8C8] pb-5">
        <div>
          <p className="text-[12.5px] font-normal text-[#8B5E2A]">
            Commerce
          </p>
          <h1 className="mt-1.5 font-display text-[32px] font-normal leading-[1.1] tracking-[-0.02em] text-[#211811]">
            Promotions &amp; Coupons
          </h1>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={() => setShowCreate((prev) => !prev)}
        >
          <Plus className="h-3.5 w-3.5" />
          {showCreate ? 'Close Form' : 'New Promotion'}
        </Button>
      </div>

      {/* Policy Guard Banner */}
      <div className="flex items-start gap-3 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] px-5 py-4 text-xs text-[#524334]">
        <ShieldCheck className="h-4 w-4 text-[#2D523A] shrink-0 mt-0.5" />
        <p>
          <strong>Strict Zero-Stacking Policy:</strong> Customers always receive the single best eligible offer (automatic offer or entered coupon). Free pan-India shipping above ₹1,499 is evaluated on the <em>post-discount</em> subtotal.
        </p>
      </div>

      {errorMsg && (
        <div className="border border-[#B91C1C]/30 bg-[#FBF1EE] px-4 py-3 text-xs text-[#8F3426]">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="border border-[#2D5A3D]/30 bg-[#EEF4EF] px-4 py-3 text-xs text-[#2D523A]">
          {noticeMsg}
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="border border-[#9A6B2F] bg-white p-5 space-y-4"
        >
          <h2 className="font-sans text-sm font-semibold text-[#211811]">
            Create Promotion or Coupon Code
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <label className="block">
              <span className="font-medium text-[#524334]">Promotion Name</span>
              <input
                type="text"
                required
                minLength={3}
                placeholder="e.g., Mahashivratri Puja Offer"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-[10px] border border-[#E3D8C8] px-3 py-2 text-[#211811]"
              />
            </label>
            <label className="block">
              <span className="font-medium text-[#524334]">Coupon Code (leave blank for Automatic)</span>
              <input
                type="text"
                placeholder="e.g., SHIV15"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                className="mt-1 w-full rounded-[10px] border border-[#E3D8C8] px-3 py-2 font-mono uppercase text-[#211811]"
              />
            </label>
            <label className="block">
              <span className="font-medium text-[#524334]">Discount Type</span>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as 'percentage' | 'flat_minor')}
                className="mt-1 w-full rounded-[10px] border border-[#E3D8C8] bg-[#FAF4EC] px-3 py-2 text-[#211811]"
              >
                <option value="percentage">Percentage (%)</option>
                <option value="flat_minor">Flat INR Off (₹)</option>
              </select>
            </label>

            {kind === 'percentage' ? (
              <>
                <label className="block">
                  <span className="font-medium text-[#524334]">Percentage Off (%)</span>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    required
                    value={percentVal}
                    onChange={(e) => setPercentVal(e.target.value)}
                    className="mt-1 w-full rounded-[10px] border border-[#E3D8C8] px-3 py-2 font-mono text-[#211811]"
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-[#524334]">Max Discount Cap (₹)</span>
                  <input
                    type="number"
                    min={1}
                    value={maxCapRupees}
                    onChange={(e) => setMaxCapRupees(e.target.value)}
                    className="mt-1 w-full rounded-[10px] border border-[#E3D8C8] px-3 py-2 font-mono text-[#211811]"
                  />
                </label>
              </>
            ) : (
              <label className="block">
                <span className="font-medium text-[#524334]">Flat Discount (₹)</span>
                <input
                  type="number"
                  min={1}
                  required
                  value={flatRupees}
                  onChange={(e) => setFlatRupees(e.target.value)}
                  className="mt-1 w-full rounded-[10px] border border-[#E3D8C8] px-3 py-2 font-mono text-[#211811]"
                />
              </label>
            )}

            <label className="block">
              <span className="font-medium text-[#524334]">Minimum Subtotal (₹)</span>
              <input
                type="number"
                min={0}
                required
                value={minSubtotalRupees}
                onChange={(e) => setMinSubtotalRupees(e.target.value)}
                className="mt-1 w-full rounded-[10px] border border-[#E3D8C8] px-3 py-2 font-mono text-[#211811]"
              />
            </label>
            <label className="block">
              <span className="font-medium text-[#524334]">Per-Customer Limit (optional)</span>
              <input
                type="number"
                min={1}
                placeholder="Unlimited"
                value={perCustomerLimit}
                onChange={(e) => setPerCustomerLimit(e.target.value)}
                className="mt-1 w-full rounded-[10px] border border-[#E3D8C8] px-3 py-2 font-mono text-[#211811]"
              />
            </label>
            <label className="block">
              <span className="font-medium text-[#524334]">Validity (Days from today)</span>
              <input
                type="number"
                min={1}
                max={365}
                required
                value={durationDays}
                onChange={(e) => setDurationDays(e.target.value)}
                className="mt-1 w-full rounded-[10px] border border-[#E3D8C8] px-3 py-2 font-mono text-[#211811]"
              />
            </label>
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="sm" disabled={busy}>
              Save Promotion
            </Button>
          </div>
        </form>
      )}

      {/* Promotions Table */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                <th className="py-2.5 px-5">Promotion</th>
                <th className="py-2.5 px-4">Trigger</th>
                <th className="py-2.5 px-4">Discount Rule</th>
                <th className="py-2.5 px-4 text-right">Min Order</th>
                <th className="py-2.5 px-4 text-right">Redemptions</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-5 text-right">Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE0D3]">
              {promotions.map((promo) => (
                <tr key={promo.id} className="hover:bg-[#FAF4EC]">
                  <td className="py-3.5 px-5">
                    <p className="font-medium text-[#211811]">{promo.name}</p>
                    <p className="text-[11px] text-[#6E5F4E]">
                      Ends {promo.endsAtIso.slice(0, 10)}
                      {promo.perCustomerLimit ? ` · Max ${promo.perCustomerLimit}/customer` : ''}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    {promo.code ? (
                      <span className="inline-flex items-center gap-1 border border-[#E3D8C8] bg-[#FAF4EC] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#211811]">
                        <Tag className="h-3 w-3" />
                        {promo.code}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#2D523A] font-medium">
                        <Percent className="h-3 w-3" />
                        Automatic
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 font-mono tabular-nums text-[#211811] whitespace-nowrap">
                    {promo.kind === 'percentage'
                      ? `${(promo.value / 100).toFixed(promo.value % 100 === 0 ? 0 : 1)}%${
                          promo.maxDiscountMinor
                            ? ` (cap ${formatInrMinor(promo.maxDiscountMinor)})`
                            : ''
                        }`
                      : `${formatInrMinor(promo.value)} flat`}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatInrMinor(promo.minSubtotalMinor)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    {promo.redemptionCount}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <StatusIndicator
                      tone={promo.active ? 'nominal' : 'muted'}
                      label={promo.active ? 'Active' : 'Paused'}
                    />
                  </td>
                  <td className="py-3.5 px-5 text-right whitespace-nowrap">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleToggle(promo)}
                    >
                      {promo.active ? 'Pause' : 'Activate'}
                    </Button>
                  </td>
                </tr>
              ))}
              {!loading && promotions.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#6E5F4E]">
                    No promotions configured yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
