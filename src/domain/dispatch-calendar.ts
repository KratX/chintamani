/**
 * Pure Mon–Sat India Standard Time (Asia/Kolkata, UTC+05:30) Dispatch Estimator
 * & Holiday Calendar Engine (Master Blueprint v3.3 Stage 6).
 *
 * Invariants:
 * 1. Always converts timestamps into IST (+05:30) regardless of server host timezone.
 * 2. Sundays and configured YYYY-MM-DD India holidays never count as dispatch days.
 * 3. Orders placed at or after cutoffHourIst (default 14:00 IST) roll to the next working day.
 * 4. Whole-order single-parcel shipments wait for the latest item readiness date
 *    (e.g., when mixing in-stock items with a prepaid backorder).
 */

const IST_OFFSET_MINUTES = 330; // UTC+05:30 (India has no DST)
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export interface IstDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  dayOfWeek: number; // 0 = Sun, 1 = Mon, ..., 6 = Sat
  dateIso: string; // YYYY-MM-DD
}

export function toIstParts(timestampIso: string): IstDateParts {
  const ms = Date.parse(timestampIso);
  if (Number.isNaN(ms)) {
    throw new RangeError(`Invalid ISO timestamp: ${timestampIso}`);
  }

  // Shift UTC ms by +5h30m and read UTC getters so calculations never depend on host TZ
  const shifted = new Date(ms + IST_OFFSET_MINUTES * 60_000);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const dayOfWeek = shifted.getUTCDay();

  const dateIso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, hour, minute, dayOfWeek, dateIso };
}

export function parseIstDateIso(dateIso: string): { year: number; month: number; day: number; dayOfWeek: number } {
  if (!ISO_DATE_REGEX.test(dateIso)) {
    throw new RangeError(`Expected YYYY-MM-DD date string (received ${dateIso})`);
  }
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    throw new RangeError(`Calendar date does not exist: ${dateIso}`);
  }
  return { year: y, month: m, day: d, dayOfWeek: dt.getUTCDay() };
}

export function addCalendarDaysIso(dateIso: string, days: number): string {
  const { year, month, day } = parseIstDateIso(dateIso);
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function isWorkingDispatchDay(dateIso: string, holidayDatesIst: ReadonlySet<string>): boolean {
  const { dayOfWeek } = parseIstDateIso(dateIso);
  // Sunday (0) is closed; Monday (1) through Saturday (6) are working days unless a holiday
  if (dayOfWeek === 0) return false;
  if (holidayDatesIst.has(dateIso)) return false;
  return true;
}

export function nextWorkingDispatchDay(
  startDateIso: string,
  holidayDatesIst: ReadonlySet<string>,
  inclusive = true,
): string {
  let cursor = inclusive ? startDateIso : addCalendarDaysIso(startDateIso, 1);
  for (let guard = 0; guard < 366; guard++) {
    if (isWorkingDispatchDay(cursor, holidayDatesIst)) {
      return cursor;
    }
    cursor = addCalendarDaysIso(cursor, 1);
  }
  throw new Error('Could not find a working dispatch day within 366 days');
}

export function addWorkingDispatchDays(
  startWorkingDateIso: string,
  workingDays: number,
  holidayDatesIst: ReadonlySet<string>,
): string {
  if (!Number.isInteger(workingDays) || workingDays < 0) {
    throw new RangeError(`workingDays must be a non-negative integer (received ${workingDays})`);
  }

  let cursor = nextWorkingDispatchDay(startWorkingDateIso, holidayDatesIst, true);
  let remaining = workingDays;

  while (remaining > 0) {
    cursor = nextWorkingDispatchDay(cursor, holidayDatesIst, false);
    remaining -= 1;
  }

  return cursor;
}

export interface DispatchEstimateInput {
  orderPlacedAtIso: string;
  processingWorkingDays: number;
  cutoffHourIst: number; // default 14 (2:00 PM IST)
  holidayDatesIst: readonly string[];
  /** Optional latest backorder restock date (YYYY-MM-DD IST) for whole-order single parcel */
  latestBackorderRestockDateIst?: string;
}

export interface DispatchEstimateResult {
  placedDateIst: string;
  afterCutoff: boolean;
  effectiveProcessingStartIst: string;
  estimatedDispatchDateIst: string;
  heldForBackorder: boolean;
}

export function estimateDispatchDate(input: DispatchEstimateInput): DispatchEstimateResult {
  if (!Number.isInteger(input.cutoffHourIst) || input.cutoffHourIst < 0 || input.cutoffHourIst > 23) {
    throw new RangeError(`cutoffHourIst must be 0..23 (received ${input.cutoffHourIst})`);
  }

  const holidaySet = new Set(input.holidayDatesIst);
  for (const h of holidaySet) {
    parseIstDateIso(h);
  }

  const ist = toIstParts(input.orderPlacedAtIso);
  const placedOnWorkingDay = isWorkingDispatchDay(ist.dateIso, holidaySet);
  const afterCutoff = !placedOnWorkingDay || ist.hour >= input.cutoffHourIst;

  // Before cutoff on a working day -> processing starts today; otherwise rolls to next working day
  const standardStart = afterCutoff
    ? nextWorkingDispatchDay(ist.dateIso, holidaySet, false)
    : ist.dateIso;

  let effectiveProcessingStartIst = standardStart;
  let heldForBackorder = false;

  // Whole-order single-parcel rule: if a backorder restock date is later, start packing from restock day
  if (input.latestBackorderRestockDateIst) {
    const restockWorkingDay = nextWorkingDispatchDay(
      input.latestBackorderRestockDateIst,
      holidaySet,
      true,
    );
    if (restockWorkingDay > standardStart) {
      effectiveProcessingStartIst = restockWorkingDay;
      heldForBackorder = true;
    }
  }

  const estimatedDispatchDateIst = addWorkingDispatchDays(
    effectiveProcessingStartIst,
    input.processingWorkingDays,
    holidaySet,
  );

  return {
    placedDateIst: ist.dateIso,
    afterCutoff,
    effectiveProcessingStartIst,
    estimatedDispatchDateIst,
    heldForBackorder,
  };
}
