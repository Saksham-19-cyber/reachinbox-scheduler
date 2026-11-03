"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Clock, RotateCw, Search, Send, SlidersHorizontal } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import type { EmailListItem, ListType, Paginated } from "@/lib/types";
import { Input } from "@/components/ui/Input";
import { IconButton } from "@/components/ui/IconButton";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { EmailRow, EmailRowSkeleton } from "./EmailRow";

const PAGE_SIZE = 25;

const copy: Record<ListType, { title: string; empty: string; icon: React.ReactNode }> = {
  scheduled: {
    title: "No scheduled emails",
    empty: "Emails you schedule will wait here until they're sent.",
    icon: <Clock className="h-5 w-5" />,
  },
  sent: {
    title: "No sent emails yet",
    empty: "Once scheduled emails go out, they'll show up here with their delivery status.",
    icon: <Send className="h-5 w-5" />,
  },
};

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Scheduled and Sent tabs share this component; only `type` differs. */
export function EmailList({ type }: { type: ListType }) {
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const q = useDebounced(query.trim());

  useEffect(() => setPage(1), [q]);

  const params = new URLSearchParams({ type, page: String(page), pageSize: String(PAGE_SIZE) });
  if (q) params.set("q", q);

  const { data, error, isLoading, isValidating, mutate } = useApi<Paginated<EmailListItem>>(`/api/emails?${params}`, {
    refreshInterval: 5000, // live view of the queue draining
    keepPreviousData: true,
  });

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const from = data && data.total ? (page - 1) * PAGE_SIZE + 1 : 0;
  const to = data ? Math.min(page * PAGE_SIZE, data.total) : 0;

  return (
    <div className="flex h-full flex-col">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-ink-100 bg-white px-5 py-3">
        <div className="flex-1">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by recipient, subject or content"
            icon={<Search className="h-4 w-4" />}
            className="!h-9 !rounded-full"
          />
        </div>
        <IconButton label="Filter">
          <SlidersHorizontal className="h-4 w-4" />
        </IconButton>
        <IconButton label="Refresh" onClick={() => mutate()} disabled={isValidating}>
          <RotateCw className={isValidating ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
        </IconButton>
      </div>

      <div className="flex-1">
        {isLoading && !data ? (
          Array.from({ length: 8 }, (_, i) => <EmailRowSkeleton key={i} />)
        ) : error && !data ? (
          <EmptyState
            icon={<RotateCw className="h-5 w-5" />}
            title="Couldn't load emails"
            description={error.message}
            action={<Button variant="outline" size="sm" onClick={() => mutate()}>Try again</Button>}
          />
        ) : !data?.items.length ? (
          q ? (
            <EmptyState icon={<Search className="h-5 w-5" />} title={`No results for “${q}”`} description="Try a different email, subject or keyword." />
          ) : (
            <EmptyState
              icon={copy[type].icon}
              title={copy[type].title}
              description={copy[type].empty}
              action={
                <Link href="/compose">
                  <Button variant="outline" size="sm">Compose New Email</Button>
                </Link>
              }
            />
          )
        ) : (
          data.items.map((email) => <EmailRow key={email.id} email={email} type={type} />)
        )}
      </div>

      {data && data.total > PAGE_SIZE && (
        <div className="flex items-center justify-end gap-2 border-t border-ink-100 px-5 py-2 text-xs text-ink-500">
          <span className="tabular-nums">
            {from}–{to} of {data.total}
          </span>
          <IconButton label="Previous page" onClick={() => setPage((p) => p - 1)} disabled={page <= 1}>
            <ChevronLeft className="h-4 w-4" />
          </IconButton>
          <IconButton label="Next page" onClick={() => setPage((p) => p + 1)} disabled={page >= totalPages}>
            <ChevronRight className="h-4 w-4" />
          </IconButton>
        </div>
      )}
    </div>
  );
}
