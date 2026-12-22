import { z } from "zod";

interface CalendarBindings {
  DB: D1Database;
  GOOGLE_CALENDAR_CLIENT_ID?: string;
  GOOGLE_CALENDAR_CLIENT_SECRET?: string;
  WEB_ORIGIN?: string;
  AUTH_BASE_URL?: string;
}

interface CalendarActor {
  tenantId: string;
  userId: string;
  sessionId?: string;
}

const scope = "https://www.googleapis.com/auth/calendar.events.owned";
const base = "/api/google-calendar";
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const tokenReply = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().optional(),
});
const subjectReply = z.object({ sub: z.string().min(1), email: z.string().email() });

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function digest(value: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

function identity(actor: CalendarActor) {
  return JSON.stringify([actor.tenantId, actor.userId]);
}

async function seal(key: CryptoKey, context: string, value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encoder.encode(context) }, key, encoder.encode(value));
  return JSON.stringify([Array.from(iv), Array.from(new Uint8Array(data))]);
}

async function open(key: CryptoKey, context: string, value: string) {
  const [iv, data] = z.tuple([z.array(z.number()).length(12), z.array(z.number())]).parse(JSON.parse(value));
  return decoder.decode(await crypto.subtle.decrypt({
    name: "AES-GCM", iv: Uint8Array.from(iv), additionalData: encoder.encode(context),
  }, key, Uint8Array.from(data)));
}

async function googleToken(clientId: string, secret: string, fields: Record<string, string>) {
  const result = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: clientId, client_secret: secret, ...fields }),
    redirect: "error",
    signal: AbortSignal.timeout(8_000),
  });
  if (!result.ok) throw new Error("google_token_unavailable");
  return tokenReply.parse(await result.json());
}

const eventTarget = z.object({ kind: z.enum(["task", "appointment"]), id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/) }).strict();
type EventDate = { date: string } | { dateTime: string; timeZone: string };

function taskDates(date: string, time: string | null): { start: EventDate; end: EventDate } {
  const instant = new Date(date + "T" + (time || "00:00") + ":00Z");
  instant.setUTCMinutes(instant.getUTCMinutes() + (time ? 30 : 1440));
  if (!time) return { start: { date }, end: { date: instant.toISOString().slice(0, 10) } };
  const zone = "America/Sao_Paulo";
  return {
    start: { dateTime: date + "T" + time + ":00", timeZone: zone },
    end: { dateTime: instant.toISOString().slice(0, 19), timeZone: zone },
  };
}

async function readOfficeEvent(env: CalendarBindings, actor: CalendarActor, target: z.infer<typeof eventTarget>) {
  if (target.kind === "task") {
    const row = await env.DB.prepare("SELECT title, scheduled_on, task_time FROM tasks WHERE tenant_id = ?1 AND task_id = ?2 AND deleted_at IS NULL AND status != 'cancelled'")
      .bind(actor.tenantId, target.id).first<{ title: string; scheduled_on: string | null; task_time: string | null }>();
    return row?.scheduled_on ? { summary: row.title, ...taskDates(row.scheduled_on, row.task_time) } : null;
  }
  const row = await env.DB.prepare("SELECT title, starts_at, ends_at, timezone FROM appointments WHERE tenant_id = ?1 AND appointment_id = ?2 AND deleted_at IS NULL AND status = 'scheduled'")
    .bind(actor.tenantId, target.id).first<{ title: string; starts_at: string; ends_at: string; timezone: string }>();
  return row ? {
    summary: row.title,
    start: { dateTime: row.starts_at, timeZone: row.timezone },
    end: { dateTime: row.ends_at, timeZone: row.timezone },
  } : null;
}

export async function handleGoogleCalendar(request: Request, env: CalendarBindings, actor: CalendarActor, key: CryptoKey | null) {
  const url = new URL(request.url);
  const clientId = env.GOOGLE_CALENDAR_CLIENT_ID?.trim();
  const secret = env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim();
  const origin = env.WEB_ORIGIN ? new URL(env.WEB_ORIGIN).origin : "";
  const apiOrigin = env.AUTH_BASE_URL ? new URL(env.AUTH_BASE_URL).origin : origin;
  const configured = Boolean(clientId && secret && origin && key);
  const redirectTo = (status: string) => new Response(null, {
    status: 303,
    headers: { Location: origin + "/configuracoes?section=google-calendar&calendar=" + status, "Cache-Control": "no-store" },
  });
  const fail = (error: string, status: number) => Response.json({ error }, { status });
  if (!actor.sessionId && url.pathname !== base + "/events") return fail("interactive_session_required", 401);
  const connection = () => env.DB.prepare("SELECT google_subject, email, encrypted_refresh_token FROM google_calendar_connections WHERE tenant_id = ?1 AND user_id = ?2")
    .bind(actor.tenantId, actor.userId).first<{ google_subject: string; email: string; encrypted_refresh_token: string }>();
  const tokenContext = "calendar-token:" + identity(actor);
  if (url.pathname === base && request.method === "GET") {
    return Response.json({ configured, email: configured ? (await connection())?.email ?? null : null });
  }
  if (!clientId || !secret || !key || !origin) return fail("google_calendar_not_configured", 503);
  const callback = apiOrigin + base + "/callback";
  if (request.method === "POST") {
    const requestOrigin = request.headers.get("Origin");
    if (requestOrigin && requestOrigin !== origin) return fail("invalid_origin", 403);
    if (request.headers.get("Content-Type")?.split(";")[0]?.trim() !== "application/json") {
      return fail("json_body_required", 415);
    }
  }

  if (url.pathname === base + "/connect" && request.method === "POST") {
    if (!actor.sessionId) return fail("interactive_session_required", 401);
    const state = encode(crypto.getRandomValues(new Uint8Array(32)));
    const hash = encode(await digest(state));
    const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));
    const now = new Date().toISOString();
    const expiry = new Date(Date.now() + 10 * 60_000).toISOString();
    const sealed = await seal(key, "calendar-state:" + hash + identity(actor), verifier);
    const result = await env.DB.batch([
      env.DB.prepare("DELETE FROM google_calendar_oauth_requests WHERE expires_at <= ?1 OR (tenant_id = ?2 AND user_id = ?3)")
        .bind(now, actor.tenantId, actor.userId),
      env.DB.prepare("INSERT INTO google_calendar_oauth_requests VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
        .bind(hash, actor.tenantId, actor.userId, actor.sessionId, sealed, expiry),
    ]);
    if (!result[1]?.success) return fail("google_calendar_connection_unavailable", 503);
    const params = new URLSearchParams({
      client_id: clientId, redirect_uri: callback, response_type: "code", scope: "openid email " + scope,
      state, code_challenge: encode(await digest(verifier)), code_challenge_method: "S256",
      access_type: "offline", prompt: "consent select_account",
    });
    return Response.json({ authorizationUrl: "https://accounts.google.com/o/oauth2/v2/auth?" + params });
  }
  if (url.pathname === base + "/callback" && request.method === "GET") {
    if (!actor.sessionId) return redirectTo("failed");
    const state = url.searchParams.get("state") ?? "";
    if (!/^[A-Za-z0-9_-]{43}$/.test(state)) return redirectTo("failed");
    const hash = encode(await digest(state));
    const pending = await env.DB.prepare(`DELETE FROM google_calendar_oauth_requests
      WHERE state_hash = ?1 AND tenant_id = ?2 AND user_id = ?3 AND session_id = ?4 AND expires_at > ?5 RETURNING verifier`)
      .bind(hash, actor.tenantId, actor.userId, actor.sessionId, new Date().toISOString()).first<{ verifier: string }>();
    const code = url.searchParams.get("code");
    if (!pending || !code || code.length > 2048 || url.searchParams.has("error")) return redirectTo("failed");
    try {
      const verifier = await open(key, "calendar-state:" + hash + identity(actor), pending.verifier);
      const token = await googleToken(clientId, secret, { grant_type: "authorization_code", code, redirect_uri: callback, code_verifier: verifier });
      if (!token.refresh_token || !token.scope?.split(" ").includes(scope)) return redirectTo("failed");
      const who = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { Authorization: "Bearer " + token.access_token }, redirect: "error", signal: AbortSignal.timeout(8_000),
      });
      if (!who.ok) return redirectTo("failed");
      const account = subjectReply.parse(await who.json());
      await env.DB.prepare(`INSERT INTO google_calendar_connections VALUES (?1, ?2, ?3, ?4, ?5)
        ON CONFLICT (tenant_id, user_id) DO UPDATE SET google_subject = excluded.google_subject, email = excluded.email,
        encrypted_refresh_token = excluded.encrypted_refresh_token`)
        .bind(actor.tenantId, actor.userId, account.sub, account.email, await seal(key, tokenContext, token.refresh_token)).run();
      return redirectTo("connected");
    } catch { return redirectTo("failed"); }
  }
  if (url.pathname === base + "/disconnect" && request.method === "POST") {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM google_calendar_connections WHERE tenant_id = ?1 AND user_id = ?2").bind(actor.tenantId, actor.userId),
      env.DB.prepare("DELETE FROM google_calendar_oauth_requests WHERE tenant_id = ?1 AND user_id = ?2").bind(actor.tenantId, actor.userId),
    ]);
    return Response.json({ connected: false });
  }
  if (url.pathname === base + "/events" && request.method === "POST") {
    if (Number(request.headers.get("Content-Length") ?? 0) > 1024) return fail("request_too_large", 413);
    const parsed = eventTarget.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail("invalid_calendar_event_target", 400);
    const event = await readOfficeEvent(env, actor, parsed.data);
    if (!event) return fail("calendar_record_has_no_date_or_is_unavailable", 409);
    const account = await connection();
    if (!account) return fail("google_calendar_not_connected", 409);
    try {
      const refresh = await open(key, tokenContext, account.encrypted_refresh_token);
      const token = await googleToken(clientId, secret, { grant_type: "refresh_token", refresh_token: refresh });
      const current = await connection();
      if (current?.encrypted_refresh_token !== account.encrypted_refresh_token) {
        return fail("google_calendar_connection_changed", 409);
      }
      // Calendar custom event IDs use base32hex characters. Hex is a valid subset
      // and the stable ID makes retry safe even if the first response was lost.
      const eventId = Array.from(await digest(JSON.stringify([actor.tenantId, parsed.data.kind, parsed.data.id, account.google_subject])),
        (byte) => byte.toString(16).padStart(2, "0")).join("");
      const target = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
      const headers = { Authorization: "Bearer " + token.access_token, "Content-Type": "application/json" };
      const response = await fetch(target + "?sendUpdates=none", {
        method: "POST", headers, body: JSON.stringify({ id: eventId, ...event }), redirect: "error", signal: AbortSignal.timeout(8_000),
      });
      if (response.ok) return Response.json({ added: true });
      if (response.status === 409) {
        const existing = await fetch(target + "/" + eventId, { headers, redirect: "error", signal: AbortSignal.timeout(8_000) });
        if (existing.ok) return Response.json({ added: true });
      }
      return fail("google_calendar_event_unavailable", 502);
    } catch { return fail("google_calendar_event_unavailable", 502); }
  }
  return fail("not_found", 404);
}
