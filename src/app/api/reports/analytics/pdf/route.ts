import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { buildAnalyticsReportPdf } from "@/integrations/pdfReport";

const analyticsPdfSchema = z.object({
  range: z.object({
    startDate: z.string(),
    endDate: z.string(),
  }),
  filters: z
    .object({
      projectCode: z.string().optional(),
      empId: z.string().optional(),
    })
    .optional(),
  totalProjects: z.number(),
  totalSubmissions: z.number(),
  totalHours: z.number(),
  projects: z.array(
    z.object({
      projectCode: z.string(),
      projectName: z.string(),
      submissionCount: z.number(),
      employeeCount: z.number(),
      totalHours: z.number(),
      color: z.string(),
      employees: z.array(
        z.object({
          empId: z.string(),
          name: z.string(),
          initials: z.string(),
        })
      ),
    })
  ),
});

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();
    const body = await req.json();
    const parsed = analyticsPdfSchema.parse(body);

    const buf = await buildAnalyticsReportPdf(parsed);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="analytics_${parsed.range.startDate}_${parsed.range.endDate}.pdf"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
