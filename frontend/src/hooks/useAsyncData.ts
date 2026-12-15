import { useCallback, useEffect, useRef, useState } from "react";

export type AsyncStatus = "loading" | "success" | "error";

interface Settled<T> {
  id: string;
  data?: T;
  error?: unknown;
}

export interface AsyncData<T> {
  /** Status of the request for the CURRENT key. */
  status: AsyncStatus;
  /** Last successful result. Kept while a newer request loads, so a list never flashes empty. */
  data: T | undefined;
  error: unknown;
  /** True while the request for the current key is still running. */
  isFetching: boolean;
  /** Run the current request again (e.g. a "Try again" button). */
  reload: () => void;
}

/**
 * Loads data when `key` changes and cancels the previous request, so a slow old answer can never
 * overwrite a newer one. `loader` may be a fresh function every render; only `key` decides when to reload.
 */
export function useAsyncData<T>(loader: (signal: AbortSignal) => Promise<T>, key: string): AsyncData<T> {
  const loaderRef = useRef(loader);
  useEffect(() => {
    loaderRef.current = loader; // declared before the fetch effect, so it is current when that one runs
  });

  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const requestId = `${key}#${attempt}`;

  useEffect(() => {
    const controller = new AbortController();
    loaderRef.current(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setSettled({ id: requestId, data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setSettled({ id: requestId, error: error ?? new Error("Request failed") });
      },
    );
    return () => controller.abort();
  }, [requestId]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const current = settled !== null && settled.id === requestId ? settled : null;
  const status: AsyncStatus = current === null ? "loading" : current.error !== undefined ? "error" : "success";
  return {
    status,
    data: settled?.data,
    error: current?.error,
    isFetching: current === null,
    reload,
  };
}
