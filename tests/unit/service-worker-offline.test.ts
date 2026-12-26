import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { CACHE_VERSION } from "../../scripts/game-asset-versions.mjs";

type Listener = (event: any) => void;

function loadSw(options?: {
  fetchImpl?: (request: any) => Promise<any>;
  matchImpl?: (request: any) => Promise<any>;
  putImpl?: (request: any, response: any) => Promise<any>;
  openImpl?: (name: string) => Promise<any>;
}) {
  const code = readFileSync(resolve(__dirname, "../../public/sw.js"), "utf-8");

  const listeners: Record<string, Listener[]> = {};
  const self = {
    location: { origin: "http://localhost" },
    addEventListener: (type: string, fn: Listener) => {
      (listeners[type] ||= []).push(fn);
    },
    skipWaiting: vi.fn(),
    clients: {
      claim: vi.fn().mockResolvedValue(undefined),
      matchAll: vi.fn().mockResolvedValue([]),
    },
  };

  const cache = {
    match: vi.fn(),
    put: options?.putImpl ?? vi.fn().mockResolvedValue(undefined),
    add: vi.fn().mockResolvedValue(undefined),
  };

  const caches = {
    open:
      options?.openImpl ??
      vi.fn().mockResolvedValue({
        ...cache,
        put: options?.putImpl ?? vi.fn().mockResolvedValue(undefined),
        match: options?.matchImpl ?? vi.fn().mockResolvedValue(undefined),
      }),
    match: options?.matchImpl ?? vi.fn().mockResolvedValue(undefined),
    keys: vi.fn().mockResolvedValue([]),
    delete: vi.fn().mockResolvedValue(true),
  };

  const fetchFn =
    options?.fetchImpl ?? vi.fn().mockRejectedValue(new Error("offline"));
  const consoleObj = { warn: vi.fn(), log: vi.fn(), error: vi.fn() };

  const run = new Function("self", "caches", "fetch", "console", code);
  run(self, caches, fetchFn, consoleObj);

  function dispatchFetch(request: any) {
    let answer: Promise<any> | undefined;
    const event = {
      request,
      respondWith: (p: Promise<any>) => {
        answer = p;
      },
    };
    for (const listener of listeners["fetch"] || []) {
      listener(event);
    }
    return answer as Promise<any>;
  }

  return { self, caches, fetch: fetchFn, console: consoleObj, dispatchFetch };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("service worker offline (networkFirst)", () => {
  it("offline with a saved page returns the saved copy", async () => {
    const saved = { status: 200, body: "cached-page" };
    const matchImpl = vi.fn().mockResolvedValue(saved);
    const fetchImpl = vi.fn().mockRejectedValue(new Error("offline"));
    const { dispatchFetch } = loadSw({ fetchImpl, matchImpl });

    const answer = dispatchFetch({
      url: "http://localhost/play/krakens-wake/",
      destination: "document",
    });

    await expect(answer).resolves.toBe(saved);
    expect(matchImpl).toHaveBeenCalled();
  });

  it("offline without a saved copy rejects with the original network error", async () => {
    const networkError = new Error("offline");
    const matchImpl = vi.fn().mockResolvedValue(undefined);
    const fetchImpl = vi.fn().mockRejectedValue(networkError);
    const { dispatchFetch } = loadSw({ fetchImpl, matchImpl });

    const answer = dispatchFetch({
      url: "http://localhost/play/krakens-wake/",
      destination: "document",
    });

    await expect(answer).rejects.toBe(networkError);
    await expect(answer).rejects.not.toBeUndefined();
  });

  it("online with a good answer returns it and saves it", async () => {
    const response = {
      status: 200,
      clone: vi.fn(function (this: any) {
        return { cloned: true, status: this.status };
      }),
    };
    const putImpl = vi.fn().mockResolvedValue(undefined);
    const openImpl = vi.fn().mockResolvedValue({ put: putImpl });
    const fetchImpl = vi.fn().mockResolvedValue(response);
    const matchImpl = vi.fn().mockResolvedValue(undefined);
    const { dispatchFetch } = loadSw({
      fetchImpl,
      matchImpl,
      putImpl,
      openImpl,
    });

    const request = {
      url: "http://localhost/play/krakens-wake/",
      destination: "document",
    };
    const answer = dispatchFetch(request);

    await expect(answer).resolves.toBe(response);
    await flush();
    await flush();

    expect(openImpl).toHaveBeenCalledWith(CACHE_VERSION);
    expect(response.clone).toHaveBeenCalledTimes(1);
    expect(putImpl).toHaveBeenCalledTimes(1);
    expect(putImpl.mock.calls[0][0]).toBe(request);
    expect(putImpl.mock.calls[0][1]).toEqual({ cloned: true, status: 200 });
  });

  it("online with a 500 returns the 500 response (not the saved copy)", async () => {
    const response = { status: 500, clone: vi.fn() };
    const saved = { status: 200, body: "stale-but-saved" };
    const fetchImpl = vi.fn().mockResolvedValue(response);
    const matchImpl = vi.fn().mockResolvedValue(saved);
    const putImpl = vi.fn().mockResolvedValue(undefined);
    const openImpl = vi.fn().mockResolvedValue({ put: putImpl });
    const { dispatchFetch } = loadSw({
      fetchImpl,
      matchImpl,
      putImpl,
      openImpl,
    });

    const answer = dispatchFetch({
      url: "http://localhost/play/krakens-wake/",
      destination: "document",
    });

    await expect(answer).resolves.toBe(response);
    await flush();

    // No save for a non-200 response, and no cache fallback used.
    expect(putImpl).not.toHaveBeenCalled();
    expect(matchImpl).not.toHaveBeenCalled();
  });

  it("an answer that can't be saved is still returned with no unhandled rejection", async () => {
    const response = {
      status: 200,
      clone: vi.fn(() => ({ cloned: true })),
    };
    const fetchImpl = vi.fn().mockResolvedValue(response);
    const putImpl = vi.fn().mockRejectedValue(new Error("quota exceeded"));
    const openImpl = vi.fn().mockResolvedValue({ put: putImpl });
    const unhandled: any[] = [];
    const onUnhandled = (reason: any) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    try {
      const { dispatchFetch } = loadSw({ fetchImpl, putImpl, openImpl });

      const answer = dispatchFetch({
        url: "http://localhost/play/krakens-wake/",
        destination: "document",
      });

      await expect(answer).resolves.toBe(response);
      await flush();
      await flush();
      await flush();

      expect(putImpl).toHaveBeenCalledTimes(1);
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});
