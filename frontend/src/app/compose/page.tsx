"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { useApi, useApiClient } from "@/hooks/useApi";
import type { SchedulePayload, ScheduleResponse, SendersResponse } from "@/lib/types";
import { formatDateTime } from "@/lib/format";
import { FieldRow } from "@/components/ui/Input";
import { IconButton } from "@/components/ui/IconButton";
import { RecipientsField } from "@/components/compose/RecipientsField";
import { RichTextEditor, RichTextEditorHandle } from "@/components/compose/RichTextEditor";
import { SendLaterPopover } from "@/components/compose/SendLaterPopover";

const inlineInput = "w-full bg-transparent text-sm text-ink-900 placeholder:text-ink-400 focus:outline-none";
const numberInput =
  "h-8 w-20 rounded-md border border-ink-200 bg-ink-50 px-2 text-sm tabular-nums focus:border-brand-500 focus:bg-white focus:outline-none";

export default function ComposePage() {
  const router = useRouter();
  const api = useApiClient();
  const { data, isLoading } = useApi<SendersResponse>("/api/senders");
  const editor = useRef<RichTextEditorHandle>(null);

  const [senderId, setSenderId] = useState("");
  const [recipients, setRecipients] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [delaySec, setDelaySec] = useState(2);
  const [hourlyLimit, setHourlyLimit] = useState(50);
  const [submitting, setSubmitting] = useState(false);

  const limits = data?.limits;
  useEffect(() => {
    if (data?.senders.length && !senderId) setSenderId(data.senders[0].id);
    if (limits) setHourlyLimit((h) => Math.min(h, limits.maxCampaignHourlyLimit));
  }, [data, senderId, limits]);

  const validate = (): string | null => {
    if (!senderId) return "Pick a sender.";
    if (!recipients.length) return "Add at least one recipient or upload a lead list.";
    if (!subject.trim()) return "Subject is required.";
    if (!editor.current?.getText()) return "Email body is empty.";
    if (!Number.isInteger(delaySec) || delaySec < 0 || delaySec > 3600) return "Delay must be 0–3600 seconds.";
    if (!Number.isInteger(hourlyLimit) || hourlyLimit < 1) return "Hourly limit must be at least 1.";
    if (limits && hourlyLimit > limits.maxCampaignHourlyLimit) return `Hourly limit can't exceed ${limits.maxCampaignHourlyLimit}.`;
    return null;
  };

  const schedule = async (start: Date) => {
    const problem = validate();
    if (problem) return toast.error(problem);

    const payload: SchedulePayload = {
      senderId,
      subject: subject.trim(),
      body: editor.current!.getHTML(),
      recipients,
      startTime: start.toISOString(),
      delayBetweenEmailsSec: delaySec,
      hourlyLimit,
    };
    setSubmitting(true);
    try {
      const res = await api<ScheduleResponse>("/api/campaigns", { method: "POST", body: JSON.stringify(payload) });
      toast.success(`${res.count} email${res.count === 1 ? "" : "s"} scheduled · first send ${formatDateTime(res.firstSendAt)}`);
      router.push("/scheduled");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const sender = data?.senders.find((s) => s.id === senderId);

  return (
    <div className="mx-auto max-w-5xl px-6 py-4">
      <header className="mb-6 flex items-center gap-2">
        <IconButton label="Back" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" />
        </IconButton>
        <h1 className="flex-1 text-base font-semibold text-ink-900">Compose New Email</h1>
        <SendLaterPopover onSchedule={schedule} loading={submitting} disabled={isLoading} />
      </header>

      <div className="max-w-3xl pl-10">
        <FieldRow label="From">
          {isLoading ? (
            <span className="inline-block h-6 w-48 animate-pulse rounded-md bg-ink-100" />
          ) : (
            <div className="flex items-center gap-3">
              <select
                value={senderId}
                onChange={(e) => setSenderId(e.target.value)}
                className="h-7 rounded-md border-0 bg-ink-100 px-2 text-sm text-ink-900 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
              >
                {data?.senders.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.email}
                  </option>
                ))}
              </select>
              {sender && limits && (
                <span className="text-[11px] tabular-nums text-ink-500">
                  {sender.sentThisHour}/{limits.maxPerHourPerSender} sent this hour
                </span>
              )}
            </div>
          )}
        </FieldRow>

        <FieldRow label="To">
          <RecipientsField value={recipients} onChange={setRecipients} max={limits?.maxRecipients ?? 5000} />
        </FieldRow>

        <FieldRow label="Subject">
          <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" maxLength={300} className={inlineInput} />
        </FieldRow>

        <div className="flex flex-wrap items-center gap-6 py-4">
          <label className="flex items-center gap-3 text-sm text-ink-700">
            Delay between 2 emails
            <input
              type="number"
              min={0}
              max={3600}
              value={delaySec}
              onChange={(e) => setDelaySec(Number(e.target.value))}
              className={numberInput}
              aria-describedby="delay-unit"
            />
            <span id="delay-unit" className="-ml-1 text-xs text-ink-500">sec</span>
          </label>
          <label className="flex items-center gap-3 text-sm text-ink-700">
            Hourly Limit
            <input
              type="number"
              min={1}
              max={limits?.maxCampaignHourlyLimit}
              value={hourlyLimit}
              onChange={(e) => setHourlyLimit(Number(e.target.value))}
              className={numberInput}
            />
          </label>
        </div>

        <RichTextEditor ref={editor} />

        {limits && (
          <p className="mt-3 text-xs text-ink-500">
            Sends are spaced at least {limits.minDelayBetweenEmailsMs / 1000}s apart globally; each sender is capped at{" "}
            {limits.maxPerHourPerSender}/hour. Emails over a limit roll into the next hour — none are dropped.
          </p>
        )}
      </div>
    </div>
  );
}
