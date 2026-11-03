"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink, MailX } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import type { EmailDetail } from "@/lib/types";
import { formatDateTime } from "@/lib/format";
import { Avatar } from "@/components/ui/Avatar";
import { IconButton } from "@/components/ui/IconButton";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { StatusPill } from "@/components/emails/StatusPill";

export default function EmailDetailPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { data: email, error, isLoading } = useApi<EmailDetail>(`/api/emails/${params.id}`, { refreshInterval: 5000 });

  if (isLoading && !email) {
    return (
      <div className="flex h-full items-center justify-center text-ink-400">
        <Spinner />
      </div>
    );
  }
  if (error || !email) {
    return <EmptyState icon={<MailX className="h-5 w-5" />} title="Email not found" description={error?.message} />;
  }

  const when = email.sentAt ?? email.scheduledAt;

  return (
    <div className="px-6 py-4">
      <div className="mb-6 flex items-center gap-2">
        <IconButton label="Back" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" />
        </IconButton>
        <h1 className="truncate text-base font-semibold text-ink-900">{email.subject}</h1>
        <span className="truncate text-xs text-ink-400">{email.id}</span>
      </div>

      <div className="flex items-start gap-3">
        <Avatar name={email.sender.name} size={36} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <span className="text-sm font-semibold text-ink-900">{email.sender.name}</span>
            <span className="text-xs text-ink-500">&lt;{email.sender.email}&gt;</span>
          </div>
          <div className="text-xs text-ink-500">to {email.recipient}</div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="text-xs text-ink-500">{formatDateTime(when)}</span>
          <StatusPill status={email.status} scheduledAt={email.sentAt ? undefined : email.scheduledAt} />
        </div>
      </div>

      {email.error && (
        <p className="ml-12 mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{email.error}</p>
      )}

      {/* Sandboxed iframe: renders the HTML body without letting it touch the app */}
      <iframe
        title="Email body"
        sandbox=""
        srcDoc={`<style>body{font-family:Inter,system-ui,sans-serif;font-size:14px;color:#111;margin:0;line-height:1.55}</style>${email.body}`}
        className="ml-12 mt-5 h-[55vh] w-[calc(100%-3rem)] border-0"
      />

      {email.previewUrl && (
        <a
          href={email.previewUrl}
          target="_blank"
          rel="noreferrer"
          className="ml-12 mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline"
        >
          View delivered message on Ethereal <ExternalLink className="h-3.5 w-3.5" />
        </a>
      )}
    </div>
  );
}
