import PDFDocument from "pdfkit";
import type { BarSegment, PieSlice } from "@/lib/reportMetrics";

function renderPdfBuffer(
  build: (doc: PDFKit.PDFDocument) => void,
  options?: { size?: string | [number, number]; layout?: "portrait" | "landscape"; margin?: number }
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: options?.size ?? "A4",
      layout: options?.layout ?? "portrait",
      margin: options?.margin ?? 40,
    });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    build(doc);
    doc.end();
  });
}

export async function buildBarReportPdf(
  segments: BarSegment[],
  period: { startDate: string; endDate: string }
): Promise<Buffer> {
  return renderPdfBuffer((doc) => {
    doc.fontSize(16).fillColor("#0f172a").text("Project Effort Bar Report (15-Day Segments)");
    doc.moveDown(0.3);
    doc
      .fontSize(10)
      .fillColor("#475569")
      .text(`Period: ${period.startDate} to ${period.endDate} | Conversion: 8.0 hours = 1.0 working day`);
    doc.moveDown(1);

    // Group segments by projectCode preserving order
    const grouped = new Map<string, { label: string; totalDays: number; segs: BarSegment[] }>();
    for (const seg of segments) {
      const existing = grouped.get(seg.projectCode);
      if (existing) {
        existing.segs.push(seg);
      } else {
        grouped.set(seg.projectCode, {
          label: `${seg.projectCode} — ${seg.projectName}`,
          totalDays: seg.totalDays,
          segs: [seg],
        });
      }
    }

    const entries = Array.from(grouped.values()).slice(0, 30);
    if (entries.length === 0) {
      doc.fontSize(11).fillColor("#64748b").text("No project effort records found for this period.");
      return;
    }

    const maxDays = Math.max(15, ...entries.map((e) => e.totalDays));
    const chartLeft = 210;
    const chartWidth = 310;

    for (const item of entries) {
      if (doc.y > 760) doc.addPage();
      const y = doc.y;
      doc
        .fontSize(8.5)
        .fillColor("#1e293b")
        .text(item.label.slice(0, 34), 40, y + 3, { width: 162, ellipsis: true });

      let cursorX = chartLeft;
      for (const seg of item.segs) {
        const w = Math.max(2, (seg.segmentDays / maxDays) * chartWidth);
        doc.rect(cursorX, y + 2, w - 1, 12).fill(seg.color);
        cursorX += w;
      }

      doc
        .fontSize(8)
        .fillColor("#334155")
        .text(`${item.totalDays.toFixed(1)}d`, cursorX + 5, y + 3);

      doc.y = y + 20;
    }
  });
}

export async function buildPieReportPdf(
  slices: PieSlice[],
  period: { startDate: string; endDate: string }
): Promise<Buffer> {
  return renderPdfBuffer((doc) => {
    doc.fontSize(16).fillColor("#0f172a").text("Project Effort Distribution Report");
    doc.moveDown(0.3);
    doc
      .fontSize(10)
      .fillColor("#475569")
      .text(`Period: ${period.startDate} to ${period.endDate} | Excludes Leave & Holiday entries`);
    doc.moveDown(1);

    if (slices.length === 0) {
      doc.fontSize(11).fillColor("#64748b").text("No project effort records found for this period.");
      return;
    }

    // Horizontal distribution summary table + proportional bars
    const totalDays = slices.reduce((a, s) => a + s.days, 0);
    doc.fontSize(11).fillColor("#0f172a").text(`Total Logged Project Effort: ${totalDays.toFixed(2)} days`);
    doc.moveDown(0.8);

    for (const s of slices) {
      if (doc.y > 760) doc.addPage();
      const y = doc.y;
      doc.rect(40, y + 3, 10, 10).fill(s.color);
      doc
        .fontSize(9)
        .fillColor("#1e293b")
        .text(s.label.slice(0, 48), 58, y + 3, { width: 280, ellipsis: true });
      doc
        .fontSize(9)
        .fillColor("#334155")
        .text(`${s.days.toFixed(2)} days (${s.percentage.toFixed(1)}%)`, 360, y + 3, {
          width: 180,
          align: "right",
        });
      doc.y = y + 19;
    }
  });
}

export async function buildProjectValidationPdf(
  leadEngineerName: string,
  projects: Array<{ projectCode: string; projectName: string; warnings: string[] }>
): Promise<Buffer> {
  return renderPdfBuffer((doc) => {
    doc.fontSize(16).fillColor("#0f172a").text("Project Update Validation Summary");
    doc.moveDown(0.3);
    doc.fontSize(10).fillColor("#475569").text(`Lead Engineer: ${leadEngineerName}`);
    doc.fontSize(10).fillColor("#475569").text(`Generated: ${new Date().toISOString().slice(0, 10)}`);
    doc.moveDown(1);

    for (const proj of projects) {
      if (doc.y > 740) doc.addPage();
      doc
        .fontSize(11)
        .fillColor("#1d4ed8")
        .text(`${proj.projectCode} — ${proj.projectName}`);
      doc.moveDown(0.2);
      for (const w of proj.warnings) {
        doc.fontSize(9.5).fillColor("#b91c1c").text(`• ${w}`, { indent: 14 });
      }
      doc.moveDown(0.6);
    }
  });
}

export interface AnalyticsPdfInput {
  range: { startDate: string; endDate: string };
  filters?: { projectCode?: string; empId?: string };
  totalProjects: number;
  totalSubmissions: number;
  totalHours: number;
  projects: Array<{
    projectCode: string;
    projectName: string;
    submissionCount: number;
    employeeCount: number;
    totalHours: number;
    color: string;
    employees: Array<{
      empId: string;
      name: string;
      initials: string;
    }>;
  }>;
}

export async function buildAnalyticsReportPdf(data: AnalyticsPdfInput): Promise<Buffer> {
  // Use large A3 Landscape canvas (1190 x 842 pt) so charts and legends have generous room
  return renderPdfBuffer(
    (doc) => {
      const pageW = doc.page.width;
      const pageH = doc.page.height;
      const margin = 48;
      const contentW = pageW - margin * 2;

      // Header
      doc.fontSize(22).fillColor("#10182C").text("Report & Analytics — Timesheet Submissions", margin, margin);
      doc.moveDown(0.3);
      const filterParts = [`Period: ${data.range.startDate} to ${data.range.endDate}`];
      if (data.filters?.projectCode) filterParts.push(`Project: ${data.filters.projectCode}`);
      if (data.filters?.empId) filterParts.push(`Employee: ${data.filters.empId}`);
      doc.fontSize(11).fillColor("#4B5563").text(filterParts.join("  |  "));
      doc.moveDown(0.4);

      // Summary KPI line
      doc
        .fontSize(12)
        .fillColor("#10182C")
        .text(
          `Total Projects: ${data.totalProjects}   •   Total Submissions: ${data.totalSubmissions}   •   Total Hours: ${data.totalHours.toFixed(2)}h`
        );

      const headerBottom = doc.y + 18;
      doc
        .moveTo(margin, headerBottom - 6)
        .lineTo(pageW - margin, headerBottom - 6)
        .strokeColor("#E2E8F0")
        .lineWidth(1)
        .stroke();

      if (data.projects.length === 0) {
        doc
          .fontSize(13)
          .fillColor("#64748b")
          .text("No timesheet submissions found for the selected filters.", margin, headerBottom + 20);
        return;
      }

      // === LEFT HALF: Larger Vector Pie / Donut Chart + Legend ===
      const pieSectionTop = headerBottom + 12;
      doc
        .fontSize(14)
        .fillColor("#10182C")
        .text("Project-wise Submissions (Pie Chart)", margin, pieSectionTop, {
          width: 480,
          lineBreak: false,
        });

      const cx = margin + 125;
      const cy = pieSectionTop + 150;
      const outerR = 112;
      const innerR = 52;
      const total = data.projects.reduce((s, p) => s + p.submissionCount, 0) || 1;

      let startAngle = -Math.PI / 2;
      for (const proj of data.projects) {
        const sliceAngle = (proj.submissionCount / total) * Math.PI * 2;
        const endAngle = startAngle + sliceAngle;
        if (sliceAngle > 0.001) {
          const steps = Math.max(8, Math.ceil((sliceAngle / (Math.PI * 2)) * 56));
          doc.moveTo(cx, cy);
          for (let i = 0; i <= steps; i++) {
            const a = startAngle + (sliceAngle * i) / steps;
            doc.lineTo(cx + outerR * Math.cos(a), cy + outerR * Math.sin(a));
          }
          doc.closePath().fill(proj.color);
        }
        startAngle = endAngle;
      }
      // Inner donut cutout
      doc.circle(cx, cy, innerR).fill("#FFFFFF");
      doc
        .fontSize(20)
        .fillColor("#10182C")
        .text(String(data.totalSubmissions), cx - 40, cy - 14, { width: 80, align: "center" });
      doc
        .fontSize(8)
        .fillColor("#64748B")
        .text("SUBMISSIONS", cx - 40, cy + 10, { width: 80, align: "center" });

      // Legend safely to the right of the pie chart (no heading overlap)
      const legendX = cx + outerR + 34;
      const legendW = contentW - (legendX - margin);
      doc
        .fontSize(12)
        .fillColor("#10182C")
        .text("Legend (Top 12 Projects)", legendX, pieSectionTop + 2, {
          width: legendW,
          lineBreak: false,
        });

      let legendY = pieSectionTop + 28;
      for (const proj of data.projects.slice(0, 12)) {
        const pct = ((proj.submissionCount / total) * 100).toFixed(1);
        doc.rect(legendX, legendY + 2, 10, 10).fill(proj.color);
        const label = `${proj.projectCode} — ${proj.projectName}`;
        doc
          .fontSize(9.5)
          .fillColor("#1E293B")
          .text(label, legendX + 16, legendY + 1, {
            width: Math.max(180, legendW - 140),
            ellipsis: true,
            lineBreak: false,
          });
        doc
          .fontSize(9.5)
          .fillColor("#475569")
          .text(`${proj.submissionCount} subm. (${pct}%)`, legendX + legendW - 118, legendY + 1, {
            width: 118,
            align: "right",
            lineBreak: false,
          });
        legendY += 19;
      }

      // === BOTTOM HALF OF PAGE 1: Large Vertical Bar Chart ===
      const barSectionTop = Math.max(cy + outerR + 38, legendY + 28);
      doc
        .fontSize(14)
        .fillColor("#10182C")
        .text("Project-wise Submissions (Vertical Bar Chart)", margin, barSectionTop);

      const barProjects = data.projects.slice(0, 18);
      const maxCount = Math.max(1, ...barProjects.map((p) => p.submissionCount));
      const chartLeft = margin + 32;
      const chartWidth = contentW - 44;
      const chartTop = barSectionTop + 34;
      const chartHeight = Math.min(280, Math.max(190, pageH - chartTop - 78));
      const slotW = chartWidth / barProjects.length;
      const barW = Math.min(42, Math.max(16, slotW * 0.62));

      // Horizontal guide lines
      const gridSteps = 4;
      for (let g = 0; g <= gridSteps; g++) {
        const y = chartTop + (chartHeight * g) / gridSteps;
        const val = Math.round(maxCount * (1 - g / gridSteps));
        doc
          .moveTo(chartLeft, y)
          .lineTo(chartLeft + chartWidth, y)
          .strokeColor(g === gridSteps ? "#94A3B8" : "#E2E8F0")
          .lineWidth(g === gridSteps ? 1 : 0.6)
          .stroke();
        doc
          .fontSize(8.5)
          .fillColor("#64748B")
          .text(String(val), margin, y - 5, { width: 26, align: "right" });
      }

      barProjects.forEach((proj, idx) => {
        const h = Math.max(4, (proj.submissionCount / maxCount) * (chartHeight - 12));
        const x = chartLeft + idx * slotW + (slotW - barW) / 2;
        const y = chartTop + chartHeight - h;
        doc.rect(x, y, barW, h).fill(proj.color);
        doc
          .fontSize(9.5)
          .fillColor("#10182C")
          .text(String(proj.submissionCount), x - 10, y - 14, { width: barW + 20, align: "center" });
        doc
          .fontSize(8.5)
          .fillColor("#334155")
          .text(proj.projectCode, chartLeft + idx * slotW, chartTop + chartHeight + 6, {
            width: slotW,
            align: "center",
            ellipsis: true,
          });
      });

      // === PAGE 2+: Spacious 2-Column Project Breakdown & Employee Initials ===
      doc.addPage();
      doc
        .fontSize(16)
        .fillColor("#10182C")
        .text("Project Breakdown & Employee Initials", margin, margin);
      doc
        .fontSize(10)
        .fillColor("#64748B")
        .text(
          `${data.totalProjects} project(s)  •  ${data.totalSubmissions} submission(s)  •  Period: ${data.range.startDate} to ${data.range.endDate}`,
          margin,
          margin + 24
        );

      const colGap = 36;
      const colW = (contentW - colGap) / 2;
      let col = 0;
      let rowY = margin + 56;
      const rowHeight = 46;

      for (const proj of data.projects) {
        if (rowY + rowHeight > pageH - margin) {
          if (col === 0) {
            col = 1;
            rowY = margin + 56;
          } else {
            doc.addPage();
            col = 0;
            rowY = margin + 40;
          }
        }

        const x = margin + col * (colW + colGap);
        doc.rect(x, rowY + 4, 10, 10).fill(proj.color);

        doc
          .fontSize(10.5)
          .fillColor("#10182C")
          .text(`${proj.projectCode} — ${proj.projectName}`, x + 16, rowY + 2, {
            width: colW - 140,
            ellipsis: true,
            lineBreak: false,
          });
        doc
          .fontSize(10)
          .fillColor("#10182C")
          .text(`${proj.submissionCount} subm. (${proj.totalHours.toFixed(1)}h)`, x + colW - 120, rowY + 2, {
            width: 120,
            align: "right",
            lineBreak: false,
          });

        const initialsText = proj.employees.map((e) => `[${e.initials}]`).join(" ");
        doc
          .fontSize(8.5)
          .fillColor("#4B5563")
          .text(initialsText || "—", x + 16, rowY + 18, { width: colW - 20 });

        doc
          .moveTo(x, rowY + rowHeight - 6)
          .lineTo(x + colW, rowY + rowHeight - 6)
          .strokeColor("#E2E8F0")
          .lineWidth(0.6)
          .stroke();

        rowY += rowHeight;
      }
    },
    { size: "A3", layout: "landscape", margin: 48 }
  );
}
