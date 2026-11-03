"use client";

import { useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { ChevronDown, LogOut } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Popover } from "@/components/ui/Popover";

/** Header user card: avatar, name, email + logout (per the design it lives at the top of the sidebar). */
export function UserMenu() {
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const user = session?.user;
  if (!user) return <div className="h-12 animate-pulse rounded-lg bg-ink-100" />;

  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      align="left"
      className="w-full min-w-[200px]"
      trigger={
        <button
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center gap-2.5 rounded-lg bg-ink-50 p-2 text-left hover:bg-ink-100"
        >
          <Avatar name={user.name ?? "User"} src={user.image} size={32} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-ink-900">{user.name}</span>
            <span className="block truncate text-xs text-ink-500">{user.email}</span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-ink-400" />
        </button>
      }
    >
      <button
        onClick={() => signOut({ callbackUrl: "/login" })}
        className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-red-600 hover:bg-red-50"
      >
        <LogOut className="h-4 w-4" /> Logout
      </button>
    </Popover>
  );
}
