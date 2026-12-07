import nodemailer from "nodemailer";

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export interface SendMailInput {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  attachments?: EmailAttachment[];
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

export async function sendMail(input: SendMailInput): Promise<{ success: boolean; error?: string }> {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || "587");
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user || "Timesheet Admin <no-reply@example.com>";
  const encryption = (process.env.SMTP_ENCRYPTION || "starttls").toLowerCase();
  const allowSelfSigned = process.env.SMTP_ALLOW_SELF_SIGNED === "true";

  if (!host || !user || !pass) {
    return {
      success: false,
      error: "SMTP is not configured. Set SMTP_HOST, SMTP_USER, and SMTP_PASS environment variables.",
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: encryption === "ssl" || port === 465,
      requireTLS: encryption === "starttls",
      auth: { user, pass },
      ...(allowSelfSigned ? { tls: { rejectUnauthorized: false } } : {}),
    });

    const recipients = Array.isArray(input.to) ? input.to.join(", ") : input.to;
    await transporter.sendMail({
      from,
      to: recipients,
      subject: input.subject,
      text: input.text,
      html: input.html,
      attachments: input.attachments,
    });

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to send email.",
    };
  }
}
