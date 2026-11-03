"use client";

import { ChangeEvent, KeyboardEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { Upload, X } from "lucide-react";
import { extractEmails, isEmail } from "@/lib/parseLeads";

interface RecipientsFieldProps {
  value: string[];
  onChange: (emails: string[]) => void;
  max: number;
}

const VISIBLE_CHIPS = 3;

/** Chips for recipients + "Upload List" (CSV/TXT). Typing an address and pressing Enter/comma also adds it. */
export function RecipientsField({ value, onChange, max }: RecipientsFieldProps) {
  const [draft, setDraft] = useState("");
  const [expanded, setExpanded] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const merge = (incoming: string[]) => {
    const merged = [...new Set([...value, ...incoming.map((e) => e.toLowerCase())])];
    if (merged.length > max) {
      toast.error(`Max ${max} recipients per campaign — kept the first ${max}.`);
      return onChange(merged.slice(0, max));
    }
    onChange(merged);
  };

  const commitDraft = () => {
    const parts = draft.split(/[\s,;]+/).filter(Boolean);
    if (!parts.length) return;
    const valid = parts.filter(isEmail);
    if (valid.length < parts.length) toast.error("Some addresses were not valid and were skipped.");
    merge(valid);
    setDraft("");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (["Enter", ",", "Tab"].includes(e.key) && draft.trim()) {
      e.preventDefault();
      commitDraft();
    } else if (e.key === "Backspace" && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast.error("File is larger than 5 MB.");
    const emails = extractEmails(await file.text());
    if (!emails.length) return toast.error(`No email addresses found in ${file.name}.`);
    merge(emails);
    toast.success(`${emails.length} email address${emails.length === 1 ? "" : "es"} detected in ${file.name}`);
  };

  const shown = expanded ? value : value.slice(0, VISIBLE_CHIPS);
  const hidden = value.length - shown.length;

  return (
    <div className="flex items-start gap-3">
      <div className="flex min-h-[28px] flex-1 flex-wrap items-center gap-1.5">
        {shown.map((email) => (
          <span key={email} className="inline-flex items-center gap-1 rounded-full border border-brand-500 bg-brand-50 px-2 py-0.5 text-xs text-ink-900">
            {email}
            <button type="button" aria-label={`Remove ${email}`} onClick={() => onChange(value.filter((v) => v !== email))} className="text-ink-500 hover:text-ink-900">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        {hidden > 0 && (
          <button type="button" onClick={() => setExpanded(true)} className="rounded-full border border-brand-500 px-2 py-0.5 text-xs font-medium text-brand-700">
            +{hidden}
          </button>
        )}
        {expanded && value.length > VISIBLE_CHIPS && (
          <button type="button" onClick={() => setExpanded(false)} className="text-xs text-ink-500 hover:underline">
            Show less
          </button>
        )}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={commitDraft}
          placeholder={value.length ? "" : "recipient@example.com"}
          className="min-w-[160px] flex-1 bg-transparent text-sm placeholder:text-ink-400 focus:outline-none"
        />
      </div>
      <div className="flex shrink-0 flex-col items-end">
        <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
          <Upload className="h-3.5 w-3.5" /> Upload List
        </button>
        {value.length > 0 && <span className="mt-0.5 text-[11px] tabular-nums text-ink-500">{value.length} emails detected</span>}
        <input ref={fileRef} type="file" accept=".csv,.txt,text/csv,text/plain" hidden onChange={onFile} />
      </div>
    </div>
  );
}
