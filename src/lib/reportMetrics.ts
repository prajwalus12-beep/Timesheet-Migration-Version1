import { HOURS_PER_DAY } from "@/config/constants";

export function convertHoursToDays(hours: number): number {
  return Number((hours / HOURS_PER_DAY).toFixed(4));
}

export interface BarSegment {
  projectCode: string;
  projectName: string;
  status: string;
  segmentIndex: number;
  segmentDays: number;
  totalDays: number;
  color: string;
}

/**
 * Split bars > 15.0 days into 15-day segments (mirrors utils/chart_helpers.py get_bar_day_segments).
 * Green gradient shades for In progress / active statuses, slate/blue for Complete.
 */
export function segmentBarDays(
  projects: Array<{
    projectCode: string;
    projectName: string;
    status: string;
    totalDays: number;
  }>,
  maxSegmentDays = 15
): BarSegment[] {
  const segments: BarSegment[] = [];
  const greenShades = ["#16a34a", "#22c55e", "#4ade80", "#86efac"];
  const completeShades = ["#2563eb", "#3b82f6", "#60a5fa", "#93c5fd"];

  for (const proj of projects) {
    const total = Number(proj.totalDays.toFixed(2));
    if (total <= 0) continue;

    const isComplete = proj.status.toLowerCase() === "complete";
    const palette = isComplete ? completeShades : greenShades;

    let remaining = total;
    let idx = 0;
    while (remaining > 0.0001) {
      const chunk = Math.min(remaining, maxSegmentDays);
      segments.push({
        projectCode: proj.projectCode,
        projectName: proj.projectName,
        status: proj.status,
        segmentIndex: idx,
        segmentDays: Number(chunk.toFixed(2)),
        totalDays: total,
        color: palette[Math.min(idx, palette.length - 1)],
      });
      remaining -= chunk;
      idx += 1;
    }
  }
  return segments;
}

export interface PieSlice {
  label: string;
  projectCode: string;
  days: number;
  percentage: number;
  showLabel: boolean;
  color: string;
}

const PIE_COLORS = [
  "#2563eb",
  "#16a34a",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#06b6d4",
  "#ec4899",
  "#14b8a6",
  "#64748b",
  "#84cc16",
];

/**
 * Build Pie dataset showing explicit labels on top-6 slices >= 3% share (matches chart_helpers.py).
 */
export function buildPieDistribution(
  projects: Array<{ projectCode: string; projectName: string; totalDays: number }>
): PieSlice[] {
  const positive = projects
    .filter((p) => p.totalDays > 0)
    .sort((a, b) => b.totalDays - a.totalDays);

  const grandTotal = positive.reduce((acc, p) => acc + p.totalDays, 0);
  if (grandTotal <= 0) return [];

  return positive.map((p, idx) => {
    const pct = (p.totalDays / grandTotal) * 100;
    return {
      label: `${p.projectCode} — ${p.projectName}`,
      projectCode: p.projectCode,
      days: Number(p.totalDays.toFixed(2)),
      percentage: Number(pct.toFixed(1)),
      showLabel: idx < 6 && pct >= 3,
      color: PIE_COLORS[idx % PIE_COLORS.length],
    };
  });
}
