import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FMP Timesheet Management",
  description: "Enterprise Timesheet, Project Tracking & Reporting Platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
