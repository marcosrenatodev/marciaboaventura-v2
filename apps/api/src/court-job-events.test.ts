import { describe, expect, it, vi } from "vitest";
import { courtJobSample, monitorCourtJob } from "./court-job-events";

const metadata = { job: "djen_oab", trigger: "manual", environment: "fixture", method: "GET" } as const;
const url = new URL("https://example.test/api/v1/comunicacao?numeroOab=999999");

function fakeDatabase() {
  const writes: unknown[][] = [];
  const db = {
    prepare: () => ({
      bind(...values: unknown[]) { writes.push(values); return {}; },
    }),
    batch: vi.fn().mockResolvedValue([]),
  } as unknown as D1Database;
  const event = () => JSON.parse(String(writes[0]?.[4]));
  return { db, event };
}

describe("monitorCourtJob", () => {
  it("records the HTTP response and an allowlisted summary for the tenant", async () => {
    const { db, event } = fakeDatabase();
    const fetcher: typeof fetch = async () => new Response("raw-protected-content", { status: 200 });
    const result = await monitorCourtJob(db, "tenant-test", metadata, fetcher,
      async (send) => (await send(url, { headers: { Authorization: "private-example" } })).text(),
      () => ({ accepted: 1, sample: [courtJobSample("TJPR", "2099-11-28", "100")] }));
    expect(result).toBe("raw-protected-content");
    expect(event()).toMatchObject({
      endpoint: "https://example.test/api/v1/comunicacao", httpStatus: 200, outcome: "ok",
      response: { accepted: 1, sample: [{ tribunal: "TJPR", date: "2099-11-28", movementCode: "100" }] },
    });
    expect(JSON.stringify(event())).not.toMatch(/999999|private-example|raw-protected-content/);
  });

  it("distinguishes a timeout without hiding the original provider failure", async () => {
    const { db, event } = fakeDatabase();
    const fetcher: typeof fetch = async () => { throw new DOMException("private transport details", "TimeoutError"); };
    await expect(monitorCourtJob(db, "tenant-test", metadata, fetcher, async (send) => {
      try { return await send(url); } catch { throw Object.assign(new Error("Provider failed"), { code: "source_unavailable" }); }
    }, () => ({}))).rejects.toThrow("Provider failed");
    expect(event()).toMatchObject({ httpStatus: null, outcome: "timeout" });
    expect(JSON.stringify(event())).not.toContain("private transport details");
  });
});
