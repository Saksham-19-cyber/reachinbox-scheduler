"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Bell, Slack } from "lucide-react";
import { useApi, useApiClient } from "@/hooks/useApi";
import type { SlackStatus } from "@/lib/types";
import { Button } from "@/components/ui/Button";

/** "Connect Slack" card: real OAuth install flow, test message, disconnect. */
export function SlackConnect() {
  const { data, isLoading, mutate } = useApi<SlackStatus>("/api/slack/status");
  const api = useApiClient();
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const connect = () =>
    run(async () => {
      const { url } = await api<{ url: string }>("/api/slack/install-url", { method: "POST" });
      window.location.href = url;
    });

  const disconnect = () =>
    run(async () => {
      await api("/api/slack", { method: "DELETE" });
      await mutate();
      toast.success("Slack disconnected");
    });

  const test = () =>
    run(async () => {
      await api("/api/slack/test", { method: "POST" });
      toast.success("Test message sent to Slack");
    });

  if (isLoading) return <div className="h-24 animate-pulse rounded-xl bg-ink-100" />;

  return (
    <div className="rounded-xl border border-ink-200 p-3">
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink-900">
        <Slack className="h-4 w-4" /> Slack alerts
      </div>
      {data?.connected ? (
        <>
          <p className="mb-3 text-xs text-ink-500">
            Rate-limit alerts go to <span className="font-medium text-ink-700">{data.channel}</span> in {data.teamName}.
          </p>
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={test} disabled={busy}>
              <Bell className="h-3.5 w-3.5" /> Test
            </Button>
            <Button size="sm" variant="danger" onClick={disconnect} disabled={busy}>
              Disconnect
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="mb-3 text-xs text-ink-500">Get notified when a sender hits its hourly limit.</p>
          <Button size="sm" variant="outline" fullWidth onClick={connect} loading={busy} disabled={data?.configured === false}>
            Connect Slack
          </Button>
          {data?.configured === false && (
            <p className="mt-2 text-[11px] text-amber-600">Slack app credentials missing on the server.</p>
          )}
        </>
      )}
    </div>
  );
}
