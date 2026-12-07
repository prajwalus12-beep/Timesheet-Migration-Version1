"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, ShieldCheck } from "lucide-react";

export default function TwoFaSetupPage() {
  const router = useRouter();
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [secret, setSecret] = useState<string>("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/auth/2fa/setup", { method: "POST" })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) {
          setError(d.error.message);
        } else {
          setQrDataUrl(d.qrDataUrl);
          setSecret(d.secret);
          setRecoveryCodes(d.recoveryCodes || []);
        }
      })
      .catch(() => setError("Unable to initialize 2FA setup."))
      .finally(() => setLoading(false));
  }, []);

  async function handleActivate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/2fa/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message || "Invalid verification code.");
        return;
      }
      router.push("/timesheets");
      router.refresh();
    } catch {
      setError("Network error during 2FA activation.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F1F4F9] p-4">
      <div className="card-surface w-full max-w-2xl p-6 sm:p-8">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#10182C] text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#10182C]">Set Up Two-Factor Authentication</h1>
            <p className="text-xs text-[#718096]">
              Scan the QR code with Google Authenticator, Authy, or 1Password.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="h-48 animate-pulse rounded-xl bg-[#F8FAFC]" />
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="flex flex-col items-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              {qrDataUrl && (
                <img src={qrDataUrl} alt="2FA QR Code" className="h-48 w-48 rounded-lg bg-white p-2" />
              )}
              <div className="mt-3 w-full">
                <p className="mb-1 text-xs font-medium text-[#718096]">Manual Base32 Key:</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate rounded border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#111827]">
                    {secret}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(secret);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                    className="btn-secondary px-2.5 py-1.5 text-xs"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
                {copied && <p className="mt-1 text-xs text-[#22C55E]">Copied!</p>}
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-[#111827]">
                  Save Your Single-Use Recovery Codes
                </h2>
                <p className="mb-2 text-xs text-[#718096]">
                  Store these safely. Each code can be used once if you lose your device.
                </p>
                <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-amber-200 bg-amber-50 p-3 font-mono text-xs text-[#111827]">
                  {recoveryCodes.map((rc) => (
                    <span key={rc}>{rc}</span>
                  ))}
                </div>
              </div>

              <form onSubmit={handleActivate} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#111827]">
                    Enter 6-Digit Authenticator Code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="123456"
                    className="input-field w-full px-3 py-2 text-center font-mono text-lg tracking-widest"
                    required
                  />
                </div>
                {error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {error}
                  </div>
                )}
                <button type="submit" disabled={submitting} className="btn-primary w-full px-4 py-2.5 text-sm">
                  {submitting ? "Verifying..." : "Activate 2FA & Continue"}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
