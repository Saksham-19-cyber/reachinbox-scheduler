"use client";

import useSWR, { SWRConfiguration } from "swr";
import { signOut, useSession } from "next-auth/react";
import { useCallback } from "react";
import { ApiError, apiFetch } from "@/lib/api";

const fetchWithToken = async <T,>([path, token]: [string, string]) => {
  try {
    return await apiFetch<T>(path, token);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) void signOut({ callbackUrl: "/login" });
    throw err;
  }
};

/** SWR wrapper that attaches the backend session token and logs out on 401. */
export function useApi<T>(path: string | null, config?: SWRConfiguration<T, ApiError>) {
  const { data: session, status } = useSession();
  const token = session?.backendToken;
  const key: [string, string] | null = path && token ? [path, token] : null;

  const swr = useSWR<T, ApiError>(key, fetchWithToken<T>, { revalidateOnFocus: true, ...config });
  // Treat "session still loading" as loading so empty states don't flash.
  return { ...swr, isLoading: status === "loading" || swr.isLoading };
}

/** Imperative calls (POST / DELETE) with the session token. */
export function useApiClient() {
  const { data: session } = useSession();
  const token = session?.backendToken;
  return useCallback(<T,>(path: string, init?: RequestInit) => apiFetch<T>(path, token, init), [token]);
}
