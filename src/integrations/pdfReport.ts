import PDFDocument from "pdfkit";
import type { BarSegment, PieSlice } from "@/lib/reportMetrics";

function renderPdfBuffer(build: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40 });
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
