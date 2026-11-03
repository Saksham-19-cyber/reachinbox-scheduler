"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Clock, Send } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import type { EmailCounts } from "@/lib/types";
import { UserMenu } from "./UserMenu";
import { SlackConnect } from "./SlackConnect";

const NAV = [
  { href: "/scheduled", label: "Scheduled", icon: Clock, key: "scheduled" as const },
  { href: "/sent", label: "Sent", icon: Send, key: "sent" as const },
];

export function Sidebar() {
  const pathname = usePathname();
  const { data: counts } = useApi<EmailCounts>("/api/emails/counts", { refreshInterval: 5000 });

  return (
    <aside className="flex h-screen w-60 shrink-0 flex-col border-r border-ink-200 px-3 py-4">
      <div className="mb-5 px-1 text-2xl font-black tracking-tight text-ink-900">ONB</div>

      <UserMenu />

      <Link
        href="/compose"
        className="mt-4 flex h-9 items-center justify-center rounded-full border border-brand-500 text-sm font-medium text-brand-700 hover:bg-brand-50"
      >
        Compose
      </Link>

      <p className="mb-1.5 mt-6 px-2 text-[11px] font-semibold uppercase tracking-wider text-ink-400">Core</p>
      <nav className="space-y-0.5">
        {NAV.map(({ href, label, icon: Icon, key }) => {
          const active = pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={clsx(
                "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm",
                active ? "bg-brand-50 font-semibold text-ink-900" : "text-ink-700 hover:bg-ink-100"
              )}
            >
              <Icon className={clsx("h-4 w-4", active ? "text-brand-600" : "text-ink-500")} />
              <span className="flex-1">{label}</span>
              <span className="text-xs tabular-nums text-ink-500">{counts?.[key] ?? "–"}</span>
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto">
        <SlackConnect />
      </div>
    </aside>
  );
}
