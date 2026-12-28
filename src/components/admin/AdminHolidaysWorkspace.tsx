import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Calendar, Clock, Plus, Trash2 } from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import { formatIstShortDate, shippingApi } from '../../lib/shipping-client.ts';
import type {
  DispatchConfigDto,
  DispatchHolidayDto,
  HolidayScope,
  ServiceabilityResultDto,
} from '../../services/shipping-store.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminHolidaysWorkspaceProps {
  authToken: string;
  onSelectModule?: (slug: string) => void;
}

export function AdminHolidaysWorkspace({ authToken, onSelectModule }: AdminHolidaysWorkspaceProps) {
  const [config, setConfig] = useState<DispatchConfigDto | null>(null);
  const [holidays, setHolidays] = useState<DispatchHolidayDto[]>([]);
  const [nextPreview, setNextPreview] = useState<ServiceabilityResultDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Dispatch config form state
  const [cutoffHourIst, setCutoffHourIst] = useState('14');
  const [processingWorkingDays, setProcessingWorkingDays] = useState('2');
  const [originPinCode, setOriginPinCode] = useState('400001');
  const [originCity, setOriginCity] = useState('Mumbai');
  const [originStateCode, setOriginStateCode] = useState('MH');

  // New holiday form state
  const [newDateIst, setNewDateIst] = useState('');
  const [newHolidayName, setNewHolidayName] = useState('');
  const [newScope, setNewScope] = useState<HolidayScope>('national');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [overview, preview] = await Promise.all([
        shippingApi.getAdminOverview(authToken),
        shippingApi.checkServiceability({
          pinCode: '400001',
          postDiscountSubtotalMinor: 149900,
        }),
      ]);
      setConfig(overview.dispatchConfig);
      setHolidays(overview.holidays);
      setNextPreview(preview);
      setCutoffHourIst(String(overview.dispatchConfig.cutoffHourIst));
      setProcessingWorkingDays(String(overview.dispatchConfig.processingWorkingDays));
      setOriginPinCode(overview.dispatchConfig.originPinCode);
      setOriginCity(overview.dispatchConfig.originCity);
      setOriginStateCode(overview.dispatchConfig.originStateCode);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to load holiday calendar.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await shippingApi.updateDispatchConfig(authToken, {
        cutoffHourIst: Number(cutoffHourIst),
        processingWorkingDays: Number(processingWorkingDays),
        originPinCode,
        originCity,
        originStateCode: originStateCode.toUpperCase(),
      });
      setNoticeMsg('Mon–Sat IST dispatch cutoff and processing schedule updated.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to update dispatch schedule.');
    }
  };

  const handleAddHoliday = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await shippingApi.addHoliday(authToken, {
        dateIst: newDateIst,
        name: newHolidayName,
        scope: newScope,
      });
      setNoticeMsg(`Added holiday ${newDateIst} (${newHolidayName}) to Mon–Sat dispatch calendar.`);
      setNewDateIst('');
      setNewHolidayName('');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to add holiday.');
    }
  };

  const handleToggleHoliday = async (holiday: DispatchHolidayDto) => {
    setErrorMsg(null);
    try {
      await shippingApi.toggleHoliday(authToken, holiday.id, !holiday.active);
      setNoticeMsg(
        `${holiday.name} (${holiday.dateIst}) ${holiday.active ? 'paused' : 'activated'}.`,
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to update holiday.');
    }
  };

  const handleDeleteHoliday = async (holiday: DispatchHolidayDto) => {
    setErrorMsg(null);
    try {
      await shippingApi.deleteHoliday(authToken, holiday.id);
      setNoticeMsg(`Removed holiday ${holiday.dateIst} (${holiday.name}).`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to remove holiday.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#E3D8C8] pb-5">
        <div>
          <p className="text-[12.5px] font-normal text-[#8B5E2A]">
            Operations
          </p>
          <h1 className="mt-1.5 font-display text-[32px] font-normal leading-[1.1] tracking-[-0.02em] text-[#211811]">
            Dispatch calendar
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          {onSelectModule && (
            <Button variant="secondary" size="sm" onClick={() => onSelectModule('pin-shipping')}>
              PIN &amp; Shipping Zones
            </Button>
          )}
          <StatusIndicator tone="nominal" label="Asia/Kolkata (IST) · Sundays Closed" />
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

      {/* Dispatch Schedule Configuration + Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleSaveConfig}
          className="lg:col-span-2 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-5 space-y-4"
        >
          <div className="flex items-center gap-2 border-b border-[#EAE0D3] pb-3">
            <Clock className="h-4 w-4 text-[#211811]" />
            <h2 className="text-sm font-semibold text-[#211811]">
              Working Cutoff &amp; Origin Warehouse Settings
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                Daily Cutoff (IST Hour)
              </label>
              <input
                type="number"
                min={0}
                max={23}
                required
                value={cutoffHourIst}
                onChange={(e) => setCutoffHourIst(e.target.value)}
                className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm font-mono"
              />
              <p className="mt-1 text-[11px] text-[#6E5F4E]">Default 14 (2:00 PM IST)</p>
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                Processing Working Days
              </label>
              <input
                type="number"
                min={0}
                max={10}
                required
                value={processingWorkingDays}
                onChange={(e) => setProcessingWorkingDays(e.target.value)}
                className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm font-mono"
              />
              <p className="mt-1 text-[11px] text-[#6E5F4E]">Mon–Sat excluding holidays</p>
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                Origin PIN Code
              </label>
              <input
                type="text"
                required
                maxLength={6}
                value={originPinCode}
                onChange={(e) => setOriginPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                Origin City
              </label>
              <input
                type="text"
                required
                value={originCity}
                onChange={(e) => setOriginCity(e.target.value)}
                className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                Origin State Code
              </label>
              <input
                type="text"
                required
                maxLength={2}
                value={originStateCode}
                onChange={(e) => setOriginStateCode(e.target.value.toUpperCase().slice(0, 2))}
                className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm font-mono uppercase"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="sm">
              Save Dispatch Schedule
            </Button>
          </div>
        </form>

        <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-5 space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8B5E2A]">
            Live PDP Promise Preview
          </p>
          <p className="font-display text-2xl font-semibold text-[#211811]">
            {nextPreview
              ? formatIstShortDate(nextPreview.dispatch.estimatedDispatchDateIst)
              : '—'}
          </p>
          <p className="text-xs text-[#6E5F4E] leading-relaxed">
            An in-stock order placed right now rolls through{' '}
            <strong className="text-[#211811]">
              {config?.processingWorkingDays ?? 2} Mon–Sat working day(s)
            </strong>{' '}
            (skipping Sundays &amp; active holidays) with a{' '}
            <strong className="font-mono text-[#211811]">
              {String(config?.cutoffHourIst ?? 14).padStart(2, '0')}:00 IST
            </strong>{' '}
            cutoff.
          </p>
          {nextPreview && (
            <div className="border-t border-[#EAE0D3] pt-3 text-xs space-y-1 text-[#524334]">
              <p>
                Placed Date (IST):{' '}
                <span className="font-mono">{nextPreview.dispatch.placedDateIst}</span>
              </p>
              <p>
                After Cutoff / Closed Day:{' '}
                <span className="font-mono">
                  {nextPreview.dispatch.afterCutoff ? 'Yes (next working day)' : 'No (same day)'}
                </span>
              </p>
              <p>
                Active Holidays Loaded:{' '}
                <span className="font-mono">{holidays.filter((h) => h.active).length}</span>
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Add Holiday Form */}
      <form
        onSubmit={handleAddHoliday}
        className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
      >
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
            Holiday Date (IST)
          </label>
          <input
            type="date"
            required
            value={newDateIst}
            onChange={(e) => setNewDateIst(e.target.value)}
            className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm font-mono"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
            Festival / Closure Name
          </label>
          <input
            type="text"
            required
            value={newHolidayName}
            onChange={(e) => setNewHolidayName(e.target.value)}
            placeholder="e.g. Maha Shivaratri"
            className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
            Scope
          </label>
          <select
            value={newScope}
            onChange={(e) => setNewScope(e.target.value as HolidayScope)}
            className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm"
          >
            <option value="national">National Holiday</option>
            <option value="regional">Regional / State Holiday</option>
            <option value="store_closure">Sanctuary Store Closure</option>
          </select>
        </div>
        <Button type="submit" variant="primary" size="md">
          <Plus className="h-3.5 w-3.5" />
          <span>Add Holiday</span>
        </Button>
      </form>

      {/* Configured Holidays Table */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
        <div className="flex items-center gap-2 border-b border-[#EAE0D3] px-5 py-4">
          <Calendar className="h-4 w-4 text-[#8B5E2A]" />
          <h2 className="text-sm font-semibold text-[#211811]">
            Configured Dispatch Holidays ({holidays.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                <th className="py-2.5 px-5">Date (IST)</th>
                <th className="py-2.5 px-3">Holiday Name</th>
                <th className="py-2.5 px-3">Scope</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE0D3] text-sm">
              {loading && holidays.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[#6E5F4E]">
                    Loading holiday calendar...
                  </td>
                </tr>
              ) : (
                holidays.map((h) => (
                  <tr key={h.id} className="hover:bg-[#FAF4EC]">
                    <td className="py-3 px-5 font-mono text-xs font-medium text-[#211811]">
                      {h.dateIst}{' '}
                      <span className="text-[#6E5F4E]">({formatIstShortDate(h.dateIst)})</span>
                    </td>
                    <td className="py-3 px-3 font-medium text-[#211811]">{h.name}</td>
                    <td className="py-3 px-3 text-xs uppercase tracking-wider text-[#6E5F4E]">
                      {h.scope.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-3">
                      <StatusIndicator
                        tone={h.active ? 'nominal' : 'muted'}
                        label={h.active ? 'Active' : 'Paused'}
                      />
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap space-x-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleToggleHoliday(h)}
                      >
                        {h.active ? 'Pause' : 'Activate'}
                      </Button>
                      <button
                        type="button"
                        aria-label={`Delete ${h.name}`}
                        onClick={() => void handleDeleteHoliday(h)}
                        className="inline-flex p-1.5 text-[#786B60] hover:text-[#8F3426] cursor-pointer align-middle"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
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
