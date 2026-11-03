"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { Button } from "@/components/ui/Button";
import { Popover } from "@/components/ui/Popover";
import { toLocalInputValue } from "@/lib/format";

interface SendLaterPopoverProps {
  onSchedule: (start: Date) => void;
  loading?: boolean;
  disabled?: boolean;
}

const tomorrowAt = (h: number, m = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(h, m, 0, 0);
  return d;
};

/** "Send Later" button + popover with a date-time picker and quick presets (as in the design). */
export function SendLaterPopover({ onSchedule, loading, disabled }: SendLaterPopoverProps) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");

  const presets = useMemo(
    () => [
      { label: "Now", date: () => new Date() },
      { label: "Tomorrow", date: () => tomorrowAt(9) },
      { label: "Tomorrow, 10:00 AM", date: () => tomorrowAt(10) },
      { label: "Tomorrow, 11:00 AM", date: () => tomorrowAt(11) },
      { label: "Tomorrow, 3:00 PM", date: () => tomorrowAt(15) },
    ],
    []
  );

  const done = () => {
    const start = value ? new Date(value) : null;
    if (!start || Number.isNaN(start.getTime())) return;
    setOpen(false);
    onSchedule(start);
  };

  const past = value ? new Date(value).getTime() < Date.now() - 60_000 : false;

  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      className="w-72 p-4"
      trigger={
        <Button variant="outline" size="sm" loading={loading} disabled={disabled} onClick={() => setOpen((o) => !o)}>
          Send Later
        </Button>
      }
    >
      <h3 className="mb-3 text-sm font-semibold text-ink-900">Send Later</h3>
      <input
        type="datetime-local"
        value={value}
        min={toLocalInputValue(new Date())}
        onChange={(e) => setValue(e.target.value)}
        aria-label="Pick date & time"
        className="h-9 w-full rounded-lg border border-ink-200 px-2 text-sm focus:border-brand-500 focus:outline-none"
      />
      {past && <p className="mt-1 text-[11px] text-amber-600">That time has passed — emails will start right away.</p>}

      <ul className="mt-3 space-y-0.5">
        {presets.map((p) => {
          const v = toLocalInputValue(p.date());
          return (
            <li key={p.label}>
              <button
                type="button"
                onClick={() => setValue(v)}
                className={clsx(
                  "w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-ink-100",
                  value === v ? "bg-brand-50 text-brand-700" : "text-ink-700"
                )}
              >
                {p.label}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button variant="outline" size="sm" onClick={done} disabled={!value}>
          Done
        </Button>
      </div>
    </Popover>
  );
}
