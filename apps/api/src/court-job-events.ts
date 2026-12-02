import { CourtJobEventSchema, CourtJobEventOutcomeSchema } from "../../../packages/contracts/src/index";
import type { z } from "zod";

type Event = z.infer<typeof CourtJobEventSchema>;
type Metadata = Pick<Event, "job" | "trigger" | "environment" | "method">;
type Summary = Partial<Event["response"]>;

export function courtJobSample(tribunal: string | null, date: string | null, movementCode: string | null = null) {
  return {
    tribunal: tribunal && /^[A-Z0-9]{2,12}$/.test(tribunal) ? tribunal : null,
    date: date && /^(?:\d{4}-\d{2}-\d{2})(?:T[0-9:.-]+Z)?$/.test(date) ? date : null,
    movementCode: movementCode && /^\d{1,12}$/.test(movementCode) ? movementCode : null,
  };
}

export async function recentCourtJobEvents(db: D1Database, tenantId: string): Promise<Event[]> {
  const cutoff = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const rows = await db.prepare(`SELECT event_json FROM court_job_events
    WHERE tenant_id = ?1 AND started_at >= ?2 ORDER BY started_at DESC, event_id DESC LIMIT 50`)
    .bind(tenantId, cutoff).all<{ event_json: string }>();
  return rows.results.map((row) => CourtJobEventSchema.parse(JSON.parse(row.event_json)));
}

export async function monitorCourtJob<T>(
  db: D1Database, tenantId: string, metadata: Metadata, fetcher: typeof fetch,
  work: (monitoredFetch: typeof fetch) => Promise<T>, summarize: (value: T) => Summary,
): Promise<T> {
  const started = Date.now();
  let endpoint: string | null = null;
  let httpStatus: number | null = null;
  let transportFailure: "timeout" | "network_error" | null = null;
  let outcome: Event["outcome"] = "source_unavailable";
  let summary: Summary = {};
  const monitoredFetch: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    endpoint = url.origin + url.pathname;
    try {
      const result = await fetcher(input, init);
      httpStatus = result.status;
      return result;
    } catch (error) {
      transportFailure = (error instanceof Error && error.name === "TimeoutError") || init?.signal?.aborted
        ? "timeout" : "network_error";
      throw error;
    }
  };
  try {
    const result = await work(monitoredFetch);
    summary = summarize(result);
    outcome = summary.accepted ? "ok" : "empty";
    return result;
  } catch (error) {
    if (error && typeof error === "object") {
      if ("code" in error) {
        const parsed = CourtJobEventOutcomeSchema.safeParse(error.code);
        if (parsed.success && parsed.data !== "ok" && parsed.data !== "empty") outcome = parsed.data;
      }
      if ("retryAfterSeconds" in error && typeof error.retryAfterSeconds === "number") {
        summary.retryAfterSeconds = Math.ceil(error.retryAfterSeconds);
      }
    }
    throw error;
  } finally {
    try {
      const event = CourtJobEventSchema.parse({
        ...metadata,
        id: crypto.randomUUID(),
        startedAt: new Date(started).toISOString(),
        durationMs: Math.max(0, Date.now() - started),
        endpoint, httpStatus, outcome: transportFailure ?? outcome,
        response: { received: null, accepted: null, omitted: null, reportedTotal: null, retryAfterSeconds: null, ...summary },
      });
      const cutoff = new Date(started - 14 * 86_400_000).toISOString();
      await db.batch([
        db.prepare(`INSERT INTO court_job_events (tenant_id, event_id, job, started_at, event_json)
          VALUES (?1, ?2, ?3, ?4, ?5)`).bind(tenantId, event.id, event.job, event.startedAt, JSON.stringify(event)),
        db.prepare("DELETE FROM court_job_events WHERE tenant_id = ?1 AND started_at < ?2").bind(tenantId, cutoff),
      ]);
    } catch {
      console.warn("court_job_event_unavailable");
    }
  }
}
