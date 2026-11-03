import clsx from "clsx";
import { AlertTriangle, Clock, Loader2 } from "lucide-react";
import type { EmailStatus } from "@/lib/types";
import { formatPillTime } from "@/lib/format";

const styles: Record<EmailStatus, string> = {
  SCHEDULED: "bg-orange-50 text-orange-600",
  RATE_LIMITED: "bg-amber-50 text-amber-700",
  SENDING: "bg-sky-50 text-sky-700",
  SENT: "bg-ink-100 text-ink-700",
  FAILED: "bg-red-50 text-red-600",
};

export function StatusPill({ status, scheduledAt }: { status: EmailStatus; scheduledAt?: string }) {
  let content: React.ReactNode;
  switch (status) {
    case "SCHEDULED":
      content = (
        <>
          <Clock className="h-3 w-3" />
          {scheduledAt ? formatPillTime(scheduledAt) : "Scheduled"}
        </>
      );
      break;
    case "RATE_LIMITED":
      content = (
        <>
          <AlertTriangle className="h-3 w-3" />
          Rate limited{scheduledAt ? ` · ${formatPillTime(scheduledAt)}` : ""}
        </>
      );
      break;
    case "SENDING":
      content = (
        <>
          <Loader2 className="h-3 w-3 animate-spin" /> Sending
        </>
      );
      break;
    case "SENT":
      content = "Sent";
      break;
    case "FAILED":
      content = "Failed";
      break;
  }
  return (
    <span className={clsx("inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium", styles[status])}>
      {content}
    </span>
  );
}
