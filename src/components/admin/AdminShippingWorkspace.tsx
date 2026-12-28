import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, MapPin, Plus, Search, Truck } from 'lucide-react';
import type { ShippingZoneCode } from '../../data/india-pin-directory.ts';
import { ApiClientError } from '../../lib/auth-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { formatIstShortDate, shippingApi } from '../../lib/shipping-client.ts';
import type {
  AdminShippingOverviewDto,
  PinDirectoryRecord,
  ServiceabilityResultDto,
  ShippingZoneRuleDto,
} from '../../services/shipping-store.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminShippingWorkspaceProps {
  authToken: string;
  onSelectModule?: (slug: string) => void;
}

export function AdminShippingWorkspace({ authToken, onSelectModule }: AdminShippingWorkspaceProps) {
  const [overview, setOverview] = useState<AdminShippingOverviewDto | null>(null);
  const [pinSearch, setPinSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Inline zone editing state
  const [editingZone, setEditingZone] = useState<ShippingZoneCode | null>(null);
  const [zoneFlatRupees, setZoneFlatRupees] = useState('');
  const [zoneFreeRupees, setZoneFreeRupees] = useState('');
  const [zoneCodRupees, setZoneCodRupees] = useState('');
  const [zoneCodMaxRupees, setZoneCodMaxRupees] = useState('');

  // PIN override upsert form
  const [showPinForm, setShowPinForm] = useState(false);
  const [pinCode, setPinCode] = useState('');
  const [pinCity, setPinCity] = useState('');
  const [pinStateName, setPinStateName] = useState('');
  const [pinStateCode, setPinStateCode] = useState('');
  const [pinZone, setPinZone] = useState<ShippingZoneCode>('national');
  const [pinServiceable, setPinServiceable] = useState(true);
  const [pinCodAvailable, setPinCodAvailable] = useState(true);
  const [pinMinDays, setPinMinDays] = useState('3');
  const [pinMaxDays, setPinMaxDays] = useState('5');

  // Live serviceability simulator
  const [simPin, setSimPin] = useState('400001');
  const [simSubtotalRupees, setSimSubtotalRupees] = useState('1499');
  const [simGift, setSimGift] = useState(false);
  const [simBackorder, setSimBackorder] = useState(false);
  const [simResult, setSimResult] = useState<ServiceabilityResultDto | null>(null);
  const [simBusy, setSimBusy] = useState(false);

  const loadOverview = useCallback(
    async (query = '') => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const data = await shippingApi.getAdminOverview(authToken, query);
        setOverview(data);
      } catch (err) {
        setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to load shipping configuration.');
      } finally {
        setLoading(false);
      }
    },
    [authToken],
  );

  useEffect(() => {
    void loadOverview(pinSearch);
  }, [loadOverview, pinSearch]);

  const startEditZone = (zone: ShippingZoneRuleDto) => {
    setEditingZone(zone.zoneCode);
    setZoneFlatRupees(String(Math.round(zone.flatFeeMinor / 100)));
    setZoneFreeRupees(String(Math.round(zone.freeShippingThresholdMinor / 100)));
    setZoneCodRupees(String(Math.round(zone.codFeeMinor / 100)));
    setZoneCodMaxRupees(String(Math.round(zone.codMaxOrderMinor / 100)));
  };

  const handleSaveZone = async (zoneCode: ShippingZoneCode) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await shippingApi.updateZone(authToken, zoneCode, {
        flatFeeMinor: Math.max(0, Math.round(Number(zoneFlatRupees) * 100)),
        freeShippingThresholdMinor: Math.max(0, Math.round(Number(zoneFreeRupees) * 100)),
        codFeeMinor: Math.max(0, Math.round(Number(zoneCodRupees) * 100)),
        codMaxOrderMinor: Math.max(0, Math.round(Number(zoneCodMaxRupees) * 100)),
      });
      setEditingZone(null);
      setNoticeMsg(`Updated ${zoneCode.toUpperCase()} shipping zone thresholds.`);
      await loadOverview(pinSearch);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to update shipping zone.');
    }
  };

  const handleQuickTogglePin = async (
    pin: PinDirectoryRecord,
    patch: Partial<{ serviceable: boolean; codAvailable: boolean }>,
  ) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await shippingApi.upsertPinOverride(authToken, pin.pinCode, {
        officeName: pin.officeName,
        city: pin.city,
        district: pin.district,
        stateName: pin.stateName,
        stateCode: pin.stateCode,
        regionZone: pin.regionZone,
        serviceable: patch.serviceable ?? pin.serviceable,
        codAvailable: patch.codAvailable ?? pin.codAvailable,
        transitDaysMin: pin.transitDaysMin,
        transitDaysMax: pin.transitDaysMax,
      });
      setNoticeMsg(`Saved PIN override for ${pin.pinCode} (${pin.city}).`);
      await loadOverview(pinSearch);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to save PIN override.');
    }
  };

  const handleCreatePinOverride = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await shippingApi.upsertPinOverride(authToken, pinCode, {
        city: pinCity,
        stateName: pinStateName,
        stateCode: pinStateCode.toUpperCase(),
        regionZone: pinZone,
        serviceable: pinServiceable,
        codAvailable: pinCodAvailable,
        transitDaysMin: Math.max(1, Number(pinMinDays) || 3),
        transitDaysMax: Math.max(1, Number(pinMaxDays) || 5),
      });
      setNoticeMsg(`PIN override ${pinCode} saved to India Post directory.`);
      setShowPinForm(false);
      setPinCode('');
      setPinCity('');
      setPinStateName('');
      setPinStateCode('');
      await loadOverview(pinSearch);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to save PIN override.');
    }
  };

  const handleSimulate = async (e: FormEvent) => {
    e.preventDefault();
    setSimBusy(true);
    setErrorMsg(null);
    try {
      const result = await shippingApi.checkServiceability({
        pinCode: simPin,
        postDiscountSubtotalMinor: Math.max(0, Math.round(Number(simSubtotalRupees || 0) * 100)),
        isGiftOrder: simGift,
        hasBackorderItem: simBackorder,
      });
      setSimResult(result);
    } catch (err) {
      setSimResult(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'PIN simulation failed.');
    } finally {
      setSimBusy(false);
    }
  };

  const metroZone = overview?.zones.find((z) => z.zoneCode === 'metro');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#E3D8C8] pb-5">
        <div>
          <p className="text-[12.5px] font-normal text-[#8B5E2A]">
            Operations
          </p>
          <h1 className="mt-1.5 font-display text-[32px] font-normal leading-[1.1] tracking-[-0.02em] text-[#211811]">
            Shipping &amp; PINs
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          {onSelectModule && (
            <Button variant="secondary" size="sm" onClick={() => onSelectModule('holidays')}>
              Holiday Calendar
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={() => setShowPinForm((prev) => !prev)}>
            <Plus className="h-3.5 w-3.5" />
            <span>{showPinForm ? 'Close Override' : 'Add PIN Override'}</span>
          </Button>
        </div>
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

      {/* 4-Column KPI Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] divide-y sm:divide-y-0 sm:divide-x divide-[#DFD6C7]">
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Directory PIN Records
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#211811]">
            {overview
              ? overview.directoryStats.seededCount + overview.directoryStats.overrideCount
              : '—'}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">
            + all 6-digit India Post 2-digit circles
          </p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Admin Overrides
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#211811]">
            {overview?.directoryStats.overrideCount ?? 0}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">
            {overview?.directoryStats.codBlockedCount ?? 0} prepaid-only &middot;{' '}
            {overview?.directoryStats.unserviceableCount ?? 0} blocked
          </p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Free Shipping (Metro)
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#2D523A]">
            {metroZone ? formatInrMinor(metroZone.freeShippingThresholdMinor) : '—'}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">Evaluated strictly post-discount</p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Dispatch Origin &amp; Cutoff
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#211811]">
            {overview ? `${String(overview.dispatchConfig.cutoffHourIst).padStart(2, '0')}:00 IST` : '—'}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">
            {overview
              ? `${overview.dispatchConfig.originCity} (${overview.dispatchConfig.originPinCode}) · Mon–Sat`
              : 'Mon–Sat IST'}
          </p>
        </div>
      </section>

      {/* PIN Override Create Form */}
      {showPinForm && (
        <form
          onSubmit={handleCreatePinOverride}
          className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-5 space-y-4"
        >
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#211811]">
            Add or Override India Post PIN Entry
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              required
              maxLength={6}
              value={pinCode}
              onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="6-digit PIN (e.g. 411004)"
              className="border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm font-mono"
            />
            <input
              type="text"
              required
              value={pinCity}
              onChange={(e) => setPinCity(e.target.value)}
              placeholder="City (e.g. Pune)"
              className="border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={pinStateName}
              onChange={(e) => setPinStateName(e.target.value)}
              placeholder="State (e.g. Maharashtra)"
              className="border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              maxLength={2}
              value={pinStateCode}
              onChange={(e) => setPinStateCode(e.target.value.toUpperCase().slice(0, 2))}
              placeholder="State Code (MH)"
              className="border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm font-mono uppercase"
            />
            <select
              value={pinZone}
              onChange={(e) => setPinZone(e.target.value as ShippingZoneCode)}
              className="border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm"
            >
              <option value="metro">Metro Zone</option>
              <option value="regional">Regional Zone</option>
              <option value="national">National Zone</option>
              <option value="remote">Remote Zone</option>
            </select>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={20}
                value={pinMinDays}
                onChange={(e) => setPinMinDays(e.target.value)}
                aria-label="Minimum transit days"
                className="w-1/2 border border-[#C6B9A6] bg-[#FAF4EC] px-2.5 py-2 text-sm font-mono"
                placeholder="Min d"
              />
              <input
                type="number"
                min={1}
                max={30}
                value={pinMaxDays}
                onChange={(e) => setPinMaxDays(e.target.value)}
                aria-label="Maximum transit days"
                className="w-1/2 border border-[#C6B9A6] bg-[#FAF4EC] px-2.5 py-2 text-sm font-mono"
                placeholder="Max d"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#524334] px-2">
              <input
                type="checkbox"
                checked={pinServiceable}
                onChange={(e) => setPinServiceable(e.target.checked)}
              />
              Serviceable (Prepaid)
            </label>
            <label className="flex items-center gap-2 text-xs text-[#524334] px-2">
              <input
                type="checkbox"
                checked={pinCodAvailable}
                disabled={!pinServiceable}
                onChange={(e) => setPinCodAvailable(e.target.checked)}
              />
              Allow COD
            </label>
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="sm">
              Save Audited PIN Override
            </Button>
          </div>
        </form>
      )}

      {/* Shipping Zone Rules Table */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EAE0D3] px-5 py-4">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-[#211811]" />
            <div>
              <h2 className="text-sm font-semibold text-[#211811]">
                Pan-India Shipping Zones &amp; Post-Discount Thresholds
              </h2>
              <p className="text-xs text-[#6E5F4E]">
                All fees stored in integer paise; free-shipping thresholds apply strictly after One-Best-Offer discounts.
              </p>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                <th className="py-2.5 px-5">Zone</th>
                <th className="py-2.5 px-3 text-right">Flat Fee</th>
                <th className="py-2.5 px-3 text-right">Free Above</th>
                <th className="py-2.5 px-3 text-right">COD Fee</th>
                <th className="py-2.5 px-3 text-right">COD Cap</th>
                <th className="py-2.5 px-3 text-right">Transit</th>
                <th className="py-2.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE0D3] text-sm">
              {(overview?.zones ?? []).map((zone) => {
                const isEditing = editingZone === zone.zoneCode;
                return (
                  <tr key={zone.zoneCode} className="hover:bg-[#FAF4EC]">
                    <td className="py-3 px-5">
                      <p className="font-mono text-xs font-semibold uppercase text-[#211811]">
                        {zone.zoneCode}
                      </p>
                      <p className="text-xs text-[#6E5F4E]">{zone.label}</p>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          value={zoneFlatRupees}
                          onChange={(e) => setZoneFlatRupees(e.target.value)}
                          className="w-20 border border-[#211811] bg-white px-2 py-1 text-right text-xs"
                        />
                      ) : (
                        formatInrMinor(zone.flatFeeMinor)
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#2D523A]">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          value={zoneFreeRupees}
                          onChange={(e) => setZoneFreeRupees(e.target.value)}
                          className="w-24 border border-[#211811] bg-white px-2 py-1 text-right text-xs"
                        />
                      ) : (
                        formatInrMinor(zone.freeShippingThresholdMinor)
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          value={zoneCodRupees}
                          onChange={(e) => setZoneCodRupees(e.target.value)}
                          className="w-20 border border-[#211811] bg-white px-2 py-1 text-right text-xs"
                        />
                      ) : (
                        formatInrMinor(zone.codFeeMinor)
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          value={zoneCodMaxRupees}
                          onChange={(e) => setZoneCodMaxRupees(e.target.value)}
                          className="w-24 border border-[#211811] bg-white px-2 py-1 text-right text-xs"
                        />
                      ) : (
                        formatInrMinor(zone.codMaxOrderMinor)
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-[#524334] whitespace-nowrap">
                      {zone.transitDaysMin}–{zone.transitDaysMax}d
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex gap-1.5">
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => void handleSaveZone(zone.zoneCode)}
                          >
                            Save
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setEditingZone(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => startEditZone(zone)}
                        >
                          Edit ₹
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live Serviceability & Dispatch ETA Simulator */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-[#8B5E2A]" />
          <h2 className="text-sm font-semibold text-[#211811]">
            Live PIN Serviceability &amp; Mon–Sat Dispatch Simulator
          </h2>
        </div>

        <form onSubmit={handleSimulate} className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
              6-Digit PIN
            </label>
            <input
              type="text"
              required
              maxLength={6}
              value={simPin}
              onChange={(e) => setSimPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
              Post-Discount ₹
            </label>
            <input
              type="number"
              min={0}
              value={simSubtotalRupees}
              onChange={(e) => setSimSubtotalRupees(e.target.value)}
              className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm font-mono"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[#524334] pb-2.5">
            <input
              type="checkbox"
              checked={simGift}
              onChange={(e) => setSimGift(e.target.checked)}
            />
            Gift Order (Prepaid)
          </label>
          <label className="flex items-center gap-2 text-xs text-[#524334] pb-2.5">
            <input
              type="checkbox"
              checked={simBackorder}
              onChange={(e) => setSimBackorder(e.target.checked)}
            />
            Includes Backorder
          </label>
          <Button type="submit" variant="primary" size="md" disabled={simBusy}>
            Simulate ETA
          </Button>
        </form>

        {simResult && (
          <div className="border border-[#EAE0D3] bg-[#FAF4EC] p-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <p className="font-semibold text-[#211811]">
                {simResult.pin.city}, {simResult.pin.stateName} ({simResult.pin.stateCode})
              </p>
              <p className="text-[#6E5F4E] mt-0.5">
                {simResult.pin.officeName} &middot; Zone:{' '}
                <span className="font-mono uppercase">{simResult.zone.zoneCode}</span>
              </p>
              <div className="mt-2">
                <StatusIndicator
                  tone={simResult.serviceable ? 'nominal' : 'alert'}
                  label={simResult.serviceable ? 'Serviceable' : 'Unserviceable'}
                />
              </div>
            </div>
            <div className="space-y-1">
              <p className="text-[#6E5F4E]">
                Shipping Fee:{' '}
                <strong className="font-mono text-[#211811]">
                  {simResult.shippingFeeMinor === 0
                    ? 'Complimentary'
                    : formatInrMinor(simResult.shippingFeeMinor)}
                </strong>
              </p>
              <p className="text-[#6E5F4E]">
                COD Status:{' '}
                <strong className={simResult.codAvailable ? 'text-[#2D523A]' : 'text-[#B45309]'}>
                  {simResult.codAvailable
                    ? `Eligible (+${formatInrMinor(simResult.codFeeMinor)})`
                    : 'Prepaid Only'}
                </strong>
              </p>
              {simResult.codBlockedMessage && (
                <p className="text-[11px] text-[#B45309]">{simResult.codBlockedMessage}</p>
              )}
            </div>
            <div className="space-y-1">
              <p className="text-[#6E5F4E]">
                Est. Dispatch (IST):{' '}
                <strong className="font-mono text-[#211811]">
                  {formatIstShortDate(simResult.dispatch.estimatedDispatchDateIst)}
                </strong>
              </p>
              <p className="text-[#6E5F4E]">
                Est. Delivery Window:{' '}
                <strong className="font-mono text-[#211811]">
                  {simResult.serviceable
                    ? `${formatIstShortDate(simResult.estimatedDeliveryStartIst)} – ${formatIstShortDate(simResult.estimatedDeliveryEndIst)}`
                    : 'N/A'}
                </strong>
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Searchable India Post PIN Directory Table */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#EAE0D3] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[#211811]">
              Seeded India Post Directory &amp; Owner Overrides
            </h2>
            <p className="text-xs text-[#6E5F4E]">
              Toggle delivery serviceability or COD eligibility per PIN with full audit logging.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#786B60]" />
            <input
              type="search"
              value={pinSearch}
              onChange={(e) => setPinSearch(e.target.value)}
              placeholder="Search PIN, city, or state..."
              aria-label="Search PIN directory"
              className="w-full border border-[#E3D8C8] bg-[#FAF4EC] py-1.5 pl-8 pr-3 text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                <th className="py-2.5 px-5">PIN</th>
                <th className="py-2.5 px-3">City / Post Office</th>
                <th className="py-2.5 px-3">State</th>
                <th className="py-2.5 px-3">Zone</th>
                <th className="py-2.5 px-3">Serviceable</th>
                <th className="py-2.5 px-3">COD</th>
                <th className="py-2.5 px-5 text-right">Quick Override</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE0D3] text-xs">
              {loading && !overview ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#6E5F4E]">
                    Loading India Post directory...
                  </td>
                </tr>
              ) : (
                (overview?.pins ?? []).map((pin) => (
                  <tr key={pin.pinCode} className="hover:bg-[#FAF4EC]">
                    <td className="py-2.5 px-5 font-mono font-semibold text-[#211811]">
                      {pin.pinCode}
                      {pin.source === 'admin_override' && (
                        <span className="ml-1.5 text-[10px] font-normal text-[#8B5E2A]">
                          [override]
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-medium text-[#211811]">{pin.city}</p>
                      <p className="text-[11px] text-[#6E5F4E]">{pin.officeName}</p>
                    </td>
                    <td className="py-2.5 px-3 text-[#524334]">
                      {pin.stateName} ({pin.stateCode})
                    </td>
                    <td className="py-2.5 px-3 font-mono uppercase text-[#6E5F4E]">
                      {pin.regionZone}
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusIndicator
                        tone={pin.serviceable ? 'nominal' : 'alert'}
                        label={pin.serviceable ? 'Active' : 'Blocked'}
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      {pin.codAvailable ? (
                        <span className="inline-flex items-center gap-1 text-[#2D523A] font-medium">
                          <Check className="h-3 w-3" /> COD
                        </span>
                      ) : (
                        <span className="text-[#B45309]">Prepaid Only</span>
                      )}
                    </td>
                    <td className="py-2.5 px-5 text-right whitespace-nowrap space-x-1.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          void handleQuickTogglePin(pin, { codAvailable: !pin.codAvailable })
                        }
                        disabled={!pin.serviceable}
                      >
                        {pin.codAvailable ? 'Block COD' : 'Allow COD'}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          void handleQuickTogglePin(pin, { serviceable: !pin.serviceable })
                        }
                      >
                        {pin.serviceable ? 'Pause PIN' : 'Enable PIN'}
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
