import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const counter = vi.hoisted(() => ({ store: new Map<string, number>() }));

const ytRedisMock = vi.hoisted(() => ({
  readCounter: vi.fn(async (key: string) => counter.store.get(key) ?? 0),
  incrCounter: vi.fn(async (key: string, amount: number) => {
    const next = (counter.store.get(key) ?? 0) + amount;
    counter.store.set(key, next);
    return next;
  }),
  flushUsage: vi.fn(async () => ({ ops: 0, readBytes: 0, writeBytes: 0, hits: 0, misses: 0 })),
}));
vi.mock("@/lib/yt-redis", () => ({ default: ytRedisMock, ytRedis: ytRedisMock, YtRedis: class {} }));

const dbMock = vi.hoisted(() => ({
  today: vi.fn(() => "2026-08-11"),
  recordApiCall: vi.fn(async () => {}),
  recordBandwidth: vi.fn(async () => {}),
}));
vi.mock("@/lib/youtube-db", () => dbMock);

type QuotaModule = typeof import("@/lib/youtube-quota");

/** Fresh-import the module with a clean env + counters so module-level env reads
 * always reflect the test case. */
async function loadQuota(env: Record<string, string> = {}): Promise<QuotaModule> {
  vi.resetModules();
  for (const key of Object.keys(process.env)) {
    if (key.startsWith("YOUTUBE_")) delete process.env[key];
  }
  Object.assign(process.env, env);
  counter.store.clear();
  return await import("@/lib/youtube-quota");
}

describe("single-key YouTube quota", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (key.startsWith("YOUTUBE_")) delete process.env[key];
    }
  });

  it("uses one key with a 100-search daily budget", async () => {
    const quota = await loadQuota({ YOUTUBE_API_KEY: "solo-key" });

    expect(quota.hasYouTubeKey()).toBe(true);
    expect(quota.getYouTubeKey()).toBe("solo-key");
    expect(quota.dailyQuotaLimit()).toBe(10000);
    expect((await quota.getQuotaStatus()).searchBudget).toBe(100);
    expect(await quota.reserveQuota("search")).toBe("solo-key");
    expect(counter.store.get("quota:youtube:search:2026-08-11")).toBe(100);
  });

  it("trims the single configured key", async () => {
    const quota = await loadQuota({ YOUTUBE_API_KEY: "  solo-key  " });

    expect(quota.getYouTubeKey()).toBe("solo-key");
    expect(await quota.reserveQuota("search")).toBe("solo-key");
  });

  it("stops reserving after the key is rejected and charged to its limit", async () => {
    const quota = await loadQuota({ YOUTUBE_API_KEY: "solo-key" });

    await quota.markQuotaExhausted("search");
    expect(await quota.usage("search")).toBe(10000);
    expect(await quota.reserveQuota("search")).toBeNull();
  });

  it("honors a custom daily quota override", async () => {
    const quota = await loadQuota({ YOUTUBE_API_KEY: "solo-key", YOUTUBE_DAILY_QUOTA: "5000" });

    expect(quota.dailyQuotaLimit()).toBe(5000);
    expect((await quota.getQuotaStatus()).searchBudget).toBe(50);
    await quota.markQuotaExhausted("playback");
    expect(await quota.usage("playback")).toBe(5000);
  });

  it("allows the full 100 searches at the default quota", async () => {
    const quota = await loadQuota({ YOUTUBE_API_KEY: "solo-key" });
    for (let i = 0; i < 100; i += 1) {
      expect(await quota.reserveQuota("search")).toBe("solo-key");
    }
    expect(await quota.reserveQuota("search")).toBeNull();
    const status = await quota.getQuotaStatus();
    expect(status.searches).toBe(100);
    expect(status.searchBudget).toBe(100);
    expect(status.searchesRemaining).toBe(0);
  });

  it("keeps general units separate from the legacy internal total", async () => {
    const quota = await loadQuota({ YOUTUBE_API_KEY: "solo-key" });
    await quota.reserveQuota("search");
    await quota.reserveQuota("playback");
    const status = await quota.getQuotaStatus();
    expect(status.generalUnitsUsed).toBe(1);
    expect(status.internalUnitsUsed).toBe(101);
  });

  it("records API calls without a project id", async () => {
    const quota = await loadQuota({ YOUTUBE_API_KEY: "solo-key" });

    await quota.recordUsage("playback", 1, "videos");
    expect(dbMock.recordApiCall).toHaveBeenCalledWith(null, "videos", 1);
  });
});
