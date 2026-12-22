/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { createPrivateOfficeMcpProvider } from "./mcp-private";
import { exchangePrivateMcpToken, privateMcpProviderStorage, resolvePrivateMcpActor, withPrivateMcpRefreshLease } from "./mcp-grants";

// Only the Cloudflare entrypoint base class is replaced; OAuth issuance,
// encryption, PKCE, validation and rotation use the actual installed provider.
vi.mock("cloudflare:workers", () => ({ WorkerEntrypoint: class {} }));

const origin = "https://oauth-fixture.invalid";
const resource = `${origin}/mcp`;
const redirect = "https://client-fixture.invalid/callback";
const clientId = "synthetic-client";
const userId = "synthetic-user";
const tenantId = "synthetic-tenant";
const grantId = "00000000-0000-4000-8000-000000000052";
const props = { userId, tenantId, grantId };
const scopes = ["office:connect", "cases:read", "offline_access"];
const start = Date.parse("2026-12-22T10:00:00.000Z");
const hour = 3600_000;

type TokenResponse = { access_token: string; refresh_token?: string; expires_in: number; error?: string };

function d1(db: DatabaseSync): D1Database {
  return {
    prepare(sql: string) {
      const statement = db.prepare(sql.replace(/\?(\d+)/g, ":p$1"));
      return {
        bind(...values: SQLInputValue[]) {
          const bindings = Object.fromEntries(values.map((value, index) => [`p${index + 1}`, value]));
          return {
            async first() { return statement.get(bindings) ?? null; },
            async run() { return { success: true, meta: { changes: Number(statement.run(bindings).changes) } }; },
            async all() { return { results: statement.all(bindings) }; },
          };
        },
      };
    },
  } as unknown as D1Database;
}

function memoryKv(): KVNamespace {
  const records = new Map<string, { value: string; expiresAt: number; metadata?: unknown }>();
  return {
    async get(key: string, options?: { type?: string } | string) {
      const record = records.get(key);
      if (!record || record.expiresAt <= Date.now()) return null;
      return (typeof options === "string" ? options : options?.type) === "json" ? JSON.parse(record.value) : record.value;
    },
    async put(key: string, value: string, options?: { expirationTtl?: number; expiration?: number; metadata?: unknown }) {
      records.set(key, { value, expiresAt: options?.expiration ? options.expiration * 1000 : options?.expirationTtl ? Date.now() + options.expirationTtl * 1000 : Infinity, metadata: options?.metadata });
    },
    async delete(key: string) { records.delete(key); },
    async list(options?: { prefix?: string }) {
      return { list_complete: true, keys: [...records.entries()].filter(([key, record]) => key.startsWith(options?.prefix ?? "") && record.expiresAt > Date.now()).map(([name, record]) => ({ name, metadata: record.metadata })) };
    },
  } as unknown as KVNamespace;
}

let db: DatabaseSync;
let env: { DB: D1Database; OAUTH_KV: KVNamespace };
let provider: ReturnType<typeof createPrivateOfficeMcpProvider<typeof env>>;
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(start);
  db = new DatabaseSync(":memory:");
  const migrations = new URL("../migrations/", import.meta.url);
  for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(name, migrations), "utf8"));
  db.exec(`INSERT INTO organizations (tenant_id) VALUES ('${tenantId}'), ('other-tenant');
    INSERT INTO user (id,name,email,createdAt,updatedAt) VALUES ('${userId}','Synthetic','synthetic@example.invalid','2026-12-22T10:00:00.000Z','2026-12-22T10:00:00.000Z');
    INSERT INTO tenant_memberships (tenant_id,user_id,role) VALUES ('${tenantId}','${userId}','owner');
    INSERT INTO session (id,expiresAt,token,createdAt,updatedAt,userId) VALUES ('synthetic-session','2026-12-22T22:00:00.000Z','synthetic-session-token','2026-12-22T10:00:00.000Z','2026-12-22T10:00:00.000Z','${userId}');
    INSERT INTO account (id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES ('synthetic-account','${userId}','credential','${userId}','synthetic-hash','2026-12-22T10:00:00.000Z','2026-12-22T10:00:00.000Z');`);
  db.prepare(`INSERT INTO mcp_oauth_grants (grant_id,user_id,tenant_id,client_id,scopes_json,authorized_at,expires_at) VALUES (?,?,?,?,?,?,?)`)
    .run(grantId, userId, tenantId, clientId, JSON.stringify(scopes), new Date(start).toISOString(), new Date(start + 600_000).toISOString());
  const binding = d1(db);
  env = { DB: binding, OAUTH_KV: privateMcpProviderStorage(binding, memoryKv()) };
  await env.OAUTH_KV.put(`client:${clientId}`, JSON.stringify({ clientId, clientName: "Synthetic client", redirectUris: [redirect], grantTypes: ["authorization_code", "refresh_token"], responseTypes: ["code"], tokenEndpointAuthMethod: "none", authMethodExplicit: true, registrationDate: start / 1000 }));
  provider = createPrivateOfficeMcpProvider({ resource, issuer: origin, clientIdMetadataDocumentEnabled: false,
    async authorize(request, _env, _ctx, oauth) {
      const original = await oauth.parseAuthRequest(request);
      const completed = await oauth.completeAuthorization({ request: original, userId, scope: original.scope, metadata: {}, props, revokeExistingGrants: false });
      return Response.redirect(completed.redirectTo, 302);
    },
    exchange: exchangePrivateMcpToken,
    apiHandler: { async fetch(_request, requestEnv, context) {
      const actor = await resolvePrivateMcpActor(requestEnv, context.props, context.auth);
      return actor ? Response.json(actor) : Response.json({ error: "invalid_token" }, { status: 401 });
    } },
  });
});
afterEach(() => { db.close(); vi.useRealTimers(); });

async function token(fields: Record<string, string>) {
  const request = new Request(`${origin}/oauth/token`, { method: "POST", body: new URLSearchParams({ client_id: clientId, resource, ...fields }) });
  const response = await withPrivateMcpRefreshLease(request, env, () => provider.fetch(request, env, ctx));
  return { response, data: await response.json() as TokenResponse };
}

async function authorize(requestedScopes = scopes) {
  const verifier = "synthetic-code-verifier-with-at-least-forty-three-characters";
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const challenge = btoa(String.fromCharCode(...digest)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const authorization = await provider.fetch(new Request(`${origin}/authorize?${new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirect, scope: requestedScopes.join(" "), resource, code_challenge: challenge, code_challenge_method: "S256" })}`), env, ctx);
  expect(authorization.status).toBe(302);
  const code = new URL(authorization.headers.get("Location")!).searchParams.get("code")!;
  const result = await token({ grant_type: "authorization_code", code, redirect_uri: redirect, code_verifier: verifier });
  expect(result.response.status).toBe(200);
  expect(result.data.expires_in).toBe(900);
  return result.data;
}

function call(accessToken: string) {
  return provider.fetch(new Request(resource, { method: "POST", headers: { Authorization: `Bearer ${accessToken}` } }), env, ctx);
}

function renew(refreshToken: string) { return token({ grant_type: "refresh_token", refresh_token: refreshToken }); }

describe("persistent OAuth with real provider and simulated clock", () => {
  it("rotates at 12, 24, 48 hours and 89-day intervals after the browser session is removed", async () => {
    let tokens = await authorize();
    expect((await call(tokens.access_token)).status).toBe(200);
    expect(db.prepare("SELECT COUNT(*) AS total FROM mcp_oauth_provider_records").get()?.total).toBeGreaterThan(0);
    const providerState = JSON.stringify(db.prepare("SELECT record_key, value_json FROM mcp_oauth_provider_records").all());
    expect(providerState.includes(tokens.access_token)).toBe(false);
    expect(providerState.includes(tokens.refresh_token!)).toBe(false);
    for (const elapsed of [12 * hour, 24 * hour, 48 * hour, 89 * 24 * hour, 170 * 24 * hour]) {
      vi.setSystemTime(start + elapsed);
      const expired = await call(tokens.access_token);
      expect(expired.status).toBe(401);
      expect(expired.headers.get("WWW-Authenticate")).toContain("invalid_token");
      if (elapsed > 12 * hour) db.exec("DELETE FROM session WHERE expiresAt <= '2026-12-23T00:00:00.000Z'");
      const refreshed = await renew(tokens.refresh_token!);
      expect(refreshed.response.status).toBe(200);
      expect(refreshed.data.refresh_token).not.toBe(tokens.refresh_token);
      tokens = refreshed.data;
      expect((await call(tokens.access_token)).status).toBe(200);
    }
    vi.setSystemTime(start + 261 * 24 * hour);
    expect((await renew(tokens.refresh_token!)).response.status).toBe(400);
  });

  it("serializes concurrent refreshes and permits a later retry", async () => {
    const initial = await authorize();
    vi.setSystemTime(start + hour);
    const results = await Promise.all([renew(initial.refresh_token!), renew(initial.refresh_token!)]);
    expect(results.map((item) => item.response.status).sort()).toEqual([200, 429]);
    const winner = results.find((item) => item.response.status === 200)!;
    vi.setSystemTime(start + 2 * hour);
    expect((await renew(winner.data.refresh_token!)).response.status).toBe(200);
  });

  it("allows recovery with the previous refresh token and rejects older replay after rotation", async () => {
    const initial = await authorize();
    vi.setSystemTime(start + hour);
    expect((await renew(initial.refresh_token!)).response.status).toBe(200);
    vi.setSystemTime(start + 2 * hour);
    const recovered = await renew(initial.refresh_token!);
    expect(recovered.response.status).toBe(200);
    vi.setSystemTime(start + 3 * hour);
    const current = await renew(recovered.data.refresh_token!);
    expect(current.response.status).toBe(200);
    vi.setSystemTime(start + 4 * hour);
    expect((await renew(initial.refresh_token!)).response.status).toBe(400);
    expect((await call(current.data.access_token)).status).toBe(401); // short-lived token expired
  });

  it.each([
    ["explicit revocation", `UPDATE mcp_oauth_grants SET revoked_at = '2026-12-22T10:01:00.000Z'`],
    ["password reset", "UPDATE account SET password = 'synthetic-new-hash'"],
    ["account disabling", "UPDATE user SET disabledAt = '2026-12-22T10:01:00.000Z'"],
    ["MFA change", "UPDATE user SET twoFactorEnabled = 1"],
    ["credential removal", "DELETE FROM account"],
    ["account deletion", "DELETE FROM tenant_memberships; DELETE FROM user"],
    ["membership removal", `DELETE FROM tenant_memberships WHERE user_id = '${userId}'`],
  ])("blocks access and refresh after %s", async (_name, sql) => {
    const initial = await authorize();
    vi.setSystemTime(start + 60_000);
    db.exec(sql);
    expect((await call(initial.access_token)).status).toBe(401);
    expect((await renew(initial.refresh_token!)).response.status).toBe(400);
    expect(db.prepare("SELECT revoked_at FROM mcp_oauth_grants").get()?.revoked_at).toBeTruthy();
    expect(db.prepare("SELECT COUNT(*) AS total FROM mcp_oauth_provider_records").get()?.total).toBe(0);
  });

  it("enforces current role, tenant, client and scopes and requires a new grant for legacy props", async () => {
    const initial = await authorize();
    db.exec("UPDATE tenant_memberships SET role = 'member'");
    expect(await (await call(initial.access_token)).json()).toMatchObject({ role: "member" });
    expect(await resolvePrivateMcpActor(env, { ...props, tenantId: "other-tenant" })).toBeNull();
    expect(await resolvePrivateMcpActor(env, props, { userId, clientId: "other-client", scope: scopes })).toBeNull();
    expect(await resolvePrivateMcpActor(env, props, { userId, clientId, scope: ["finance:read"] })).toBeNull();
    expect(await resolvePrivateMcpActor(env, { userId, tenantId, sessionId: "synthetic-session" })).toBeNull();
  });

  it("records provider-side refresh revocation and cannot revive a revoked grant", async () => {
    const initial = await authorize();
    const response = await provider.fetch(new Request(`${origin}/oauth/token`, {
      method: "POST", body: new URLSearchParams({ client_id: clientId, token: initial.refresh_token!, token_type_hint: "refresh_token" }),
    }), env, ctx);
    expect(response.status).toBe(200);
    expect(db.prepare("SELECT revocation_reason FROM mcp_oauth_grants").get()?.revocation_reason).toBe("provider_revoked");
    expect((await call(initial.access_token)).status).toBe(401);
    expect((await renew(initial.refresh_token!)).response.status).toBe(400);
  });

  it("does not reactivate a grant when membership or account access returns", async () => {
    const initial = await authorize();
    db.exec(`DELETE FROM tenant_memberships; INSERT INTO tenant_memberships (tenant_id,user_id,role) VALUES ('${tenantId}','${userId}','owner');`);
    expect((await call(initial.access_token)).status).toBe(401);
    expect((await renew(initial.refresh_token!)).response.status).toBe(400);
    db.exec("UPDATE user SET disabledAt = NULL");
    expect(await resolvePrivateMcpActor(env, props)).toBeNull();
  });

  it("keeps provider state consistent across independent KV adapters, with TTL and pagination", async () => {
    const legacy = memoryKv();
    await legacy.put("grant:legacy-user:legacy-grant", '{"synthetic":true}');
    const otherWorker = privateMcpProviderStorage(env.DB, legacy);
    const keys = ["token:synthetic-user:synthetic-provider:a", "token:synthetic-user:synthetic-provider:b"];
    for (const key of keys) await env.OAUTH_KV.put(key, '{"synthetic":true}', { expirationTtl: 900, metadata: { synthetic: true } });
    expect(await otherWorker.get(keys[0]!, "json")).toEqual({ synthetic: true });
    expect(await legacy.get(keys[0]!)).toBeNull();
    expect(await otherWorker.get("grant:legacy-user:legacy-grant")).toBeNull();
    const first = await otherWorker.list({ prefix: "token:synthetic-user:synthetic-provider:", limit: 1 });
    expect(first.list_complete).toBe(false);
    expect(first.keys[0]?.name).toBe(keys[0]);
    if (first.list_complete) throw new Error("Expected another page");
    await otherWorker.delete(keys[0]!);
    const second = await env.OAUTH_KV.list({ prefix: "token:synthetic-user:synthetic-provider:", limit: 1, cursor: first.cursor });
    expect(second.list_complete).toBe(true);
    expect(second.keys[0]?.name).toBe(keys[1]);
    vi.setSystemTime(start + hour);
    expect(await otherWorker.get(keys[1]!)).toBeNull();
  });

  it("issues no refresh token without offline consent", async () => {
    db.prepare("UPDATE mcp_oauth_grants SET scopes_json = ?").run(JSON.stringify(scopes.slice(0, 2)));
    const initial = await authorize(scopes.slice(0, 2));
    expect(initial.refresh_token).toBeUndefined();
    expect((await call(initial.access_token)).status).toBe(200);
  });
});
