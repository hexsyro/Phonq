import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ pruneStaleSongs: vi.fn(async () => 3 as number | null) }));
vi.mock("@/lib/youtube-db", () => mocks);

import { GET } from "@/app/api/cron/prune-youtube/route";

const SECRET = "test-cron-secret";
const request = (authorization?: string) =>
  new Request("http://localhost/api/cron/prune-youtube", {
    headers: authorization ? { Authorization: authorization } : {},
  });

describe("GET /api/cron/prune-youtube", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = SECRET;
  });

  afterEach(() => {
    delete process.env.CRON_SECRET;
  });

  it("rejects requests without the cron secret", async () => {
    const res = await GET(request());
    expect(res.status).toBe(401);
    expect(mocks.pruneStaleSongs).not.toHaveBeenCalled();
  });

  it("prunes and reports the deleted count", async () => {
    const res = await GET(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ pruned: 3 });
    expect(mocks.pruneStaleSongs).toHaveBeenCalledWith(30, 30, false);
  });

  it("reports a failed prune", async () => {
    mocks.pruneStaleSongs.mockResolvedValueOnce(null);
    const res = await GET(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(500);
  });
});
