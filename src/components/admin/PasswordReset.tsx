"use client";

import { useState } from "react";

interface Account {
  phone: string;
  createdAt: string;
  payments: number;
  lastPayment: { amountFcfa: number; date: string } | null;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function PasswordReset() {
  const [phone, setPhone] = useState("");
  const [account, setAccount] = useState<Account | null>(null);
  const [checked, setChecked] = useState(false);
  const [password, setPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function ask<T>(action: "find" | "reset", number: string): Promise<T | null> {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/passwords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: number, action }),
      });
      const data = await res.json();
      if (res.ok) return data as T;
      setError(data.error ?? "Something went wrong");
    } catch {
      setError("No connection. Try again.");
    } finally {
      setBusy(false);
    }
    return null;
  }

  async function find(e: React.FormEvent) {
    e.preventDefault();
    setAccount(null);
    setPassword(null);
    setChecked(false);
    setCopied(false);
    setAccount(await ask<Account>("find", phone));
  }

  async function reset() {
    if (!account) return;
    const data = await ask<{ password: string }>("reset", account.phone);
    if (data) setPassword(data.password);
  }

  const message = `Your new GCE Papers password is: ${password}\nLog in here: https://www.gcepapers.site/login`;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-semibold">Forgotten password</h1>
        <p className="mt-1 text-sm text-white/60">Give a student a new password.</p>
      </div>

      <form onSubmit={find} className="flex gap-2">
        <input
          type="tel"
          aria-label="Phone number of the account"
          placeholder="Phone number of the account"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
          className="min-w-0 flex-1 rounded-lg border border-white/20 bg-[#14151b] px-4 py-3 text-base text-white placeholder:text-white/40"
        />
        <button disabled={busy} className="rounded-lg bg-accent-b px-5 font-semibold text-white disabled:opacity-50">
          Search
        </button>
      </form>

      {error && (
        <p role="alert" className="rounded-lg bg-danger/20 px-4 py-3 text-sm">
          {error}
        </p>
      )}

      {account && !password && (
        <section className="flex flex-col gap-4 rounded-lg border border-white/10 bg-[#14151b] p-4">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-white/50">Number</dt>
            <dd className="font-semibold">{account.phone}</dd>
            <dt className="text-white/50">Account made on</dt>
            <dd>{day(account.createdAt)}</dd>
            <dt className="text-white/50">Payments</dt>
            <dd>{account.payments}</dd>
            {account.lastPayment && (
              <>
                <dt className="text-white/50">Last payment</dt>
                <dd>
                  {account.lastPayment.amountFcfa.toLocaleString("en-US")} FCFA, {day(account.lastPayment.date)}
                </dd>
              </>
            )}
          </dl>
          <p className="rounded-lg bg-accent-a/20 p-3 text-sm leading-relaxed">
            ⚠️ Does the WhatsApp message come from <b>{account.phone}</b>? If not, somebody may be trying to take this account.
            {account.lastPayment ? " Ask them the amount and the date of the last payment, and compare with the lines above." : " Ask them to write from that number."}
          </p>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 h-5 w-5" />
            I checked that this person owns the account.
          </label>
          <button onClick={reset} disabled={!checked || busy} className="rounded-lg bg-accent-o-deep py-3 font-semibold text-white disabled:opacity-40">
            Make a new password
          </button>
        </section>
      )}

      {account && password && (
        <section className="flex flex-col gap-3 rounded-lg border border-white/10 bg-[#14151b] p-4">
          <p className="text-sm text-white/60">New password for {account.phone}. The old one no longer works.</p>
          <p className="select-all text-2xl font-bold tracking-wide">{password}</p>
          <button
            onClick={() => navigator.clipboard.writeText(message).then(() => setCopied(true), () => setError("Could not copy. Select the password and copy it."))}
            className="rounded-lg bg-accent-b py-3 font-semibold text-white"
          >
            {copied ? "Copied. Paste it in WhatsApp" : "Copy the message for WhatsApp"}
          </button>
          <p className="text-xs text-white/50">It is shown only now. Send it only to {account.phone}.</p>
        </section>
      )}
    </div>
  );
}
