"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";

export default function TwoFaVerifyPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/2fa/verify", {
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
      setError("Network error while verifying 2FA.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F1F4F9] p-4">
      <div className="card-surface w-full max-w-[400px] p-7 sm:p-8">
        <div className="mb-5 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#10182C] text-white">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-[#10182C]">Two-Factor Verification</h1>
          <p className="mt-1 text-xs text-[#718096]">
            {useRecovery
              ? "Enter one of your single-use XXXX-XXXX recovery codes."
              : "Enter the 6-digit code from your authenticator app."}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="text"
            inputMode={useRecovery ? "text" : "numeric"}
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={useRecovery ? "XXXX-XXXX" : "000000"}
            className="input-field w-full px-3 py-3 text-center font-mono text-xl tracking-widest"
            required
          />

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <button type="submit" disabled={submitting} className="btn-primary w-full px-4 py-2.5 text-sm">
            {submitting ? "Verifying..." : "Verify & Sign In"}
          </button>

          <button
            type="button"
            onClick={() => {
              setUseRecovery(!useRecovery);
              setCode("");
              setError(null);
            }}
            className="w-full text-center text-xs font-medium text-[#10182C] hover:underline"
          >
            {useRecovery ? "Use 6-digit authenticator code instead" : "Lost device? Use a recovery code"}
          </button>
        </form>
      </div>
    </div>
  );
}
