"use client";

import { ReactNode, Suspense, useEffect } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { toast } from "sonner";
import { Sidebar } from "@/components/layout/Sidebar";

/** Shows the result of the Slack OAuth redirect (?slack=connected|cancelled|error) once. */
function SlackRedirectToast() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    const s = params.get("slack");
    if (!s) return;
    if (s === "connected") toast.success("Slack connected — rate-limit alerts are on.");
    else if (s === "cancelled") toast.info("Slack connection cancelled.");
    else toast.error("Could not connect Slack. Please try again.");
    router.replace(pathname);
  }, [params, router, pathname]);
  return null;
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      <main className="min-w-0 flex-1 overflow-y-auto">{children}</main>
      <Suspense>
        <SlackRedirectToast />
      </Suspense>
    </div>
  );
}
