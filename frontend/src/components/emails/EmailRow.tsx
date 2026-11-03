import Link from "next/link";
import type { EmailListItem, ListType } from "@/lib/types";
import { formatDateTime } from "@/lib/format";
import { StatusPill } from "./StatusPill";

/** One row: "To: …" | status pill | subject – preview | time. Same component for both tabs. */
export function EmailRow({ email, type }: { email: EmailListItem; type: ListType }) {
  const time = type === "sent" ? email.sentAt : email.scheduledAt;
  return (
    <Link
      href={`/email/${email.id}`}
      className="group grid grid-cols-[minmax(0,11rem)_auto_minmax(0,1fr)_auto] items-center gap-4 border-b border-ink-100 px-5 py-3 text-sm hover:bg-ink-50"
    >
      <span className="truncate text-ink-700">
        <span className="text-ink-500">To:</span> {email.recipient}
      </span>
      <StatusPill status={email.status} scheduledAt={type === "scheduled" ? email.scheduledAt : undefined} />
      <span className="truncate">
        <span className="font-semibold text-ink-900">{email.subject}</span>
        <span className="text-ink-500"> – {email.preview}</span>
      </span>
      <span className="whitespace-nowrap text-xs tabular-nums text-ink-500" title={email.error ?? undefined}>
        {time ? formatDateTime(time) : "—"}
      </span>
    </Link>
  );
}

export function EmailRowSkeleton() {
  return (
    <div className="grid grid-cols-[11rem_6rem_1fr_5rem] items-center gap-4 border-b border-ink-100 px-5 py-3.5">
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className="h-3 animate-pulse rounded bg-ink-100" />
      ))}
    </div>
  );
}
