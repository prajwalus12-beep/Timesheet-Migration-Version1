import { DEFAULT_TIMEZONE, WEEKDAY_KEYS, type WeekdayKey } from "@/config/constants";

const MS_PER_DAY = 86_400_000;

/**
 * Parse a YYYY-MM-DD string into a UTC midnight Date object.
 */
export function parseUtcDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/**
 * Format a UTC Date or JS Date to YYYY-MM-DD using UTC components.
 */
export function formatUtcDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Add days to a YYYY-MM-DD date string safely in UTC.
 */
export function addDaysUtc(dateStr: string, days: number): string {
  const dt = parseUtcDate(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUtcDate(dt);
}

/**
 * Return today's YYYY-MM-DD in the configured company timezone (defaults to Asia/Kolkata).
 */
export function getTodayInTimezone(tz: string = DEFAULT_TIMEZONE): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

/**
 * Return current weekday key ("SUN".."SAT") in the configured timezone.
 */
export function getDayCodeInTimezone(tz: string = DEFAULT_TIMEZONE): WeekdayKey {
  const todayStr = getTodayInTimezone(tz);
  const dt = parseUtcDate(todayStr);
  return WEEKDAY_KEYS[dt.getUTCDay()];
}

/**
 * Return current HH:MM (24h) in the configured timezone.
 */
export function getTimeInTimezone(tz: string = DEFAULT_TIMEZONE): string {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return formatter.format(new Date());
}

/**
 * Given a YYYY-MM-DD date, return Monday and Sunday (Mon-Sun week bounds).
 */
export function getWeekBounds(dateStr: string): { monday: string; sunday: string } {
  const dt = parseUtcDate(dateStr);
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = addDaysUtc(dateStr, diffToMonday);
  const sunday = addDaysUtc(monday, 6);
  return { monday, sunday };
}

/**
 * Find the first Monday of a given calendar year (UTC).
 */
function getFirstMondayOfYear(year: number): Date {
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const day = jan1.getUTCDay(); // 0=Sun..6=Sat
  const offset = day === 1 ? 0 : day === 0 ? 1 : 8 - day;
  return new Date(Date.UTC(year, 0, 1 + offset));
}

/**
 * Exact 4-week billing cycle formula from Streamlit utils/date_helpers.py:
 * Anchored to the first Monday of target_monday.year (or year - 1 if before first Monday).
 */
export function getCurrentCycleDates(targetDateStr?: string): {
  startDate: string;
  endDate: string;
} {
  const ref = targetDateStr ?? getTodayInTimezone();
  const { monday } = getWeekBounds(ref);
  const targetMonday = parseUtcDate(monday);
  let year = targetMonday.getUTCFullYear();
  let firstMonday = getFirstMondayOfYear(year);

  if (targetMonday.getTime() < firstMonday.getTime()) {
    year -= 1;
    firstMonday = getFirstMondayOfYear(year);
  }

  const weeksSince = Math.floor((targetMonday.getTime() - firstMonday.getTime()) / (7 * MS_PER_DAY));
  const cycleStartWeek = Math.floor(weeksSince / 4) * 4;
  const startDt = new Date(firstMonday.getTime() + cycleStartWeek * 7 * MS_PER_DAY);
  const startDate = formatUtcDate(startDt);
  const endDate = addDaysUtc(startDate, 27);
  return { startDate, endDate };
}

export type DateRangePreset =
  | "ytd"
  | "this_week"
  | "last_week"
  | "current_cycle"
  | "previous_cycle"
  | "custom";

export function calculateReportDateRange(
  preset: DateRangePreset,
  customStart?: string | null,
  customEnd?: string | null,
  tz: string = DEFAULT_TIMEZONE
): { startDate: string; endDate: string } {
  const today = getTodayInTimezone(tz);
  const { monday, sunday } = getWeekBounds(today);

  switch (preset) {
    case "ytd": {
      const year = today.slice(0, 4);
      return { startDate: `${year}-01-01`, endDate: `${year}-12-31` };
    }
    case "this_week":
      return { startDate: monday, endDate: sunday };
    case "last_week": {
      const prevMon = addDaysUtc(monday, -7);
      const prevSun = addDaysUtc(monday, -1);
      return { startDate: prevMon, endDate: prevSun };
    }
    case "current_cycle":
      return getCurrentCycleDates(today);
    case "previous_cycle": {
      const current = getCurrentCycleDates(today);
      const prevEnd = addDaysUtc(current.startDate, -1);
      const prevStart = addDaysUtc(current.startDate, -28);
      return { startDate: prevStart, endDate: prevEnd };
    }
    case "custom": {
      const start = customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart) ? customStart : monday;
      const end = customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd) ? customEnd : sunday;
      return start <= end ? { startDate: start, endDate: end } : { startDate: end, endDate: start };
    }
    default:
      return { startDate: monday, endDate: sunday };
  }
}

/**
 * Enumerate every YYYY-MM-DD inclusive between startDate and endDate.
 */
export function enumerateDates(startDate: string, endDate: string): string[] {
  const results: string[] = [];
  if (startDate > endDate) return results;
  let cur = startDate;
  while (cur <= endDate) {
    results.push(cur);
    cur = addDaysUtc(cur, 1);
  }
  return results;
}

/**
 * Enumerate Mon-Fri weekdays inclusive between startDate and endDate.
 */
export function enumerateWeekdays(startDate: string, endDate: string): string[] {
  return enumerateDates(startDate, endDate).filter((d) => {
    const day = parseUtcDate(d).getUTCDay();
    return day >= 1 && day <= 5;
  });
}

export function diffDaysUtc(startDate: string, endDate: string): number {
  return Math.round((parseUtcDate(endDate).getTime() - parseUtcDate(startDate).getTime()) / MS_PER_DAY);
}
