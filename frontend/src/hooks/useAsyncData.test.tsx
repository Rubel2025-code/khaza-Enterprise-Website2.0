import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useAsyncData } from "./useAsyncData";

afterEach(cleanup);

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useAsyncData", () => {
  it("goes from loading to success", async () => {
    const { result } = renderHook(() => useAsyncData(async () => "hello", "k"));
    expect(result.current.status).toBe("loading");
    expect(result.current.data).toBeUndefined();
    await waitFor(() => expect(result.current.status).toBe("success"));
    expect(result.current.data).toBe("hello");
    expect(result.current.isFetching).toBe(false);
  });

  it("reports a failure with the error", async () => {
    const boom = new Error("boom");
    const { result } = renderHook(() => useAsyncData(async () => Promise.reject(boom), "k"));
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error).toBe(boom);
    expect(result.current.data).toBeUndefined();
  });

  it("keeps the previous data on screen while a new key loads", async () => {
    const second = deferred<string>();
    const loaders: Record<string, () => Promise<string>> = { a: async () => "A", b: () => second.promise };
    const { result, rerender } = renderHook(({ k }) => useAsyncData(() => loaders[k](), k), { initialProps: { k: "a" } });
    await waitFor(() => expect(result.current.data).toBe("A"));

    rerender({ k: "b" });
    expect(result.current.status).toBe("loading");
    expect(result.current.isFetching).toBe(true);
    expect(result.current.data).toBe("A"); // no flash of an empty list

    await act(async () => second.resolve("B"));
    await waitFor(() => expect(result.current.data).toBe("B"));
    expect(result.current.isFetching).toBe(false);
  });

  it("never lets a slow old answer overwrite a newer one, and cancels the old request", async () => {
    const slow = deferred<string>();
    const signals: Record<string, AbortSignal> = {};
    const loaders: Record<string, (signal: AbortSignal) => Promise<string>> = {
      a: (signal) => {
        signals.a = signal;
        return slow.promise;
      },
      b: async () => "B",
    };
    const { result, rerender } = renderHook(({ k }) => useAsyncData((signal) => loaders[k](signal), k), { initialProps: { k: "a" } });
    rerender({ k: "b" });
    await waitFor(() => expect(result.current.data).toBe("B"));
    expect(signals.a.aborted).toBe(true);

    await act(async () => slow.resolve("A (late)"));
    expect(result.current.data).toBe("B");
  });

  it("reload() runs the current request again", async () => {
    const loader = vi.fn().mockRejectedValueOnce(new Error("first try fails")).mockResolvedValueOnce("second try works");
    const { result } = renderHook(() => useAsyncData(() => loader(), "k"));
    await waitFor(() => expect(result.current.status).toBe("error"));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.status).toBe("success"));
    expect(result.current.data).toBe("second try works");
    expect(loader).toHaveBeenCalledTimes(2);
  });
});
