"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RotateCcw,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { getClientCache, setClientCache } from "@/lib/clientCache";

type CalendarView = "month" | "week" | "day";
type EventKind = "HOLIDAY" | "CL" | "PL" | "SL" | "EL" | "UL" | "OTHER";

interface CalendarHoliday {
  id: string;
  kind: "HOLIDAY";
  title: string;
  date: string;
  startDate: string;
  endDate: string;
  daysCount: number;
}

interface CalendarLeave {
  id: string;
  kind: Exclude<EventKind, "HOLIDAY">;
  leaveCode: string;
  leaveLabel: string;
  empId: string;
  empName: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  dates: string[];
  hours: number;
  comment: string;
  status: string;
}

interface CalendarResponse {
  range: { startDate: string; endDate: string };
  isAdmin: boolean;
  holidays: CalendarHoliday[];
  leaves: CalendarLeave[];
}

interface EmployeeOption {
  employeeId: string;
  employeeName: string;
}

type SelectedEvent =
  | { type: "holiday"; data: CalendarHoliday }
  | { type: "leave"; data: CalendarLeave };

const COLOR_STYLES: Record<
  EventKind,
  { label: string; dot: string; badge: string; text: string; border: string }
> = {
  HOLIDAY: {
    label: "Company Holiday",
    dot: "bg-red-500",
    badge: "bg-red-50 text-red-700 border-red-200",
    text: "text-red-700",
    border: "border-red-200",
  },
  CL: {
    label: "CL (Casual Leave)",
    dot: "bg-blue-500",
    badge: "bg-blue-50 text-blue-700 border-blue-200",
    text: "text-blue-700",
    border: "border-blue-200",
  },
  PL: {
    label: "PL (Privilege Leave)",
    dot: "bg-emerald-500",
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
    text: "text-emerald-700",
    border: "border-emerald-200",
  },
  SL: {
    label: "SL (Sick Leave)",
    dot: "bg-orange-500",
    badge: "bg-orange-50 text-orange-700 border-orange-200",
    text: "text-orange-700",
    border: "border-orange-200",
  },
  EL: {
    label: "EL (Earned Leave)",
    dot: "bg-purple-500",
    badge: "bg-purple-50 text-purple-700 border-purple-200",
    text: "text-purple-700",
    border: "border-purple-200",
  },
  UL: {
    label: "UL (Unpaid Leave)",
    dot: "bg-slate-500",
    badge: "bg-slate-100 text-slate-700 border-slate-300",
    text: "text-slate-700",
    border: "border-slate-300",
  },
  OTHER: {
    label: "Other Leave",
    dot: "bg-cyan-500",
    badge: "bg-cyan-50 text-cyan-700 border-cyan-200",
    text: "text-cyan-700",
    border: "border-cyan-200",
  },
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDisplayDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return `${d}-${m}-${y}`;
}

function addDays(d: Date, days: number): Date {
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
  return next;
}

function getMonthRange(anchor: Date): { startDate: string; endDate: string; gridDays: Date[] } {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  const startGrid = addDays(first, -first.getDay());
  const endGrid = addDays(last, 6 - last.getDay());
  const gridDays: Date[] = [];
  for (let cur = new Date(startGrid); cur <= endGrid; cur = addDays(cur, 1)) {
    gridDays.push(new Date(cur));
  }
  return {
    startDate: toIsoDate(startGrid),
    endDate: toIsoDate(endGrid),
    gridDays,
  };
}

function getWeekRange(anchor: Date): { startDate: string; endDate: string; gridDays: Date[] } {
  const start = addDays(anchor, -anchor.getDay());
  const gridDays: Date[] = [];
  for (let i = 0; i < 7; i++) gridDays.push(addDays(start, i));
  return {
    startDate: toIsoDate(gridDays[0]),
    endDate: toIsoDate(gridDays[6]),
    gridDays,
  };
}

// Per-user cache namespace so switching accounts never leaks cached calendar data
const CACHE_NAMESPACE = "calendar";

export default function CalendarPage() {
  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const [view, setView] = useState<CalendarView>("month");
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [selectedEmpId, setSelectedEmpId] = useState("all");
  const [holidays, setHolidays] = useState<CalendarHoliday[]>([]);
  const [leaves, setLeaves] = useState<CalendarLeave[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<SelectedEvent | null>(null);
  const [dayDrawerIso, setDayDrawerIso] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const employeesLoadedRef = useRef(false);

  const { startDate, endDate, gridDays } = useMemo(() => {
    if (view === "week") return getWeekRange(anchorDate);
    if (view === "day") {
      const iso = toIsoDate(anchorDate);
      return { startDate: iso, endDate: iso, gridDays: [new Date(anchorDate)] };
    }
    return getMonthRange(anchorDate);
  }, [view, anchorDate]);

  const titleLabel = useMemo(() => {
    if (view === "day") {
      return anchorDate.toLocaleDateString(undefined, {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    }
    if (view === "week") {
      const s = gridDays[0];
      const e = gridDays[gridDays.length - 1];
      return `${s.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${e.toLocaleDateString(
        undefined,
        { month: "short", day: "numeric", year: "numeric" }
      )}`;
    }
    return anchorDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  }, [view, anchorDate, gridDays]);

  // Resolve the active session user first so cached data never leaks across accounts
  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        const u = d?.user;
        if (u?.employeeId) {
          setCurrentUserId(String(u.employeeId));
          setIsAdmin(Boolean(u.isAdmin));
          if (!u.isAdmin) setSelectedEmpId("all");
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const loadCalendar = useCallback(async () => {
    if (!currentUserId) return;
    const empParam = isAdmin ? selectedEmpId : currentUserId;
    const cacheKey = `${currentUserId}|${startDate}|${endDate}|${empParam}`;

    const cached = getClientCache<CalendarResponse>(CACHE_NAMESPACE, cacheKey);
    if (cached) {
      setIsAdmin(cached.isAdmin);
      setHolidays(cached.holidays);
      setLeaves(cached.leaves);
      setError(null);
      setLoading(false);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ startDate, endDate });
      if (isAdmin && selectedEmpId && selectedEmpId !== "all") {
        qs.set("empId", selectedEmpId);
      }
      const res = await fetch(`/api/calendar?${qs.toString()}`, {
        signal: controller.signal,
        cache: "no-store",
      });
      const json: CalendarResponse & { error?: { message?: string } } = await res.json();
      if (!res.ok) {
        setError(json?.error?.message || "Failed to load calendar events.");
        return;
      }
      setClientCache(CACHE_NAMESPACE, cacheKey, json);
      setIsAdmin(json.isAdmin);
      setHolidays(json.holidays || []);
      setLeaves(json.leaves || []);

      // Lazily load employee master list once for Admin filter
      if (json.isAdmin && !employeesLoadedRef.current) {
        employeesLoadedRef.current = true;
        fetch("/api/employees?excludeAdmin=true")
          .then((r) => r.json())
          .then((d) => setEmployees(d.employees || []))
          .catch(() => {
            employeesLoadedRef.current = false;
          });
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setError("Network error while loading calendar.");
      }
    } finally {
      if (abortRef.current === controller) setLoading(false);
    }
  }, [currentUserId, startDate, endDate, selectedEmpId, isAdmin]);

  useEffect(() => {
    loadCalendar();
    return () => abortRef.current?.abort();
  }, [loadCalendar]);

  // Index holidays & leaves by ISO date for O(1) cell lookup
  const eventsByDate = useMemo(() => {
    const map = new Map<
      string,
      { holidays: CalendarHoliday[]; leaves: CalendarLeave[] }
    >();
    const ensure = (iso: string) => {
      let bucket = map.get(iso);
      if (!bucket) {
        bucket = { holidays: [], leaves: [] };
        map.set(iso, bucket);
      }
      return bucket;
    };

    for (const h of holidays) ensure(h.date).holidays.push(h);
    for (const l of leaves) {
      for (const d of l.dates) ensure(d).leaves.push(l);
    }
    return map;
  }, [holidays, leaves]);

  const employeeOptions = useMemo(
    () => [
      { value: "all", label: "All Employees" },
      ...employees.map((e) => ({
        value: e.employeeId,
        label: `${e.employeeName} (${e.employeeId})`,
      })),
    ],
    [employees]
  );

  function navigate(dir: -1 | 1) {
    if (view === "month") {
      setAnchorDate((d) => new Date(d.getFullYear(), d.getMonth() + dir, 1));
    } else if (view === "week") {
      setAnchorDate((d) => addDays(d, dir * 7));
    } else {
      setAnchorDate((d) => addDays(d, dir));
    }
  }

  function goToday() {
    setAnchorDate(new Date());
  }

  const drawerBucket = dayDrawerIso ? eventsByDate.get(dayDrawerIso) : null;

  return (
    <div className="space-y-4">
      {/* Top Toolbar: Navigation, View Switch, Admin Employee Filter */}
      <div className="card-surface p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Date Navigation */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-[#E2E8F0] bg-white">
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="rounded-l-lg p-2 text-[#4B5563] hover:bg-[#F1F4F9] hover:text-[#10182C]"
                aria-label="Previous"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={goToday}
                className="border-x border-[#E2E8F0] px-3 py-1.5 text-xs font-semibold text-[#10182C] hover:bg-[#F1F4F9]"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => navigate(1)}
                className="rounded-r-lg p-2 text-[#4B5563] hover:bg-[#F1F4F9] hover:text-[#10182C]"
                aria-label="Next"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <h2 className="ml-1 text-base font-bold text-[#10182C] sm:text-lg">{titleLabel}</h2>

            {loading && <Loader2 className="h-4 w-4 animate-spin text-[#718096]" />}
          </div>

          {/* Right Controls: View Switch & Admin Employee Filter */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {isAdmin && (
              <div className="flex items-center gap-2">
                <SearchableSelect
                  value={selectedEmpId}
                  onChange={setSelectedEmpId}
                  options={employeeOptions}
                  placeholder="All Employees"
                  searchPlaceholder="Search employee..."
                  leadingIcon={<User className="h-4 w-4 text-[#718096]" />}
                  className="w-full sm:w-60"
                />
                {selectedEmpId !== "all" && (
                  <button
                    type="button"
                    onClick={() => setSelectedEmpId("all")}
                    className="btn-secondary inline-flex shrink-0 items-center gap-1 px-2.5 py-2 text-xs"
                    title="Clear employee filter"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Clear</span>
                  </button>
                )}
              </div>
            )}

            <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
              {(["month", "week", "day"] as CalendarView[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setView(v)}
                  className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                    view === v
                      ? "bg-[#10182C] text-white"
                      : "text-[#4B5563] hover:text-[#10182C]"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Color Legend */}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#E2E8F0] pt-3 text-xs">
          {(["HOLIDAY", "CL", "PL", "SL", "EL"] as EventKind[]).map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5 text-[#4B5563]">
              {k === "HOLIDAY" ? (
                <Sparkles className="h-3.5 w-3.5 text-red-500" />
              ) : (
                <span className={`h-2.5 w-2.5 rounded-full ${COLOR_STYLES[k].dot}`} />
              )}
              <span>{COLOR_STYLES[k].label}</span>
            </span>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Calendar Views */}
      {view === "month" && (
        <div className="card-surface overflow-hidden">
          <div className="grid grid-cols-7 border-b border-[#E2E8F0] bg-[#F8FAFC]">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="px-1 py-2.5 text-center text-[11px] font-semibold uppercase text-[#718096] sm:text-xs"
              >
                <span className="hidden sm:inline">{wd}</span>
                <span className="sm:hidden">{wd.slice(0, 1)}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-[#E2E8F0]">
            {gridDays.map((day) => {
              const iso = toIsoDate(day);
              const inCurrentMonth = day.getMonth() === anchorDate.getMonth();
              const isToday = iso === todayIso;
              const bucket = eventsByDate.get(iso);
              const dayHolidays = bucket?.holidays ?? [];
              const dayLeaves = bucket?.leaves ?? [];
              const allItemsCount = dayHolidays.length + dayLeaves.length;

              return (
                <div
                  key={iso}
                  onClick={() => {
                    if (allItemsCount > 0) setDayDrawerIso(iso);
                  }}
                  className={`min-h-[72px] p-1 transition-colors sm:min-h-[112px] sm:p-2 ${
                    inCurrentMonth ? "bg-white" : "bg-[#F8FAFC]/70"
                  } ${allItemsCount > 0 ? "cursor-pointer hover:bg-[#F1F4F9]/50" : ""}`}
                >
                  <div className="mb-1 flex items-center justify-between">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                        isToday
                          ? "bg-[#10182C] text-white"
                          : inCurrentMonth
                            ? "text-[#111827]"
                            : "text-[#94A3B8]"
                      }`}
                    >
                      {day.getDate()}
                    </span>
                    {allItemsCount > 0 && (
                      <span className="text-[10px] font-semibold text-[#718096] sm:hidden">
                        {allItemsCount}
                      </span>
                    )}
                  </div>

                  {/* Mobile: compact colored dots */}
                  {allItemsCount > 0 && (
                    <div className="flex flex-wrap gap-1 sm:hidden">
                      {dayHolidays.map((h) => (
                        <span
                          key={h.id}
                          className={`h-2 w-2 rounded-full ${COLOR_STYLES.HOLIDAY.dot}`}
                        />
                      ))}
                      {dayLeaves.slice(0, 6).map((l) => (
                        <span
                          key={`${l.id}-${iso}`}
                          className={`h-2 w-2 rounded-full ${COLOR_STYLES[l.kind].dot}`}
                        />
                      ))}
                    </div>
                  )}

                  {/* Tablet / Desktop: event pills */}
                  <div className="hidden space-y-1 sm:block">
                    {dayHolidays.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEvent({ type: "holiday", data: h });
                        }}
                        className={`flex w-full items-center gap-1 truncate rounded border px-1.5 py-0.5 text-left text-[11px] font-semibold ${COLOR_STYLES.HOLIDAY.badge}`}
                        title={h.title}
                      >
                        <Sparkles className="h-3 w-3 shrink-0 text-red-500" />
                        <span className="truncate">{h.title}</span>
                      </button>
                    ))}
                    {dayLeaves.slice(0, 3).map((l) => (
                      <button
                        key={`${l.id}-${iso}`}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEvent({ type: "leave", data: l });
                        }}
                        className={`block w-full truncate rounded border px-1.5 py-0.5 text-left text-[11px] font-medium ${COLOR_STYLES[l.kind].badge}`}
                        title={
                          isAdmin
                            ? `${l.empName} — ${l.leaveLabel}`
                            : l.leaveLabel
                        }
                      >
                        {isAdmin ? `${l.empName} · ${l.kind}` : l.leaveLabel}
                      </button>
                    ))}
                    {dayLeaves.length > 3 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDayDrawerIso(iso);
                        }}
                        className="block w-full px-1 text-left text-[10px] font-semibold text-[#10182C] hover:underline"
                      >
                        +{dayLeaves.length - 3} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {view === "week" && (
        <div className="card-surface overflow-hidden">
          <div className="grid grid-cols-1 divide-y divide-[#E2E8F0] md:grid-cols-7 md:divide-x md:divide-y-0">
            {gridDays.map((day) => {
              const iso = toIsoDate(day);
              const isToday = iso === todayIso;
              const bucket = eventsByDate.get(iso);
              const dayHolidays = bucket?.holidays ?? [];
              const dayLeaves = bucket?.leaves ?? [];

              return (
                <div key={iso} className="min-h-[120px] bg-white p-3 md:min-h-[260px]">
                  <div className="mb-2 flex items-center justify-between border-b border-[#E2E8F0] pb-1.5">
                    <span className="text-xs font-semibold uppercase text-[#718096]">
                      {WEEKDAYS[day.getDay()]}
                    </span>
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                        isToday ? "bg-[#10182C] text-white" : "text-[#111827]"
                      }`}
                    >
                      {day.getDate()}
                    </span>
                  </div>

                  {dayHolidays.length === 0 && dayLeaves.length === 0 ? (
                    <p className="text-xs text-[#94A3B8]">No events</p>
                  ) : (
                    <div className="space-y-1.5">
                      {dayHolidays.map((h) => (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => setSelectedEvent({ type: "holiday", data: h })}
                          className={`flex w-full items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-xs font-semibold ${COLOR_STYLES.HOLIDAY.badge}`}
                        >
                          <Sparkles className="h-3.5 w-3.5 shrink-0 text-red-500" />
                          <span className="truncate">{h.title}</span>
                        </button>
                      ))}
                      {dayLeaves.map((l) => (
                        <button
                          key={`${l.id}-${iso}`}
                          type="button"
                          onClick={() => setSelectedEvent({ type: "leave", data: l })}
                          className={`block w-full rounded-lg border px-2 py-1.5 text-left text-xs ${COLOR_STYLES[l.kind].badge}`}
                        >
                          <div className="font-semibold">{l.kind}</div>
                          <div className="truncate text-[11px]">
                            {isAdmin ? l.empName : l.leaveLabel}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {view === "day" && (
        <div className="card-surface p-5">
          {(() => {
            const iso = toIsoDate(anchorDate);
            const bucket = eventsByDate.get(iso);
            const dayHolidays = bucket?.holidays ?? [];
            const dayLeaves = bucket?.leaves ?? [];

            if (dayHolidays.length === 0 && dayLeaves.length === 0) {
              return (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <CalendarDays className="mb-2 h-8 w-8 text-[#94A3B8]" />
                  <p className="text-sm font-medium text-[#4B5563]">
                    No holidays or leave records on {formatDisplayDate(iso)}.
                  </p>
                </div>
              );
            }

            return (
              <div className="space-y-3">
                {dayHolidays.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setSelectedEvent({ type: "holiday", data: h })}
                    className={`flex w-full items-center justify-between rounded-xl border p-4 text-left ${COLOR_STYLES.HOLIDAY.badge}`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Sparkles className="h-5 w-5 shrink-0 text-red-500" />
                      <div>
                        <p className="text-xs font-semibold uppercase">Company Holiday</p>
                        <p className="mt-0.5 text-sm font-bold">{h.title}</p>
                      </div>
                    </div>
                    <span className="font-mono text-xs">{formatDisplayDate(h.date)}</span>
                  </button>
                ))}
                {dayLeaves.map((l) => (
                  <button
                    key={`${l.id}-${iso}`}
                    type="button"
                    onClick={() => setSelectedEvent({ type: "leave", data: l })}
                    className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border p-4 text-left ${COLOR_STYLES[l.kind].badge}`}
                  >
                    <div>
                      <p className="text-xs font-semibold uppercase">{l.leaveLabel}</p>
                      <p className="mt-0.5 text-sm font-bold">
                        {isAdmin ? `${l.empName} (${l.empId})` : "My Leave"}
                      </p>
                      {l.comment && <p className="mt-1 text-xs opacity-80">{l.comment}</p>}
                    </div>
                    <span className="text-xs font-semibold">
                      {formatDisplayDate(l.startDate)}
                      {l.startDate !== l.endDate ? ` to ${formatDisplayDate(l.endDate)}` : ""} ·{" "}
                      {l.daysCount} day{l.daysCount === 1 ? "" : "s"}
                    </span>
                  </button>
                ))}
              </div>
            );
          })()}
        </div>
      )}

      {/* Empty state summary below Month view when no events in range */}
      {!loading && view === "month" && holidays.length === 0 && leaves.length === 0 && (
        <div className="card-surface p-6 text-center text-sm text-[#718096]">
          No company holidays or leave records found for this period.
        </div>
      )}

      {/* Day Events Drawer / Bottom Sheet (for mobile taps & +N more) */}
      {dayDrawerIso && drawerBucket && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#10182C]/50 p-0 sm:items-center sm:p-4"
          onClick={() => setDayDrawerIso(null)}
        >
          <div
            className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between border-b border-[#E2E8F0] pb-2">
              <h3 className="text-base font-bold text-[#10182C]">
                Events on {formatDisplayDate(dayDrawerIso)}
              </h3>
              <button
                type="button"
                onClick={() => setDayDrawerIso(null)}
                className="rounded-lg p-1 text-[#718096] hover:bg-[#F1F4F9]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="max-h-[60vh] space-y-2 overflow-y-auto">
              {drawerBucket.holidays.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    setDayDrawerIso(null);
                    setSelectedEvent({ type: "holiday", data: h });
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-sm font-semibold ${COLOR_STYLES.HOLIDAY.badge}`}
                >
                  <Sparkles className="h-4 w-4 shrink-0 text-red-500" />
                  <span>Holiday: {h.title}</span>
                </button>
              ))}
              {drawerBucket.leaves.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    setDayDrawerIso(null);
                    setSelectedEvent({ type: "leave", data: l });
                  }}
                  className={`block w-full rounded-lg border px-3 py-2.5 text-left text-sm ${COLOR_STYLES[l.kind].badge}`}
                >
                  <div className="font-semibold">
                    {isAdmin ? `${l.empName} (${l.empId})` : l.leaveLabel}
                  </div>
                  <div className="text-xs">
                    {l.leaveLabel} · {l.daysCount} day{l.daysCount === 1 ? "" : "s"}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Event Details Modal / Bottom Sheet */}
      {selectedEvent && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#10182C]/50 p-0 sm:items-center sm:p-4"
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className="w-full max-w-md rounded-t-2xl bg-white p-6 shadow-2xl sm:rounded-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <div className="flex items-center gap-2">
                {selectedEvent.type === "holiday" ? (
                  <Sparkles className="h-4 w-4 shrink-0 text-red-500" />
                ) : (
                  <span
                    className={`h-3 w-3 rounded-full ${COLOR_STYLES[selectedEvent.data.kind].dot}`}
                  />
                )}
                <h3 className="text-base font-bold text-[#10182C]">
                  {selectedEvent.type === "holiday" ? "Company Holiday" : "Leave Details"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="rounded-lg p-1 text-[#718096] hover:bg-[#F1F4F9]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {selectedEvent.type === "holiday" ? (
              <div className="space-y-3 text-sm">
                <div className="flex justify-between gap-4">
                  <span className="text-[#718096]">Holiday Name</span>
                  <span className="text-right font-semibold text-[#111827]">
                    {selectedEvent.data.title}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#718096]">Date</span>
                  <span className="font-mono font-medium text-[#111827]">
                    {formatDisplayDate(selectedEvent.data.date)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                {isAdmin && (
                  <>
                    <div className="flex justify-between gap-4">
                      <span className="text-[#718096]">Employee Name</span>
                      <span className="text-right font-semibold text-[#111827]">
                        {selectedEvent.data.empName}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-[#718096]">Employee ID</span>
                      <span className="font-mono font-medium text-[#111827]">
                        {selectedEvent.data.empId}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex justify-between gap-4">
                  <span className="text-[#718096]">Leave Type</span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${COLOR_STYLES[selectedEvent.data.kind].badge}`}
                  >
                    {selectedEvent.data.leaveLabel}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#718096]">From Date</span>
                  <span className="font-mono font-medium text-[#111827]">
                    {formatDisplayDate(selectedEvent.data.startDate)}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#718096]">To Date</span>
                  <span className="font-mono font-medium text-[#111827]">
                    {formatDisplayDate(selectedEvent.data.endDate)}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#718096]">Total Leave Days</span>
                  <span className="font-semibold text-[#111827]">
                    {selectedEvent.data.daysCount} day
                    {selectedEvent.data.daysCount === 1 ? "" : "s"}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#718096]">Status</span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    {selectedEvent.data.status}
                  </span>
                </div>
                {selectedEvent.data.comment && (
                  <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#4B5563]">
                    <p className="mb-1 font-semibold text-[#111827]">Notes</p>
                    <p>{selectedEvent.data.comment}</p>
                  </div>
                )}
              </div>
            )}

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="btn-primary px-4 py-2 text-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
