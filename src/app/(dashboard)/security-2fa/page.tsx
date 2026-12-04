"use client";

import React, { useEffect, useState } from "react";
import { Copy, ShieldAlert, ShieldCheck } from "lucide-react";

export default function Security2faPage() {
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [setupData, setSetupData] = useState<{
    qrDataUrl: string;
    secret: string;
    recoveryCodes: string[];
  } | null>(null);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function refreshStatus() {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/me");
      const data = await res.json();
      setEnabled(Boolean(data?.user?.twoFaEnabled));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refreshStatus();
  }, []);

  async function startSetup() {
    setMessage(null);
    const res = await fetch("/api/auth/2fa/setup", { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: data?.error?.message || "Failed to start 2FA setup." });
    } else {
      setSetupData(data);
    }
  }

  async function activate(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const res = await fetch("/api/auth/2fa/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: data?.error?.message || "Invalid code." });
    } else {
      setMessage({ type: "ok", text: "2FA enabled for your account." });
      setSetupData(null);
      setCode("");
      refreshStatus();
    }
  }

  async function disable2fa() {
    if (!confirm("Disable two-factor authentication on your account?")) return;
    const res = await fetch("/api/auth/2fa/disable", { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: data?.error?.message || "Failed to disable 2FA." });
    } else {
      setMessage({ type: "ok", text: data.message });
      refreshStatus();
    }
  }

  if (loading) {
    return <div className="h-40 animate-pulse rounded-xl border border-slate-200 bg-white" />;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {message && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            message.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {enabled ? (
              <ShieldCheck className="h-8 w-8 text-emerald-600" />
            ) : (
              <ShieldAlert className="h-8 w-8 text-amber-500" />
            )}
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Two-Factor Authentication is {enabled ? "Enabled" : "Disabled"}
              </h2>
              <p className="text-xs text-slate-500">
                RFC 6238 TOTP verification with single-use recovery codes.
              </p>
            </div>
          </div>

          {enabled ? (
            <button
              onClick={disable2fa}
              className="rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100"
            >
              Disable 2FA
            </button>
          ) : (
            <button
              onClick={startSetup}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Enable 2FA
            </button>
          )}
        </div>
      </div>

      {setupData && (
        <div className="grid grid-cols-1 gap-6 rounded-xl border border-slate-200 bg-white p-6 shadow-xs md:grid-cols-2">
          <div className="flex flex-col items-center">
            <img src={setupData.qrDataUrl} alt="2FA QR Code" className="h-44 w-44 rounded-lg border" />
            <div className="mt-3 flex w-full items-center gap-2">
              <code className="flex-1 truncate rounded border bg-slate-50 px-2 py-1 text-xs">
                {setupData.secret}
              </code>
              <button
                type="button"
                onClick={() => navigator.clipboard.writeText(setupData.secret)}
                className="rounded border px-2 py-1 text-xs hover:bg-slate-50"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="space-y-4">
            <div>
              <p className="mb-1 text-xs font-semibold text-slate-700">Recovery Codes (save safely)</p>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-amber-50 p-2.5 font-mono text-xs">
                {setupData.recoveryCodes.map((rc) => (
                  <span key={rc}>{rc}</span>
                ))}
              </div>
            </div>
            <form onSubmit={activate} className="space-y-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Enter 6-digit code"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-center font-mono text-base tracking-widest"
                required
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Verify & Activate
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
