"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, Button, Field, Notice, inputClass } from "@/components/ui";

export default function OtpLogin() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [debugCode, setDebugCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const requestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setDebugCode(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Something went wrong.");
        return;
      }
      setStep("code");
      setInfo(
        data.devMode
          ? "No email provider is configured yet, so the code was written to the server console instead of sent."
          : `A 6-digit code was sent to ${email}.`
      );
      if (data.debugCode) setDebugCode(data.debugCode);
    } finally {
      setLoading(false);
    }
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Something went wrong.");
        return;
      }
      router.push("/");
      router.refresh();
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="p-6">
      {step === "email" ? (
        <form onSubmit={requestOtp} className="space-y-4">
          <Field label="ISB email address">
            <input
              type="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@isb.edu"
              className={inputClass}
            />
          </Field>
          {error && <Notice tone="bad">{error}</Notice>}
          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "Sending code…" : "Send sign-in code"}
          </Button>
        </form>
      ) : (
        <form onSubmit={verifyOtp} className="space-y-4">
          {info && <Notice tone="accent">{info}</Notice>}
          {debugCode && (
            <Notice tone="warn" title="Dev mode — code echoed for testing">
              <span className="tabular text-lg font-bold">{debugCode}</span>
            </Notice>
          )}
          <Field label={`6-digit code sent to ${email}`}>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              required
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              placeholder="000000"
              className={`${inputClass} tabular text-center text-xl tracking-[0.4em]`}
            />
          </Field>
          {error && <Notice tone="bad">{error}</Notice>}
          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "Verifying…" : "Verify & sign in"}
          </Button>
          <button
            type="button"
            onClick={() => {
              setStep("email");
              setCode("");
              setError(null);
              setInfo(null);
              setDebugCode(null);
            }}
            className="w-full text-center text-sm text-ink-500 hover:text-ink-900"
          >
            Use a different email
          </button>
        </form>
      )}
    </Card>
  );
}
