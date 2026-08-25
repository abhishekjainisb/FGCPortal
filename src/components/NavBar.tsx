"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useToast } from "@/components/Toast";

type Props = {
  userName: string;
  contextLine: string;
  tabs: { href: string; label: string; count?: number }[];
};

// How often to poll for new pending items. Short enough to feel "live" for a
// small system like this (hundreds of requests/year), long enough not to
// hammer the server — this is polling, not a websocket/SSE push, which is
// the pragmatic choice here rather than standing up push infrastructure for
// a system this size.
const POLL_MS = 8000;

export default function NavBar({ userName, contextLine, tabs }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const { showToast } = useToast();

  // Live-overridden counts for the two count-bearing tabs, seeded from the
  // server-rendered initial values so the very first poll never fires a
  // false "new request" toast just because it's the first comparison.
  const [liveCounts, setLiveCounts] = useState<{ events: number; reimbursements: number } | null>(null);
  const baseline = useRef<{ events: number; reimbursements: number } | null>(null);

  useEffect(() => {
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await fetch("/api/pending-counts", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { events: number; reimbursements: number };

        if (baseline.current) {
          if (data.events > baseline.current.events) {
            const diff = data.events - baseline.current.events;
            showToast(`${diff} new event${diff > 1 ? "s" : ""} awaiting your action.`, "accent");
          }
          if (data.reimbursements > baseline.current.reimbursements) {
            const diff = data.reimbursements - baseline.current.reimbursements;
            showToast(`${diff} new reimbursement${diff > 1 ? "s" : ""} awaiting your action.`, "accent");
          }
          // Refresh server-rendered content (list pages, detail pages) in
          // place so a person sitting on a list sees the new row without
          // manually reloading — this is what makes "real-time" actually
          // show up somewhere besides the badge.
          if (data.events !== baseline.current.events || data.reimbursements !== baseline.current.reimbursements) {
            router.refresh();
          }
        }
        baseline.current = data;
        setLiveCounts(data);
      } catch {
        // Network hiccup — just skip this cycle, try again next tick.
      }
    };

    const interval = setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const displayCount = (href: string, initial?: number) => {
    if (!liveCounts) return initial;
    if (href === "/events") return liveCounts.events;
    if (href === "/reimbursements") return liveCounts.reimbursements;
    return initial;
  };

  const logout = async () => {
    await fetch("/api/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <header>
      {/* Navy chrome */}
      <div className="bg-navy-800">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3.5">
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-white/15">
              <div className="grid grid-cols-2 gap-0.5">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className="h-1.5 w-1.5 rounded-[2px] bg-white" />
                ))}
              </div>
            </div>
            <div>
              <div className="text-lg font-bold leading-tight text-white">ISB Student Bodies Portal</div>
              <div className="text-sm text-white/70">{contextLine}</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-white/80 sm:inline">{userName}</span>
            <button
              onClick={logout}
              className="rounded-md border border-white/25 px-3 py-1.5 text-sm font-medium text-white hover:bg-white/10"
            >
              Switch user
            </button>
          </div>
        </div>
      </div>

      {/* Tab bar */}
      <div className="border-b border-line bg-surface">
        <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-6">
          {tabs.map((t) => {
            const on = isActive(t.href);
            const count = displayCount(t.href, t.count);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-4 py-3.5 text-sm transition ${
                  on
                    ? "border-navy-800 font-bold text-navy-800"
                    : "border-transparent text-ink-500 hover:text-ink-900"
                }`}
              >
                {t.label}
                {!!count && (
                  <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent-500 px-1 text-xs font-bold text-white">
                    {count > 99 ? "99+" : count}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
