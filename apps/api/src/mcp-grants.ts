import { OAuthError, type TokenExchangeCallbackOptions } from "@cloudflare/workers-oauth-provider";
import { z } from "zod";
import { OpaqueIdSchema } from "../../../packages/contracts/src/index";
import { privateMcpRefreshTokenPolicy, privateMcpRefreshTokenTtlSeconds } from "./mcp-pure";
import type { OfficeMcpIdentity } from "./mcp-private";

const privateMcpPropsSchema = z.object({
  userId: OpaqueIdSchema,
  tenantId: OpaqueIdSchema,
  grantId: OpaqueIdSchema,
}).strict();

export async function resolvePrivateMcpActor(env: { DB: D1Database }, props: unknown, auth?: { userId?: string; clientId?: string; scope: string[] }): Promise<OfficeMcpIdentity | null> {
  const parsed = privateMcpPropsSchema.safeParse(props);
  if (!parsed.success || (auth && (!auth.userId || !auth.clientId))) return null;
  const { tenantId, userId, grantId } = parsed.data;
  const now = new Date().toISOString();
  const row = await env.DB.prepare(`UPDATE mcp_oauth_grants AS g SET last_used_at = ?1
    WHERE g.grant_id = ?2 AND g.tenant_id = ?3 AND g.user_id = ?4
      AND g.provider_grant_id IS NOT NULL AND g.revoked_at IS NULL AND g.expires_at > ?1
      AND EXISTS (SELECT 1 FROM user WHERE id = g.user_id AND disabledAt IS NULL)
      AND EXISTS (SELECT 1 FROM tenant_memberships WHERE tenant_id = g.tenant_id AND user_id = g.user_id)
      AND (?5 IS NULL OR g.user_id = ?5) AND (?6 IS NULL OR g.client_id = ?6)
      AND NOT EXISTS (SELECT 1 FROM json_each(?7) AS token_scope WHERE token_scope.value NOT IN (SELECT value FROM json_each(g.scopes_json)))
    RETURNING (SELECT role FROM tenant_memberships WHERE tenant_id = ?3 AND user_id = ?4) AS role`)
    .bind(now, grantId, tenantId, userId, auth?.userId ?? null, auth?.clientId ?? null, JSON.stringify(auth?.scope ?? []))
    .first<{ role: "owner" | "member" }>();
  return row ? { userId, tenantId, grantId, role: row.role } : null;
}

export async function exchangePrivateMcpToken<Env extends { DB: D1Database }>(options: TokenExchangeCallbackOptions<Env>) {
  const { env, grantType, props, clientId, userId, grantId: providerGrantId, scope } = options;
  const parsed = privateMcpPropsSchema.safeParse(props);
  if (!parsed.success || parsed.data.userId !== userId || options.subjectClientId !== clientId
    || (grantType !== "authorization_code" && grantType !== "refresh_token")) {
    throw new OAuthError("invalid_grant", { description: "Authorization must be renewed" });
  }
  const { grantId, tenantId } = parsed.data;
  const now = new Date().toISOString();
  const grant = await env.DB.prepare(`SELECT scopes_json, provider_grant_id FROM mcp_oauth_grants AS g
    JOIN tenant_memberships m ON m.tenant_id = g.tenant_id AND m.user_id = g.user_id
    JOIN user u ON u.id = g.user_id AND u.disabledAt IS NULL
    WHERE g.grant_id = ?1 AND g.user_id = ?2 AND g.tenant_id = ?3 AND g.client_id = ?4
      AND g.revoked_at IS NULL AND g.expires_at > ?5`)
    .bind(grantId, userId, tenantId, clientId, now)
    .first<{ scopes_json: string; provider_grant_id: string | null }>();
  const authorizedScopes = grant ? JSON.parse(grant.scopes_json) as string[] : [];
  const offline = authorizedScopes.includes("offline_access") && scope.includes("offline_access");
  if (!grant || scope.some((item) => !authorizedScopes.includes(item))
    || (grant.provider_grant_id !== null && grant.provider_grant_id !== providerGrantId)
    || (grantType === "refresh_token" && (!offline || grant.provider_grant_id !== providerGrantId))) {
    throw new OAuthError("invalid_grant", { description: "Authorization was revoked or expired" });
  }
  const ttl = offline ? privateMcpRefreshTokenTtlSeconds : 900;
  const result = await env.DB.prepare(`UPDATE mcp_oauth_grants
    SET provider_grant_id = ?1, expires_at = ?2, last_exchange_at = ?3
    WHERE grant_id = ?4 AND revoked_at IS NULL AND expires_at > ?3
      AND (provider_grant_id IS NULL OR provider_grant_id = ?1)
      AND (last_exchange_at IS NULL OR last_exchange_at < ?5)`)
    .bind(providerGrantId, new Date(Date.now() + ttl * 1000).toISOString(), now, grantId,
      new Date(Date.now() - 5000).toISOString()).run();
  if (result.meta.changes !== 1) {
    throw new OAuthError("temporarily_unavailable", { description: "Another token exchange may be in progress", statusCode: 429, headers: { "Retry-After": "5" } });
  }
  return privateMcpRefreshTokenPolicy(grantType, scope);
}

/** The provider uses opaque userId:grantId:secret refresh tokens. Lock only an
 * existing grant, without persisting or logging any part of the token secret. */
export async function withPrivateMcpRefreshLease(
  request: Request, env: { DB: D1Database }, exchange: () => Promise<Response>,
): Promise<Response> {
  if (request.method !== "POST" || new URL(request.url).pathname !== "/oauth/token"
    || request.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase() !== "application/x-www-form-urlencoded") return exchange();
  let form: FormData;
  try { form = await request.clone().formData(); }
  catch { return exchange(); }
  if (form.get("grant_type") !== "refresh_token") return exchange();
  const token = form.get("refresh_token");
  if (typeof token !== "string") return exchange();
  const parts = token.split(":");
  if (parts.length !== 3) return exchange();
  const [userId, providerId] = parts;
  const lockId = crypto.randomUUID();
  const now = new Date().toISOString();
  const unavailable = () => Response.json({ error: "temporarily_unavailable" }, {
    status: 429, headers: { "Retry-After": "5", "Cache-Control": "no-store" },
  });
  const acquired = await env.DB.prepare(`UPDATE mcp_oauth_grants SET exchange_lock_id = ?1, exchange_lock_until = ?2
    WHERE user_id = ?3 AND provider_grant_id = ?4 AND revoked_at IS NULL AND expires_at > ?5
      AND (exchange_lock_until IS NULL OR exchange_lock_until <= ?5) RETURNING grant_id`)
    .bind(lockId, new Date(Date.now() + 60_000).toISOString(), userId, providerId, now).first<{ grant_id: string }>();
  if (!acquired) {
    const existing = await env.DB.prepare(`SELECT grant_id FROM mcp_oauth_grants
      WHERE user_id = ?1 AND provider_grant_id = ?2 AND revoked_at IS NULL AND expires_at > ?3`)
      .bind(userId, providerId, now).first();
    return existing ? unavailable() : exchange();
  }
  try { return await exchange(); }
  finally {
    try {
      await env.DB.prepare(`UPDATE mcp_oauth_grants SET exchange_lock_id = NULL, exchange_lock_until = NULL
        WHERE grant_id = ?1 AND exchange_lock_id = ?2`).bind(acquired.grant_id, lockId).run();
    } catch { console.warn("mcp_refresh_lease_release_failed"); }
  }
}

function isProviderStateKey(key: string) {
  return key.startsWith("grant:") || key.startsWith("token:");
}

/** The provider's 1.4.2 grant/token records use JSON, hashed token keys and
 * encrypted props. Keep those records on D1's primary for consistent reads
 * after rotation. Other provider keys retain the native KV implementation. */
export function privateMcpProviderStorage(db: D1Database, kv: KVNamespace): KVNamespace {
  return new Proxy(kv, {
    get(target, property) {
      if (property === "get") return async (key: string, options?: string | { type?: string }) => {
        if (!isProviderStateKey(key)) return Reflect.apply(target.get, target, [key, options]);
        const row = await db.prepare(`SELECT value_json, expires_at FROM mcp_oauth_provider_records WHERE record_key = ?1`)
          .bind(key).first<{ value_json: string; expires_at: number | null }>();
        if (!row) return null;
        if (row.expires_at !== null && row.expires_at <= Math.floor(Date.now() / 1000)) {
          console.info("mcp_oauth_state_expired", { kind: key.startsWith("token:") ? "access_token" : "grant" });
          return null;
        }
        return (typeof options === "string" ? options : options?.type) === "json" ? JSON.parse(row.value_json) : row.value_json;
      };
      if (property === "put") return async (key: string, value: string, options?: KVNamespacePutOptions) => {
        if (!isProviderStateKey(key)) return target.put(key, value, options);
        const [, userId, providerId] = key.split(":");
        const now = Math.floor(Date.now() / 1000);
        const expiresAt = options?.expiration ?? (options?.expirationTtl === undefined ? null : now + options.expirationTtl);
        const result = await db.prepare(`INSERT INTO mcp_oauth_provider_records
          (record_key, provider_user_id, provider_grant_id, value_json, metadata_json, expires_at)
          SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE NOT EXISTS (
            SELECT 1 FROM mcp_oauth_grants WHERE user_id = ?2 AND provider_grant_id = ?3 AND revoked_at IS NOT NULL)
          ON CONFLICT(record_key) DO UPDATE SET value_json = excluded.value_json,
            metadata_json = excluded.metadata_json, expires_at = excluded.expires_at`)
          .bind(key, userId, providerId, value, options?.metadata === undefined ? null : JSON.stringify(options.metadata), expiresAt).run();
        if (result.meta.changes !== 1) throw new Error("oauth_grant_inactive");
      };
      if (property === "delete") return async (key: string) => {
        if (!isProviderStateKey(key)) return target.delete(key);
        const parts = key.split(":");
        if (parts.length === 3 && parts[0] === "grant") {
          await db.prepare(`UPDATE mcp_oauth_grants SET revoked_at = ?1, revocation_reason = 'provider_revoked'
            WHERE user_id = ?2 AND provider_grant_id = ?3 AND revoked_at IS NULL`)
            .bind(new Date().toISOString(), parts[1], parts[2]).run();
        }
        await db.prepare("DELETE FROM mcp_oauth_provider_records WHERE record_key = ?1").bind(key).run();
      };
      if (property === "list") return async (options?: KVNamespaceListOptions) => {
        const prefix = options?.prefix ?? "";
        if (!isProviderStateKey(prefix)) return target.list(options);
        const limit = Math.max(1, Math.min(options?.limit ?? 1000, 1000));
        const rows = await db.prepare(`SELECT record_key, metadata_json, expires_at FROM mcp_oauth_provider_records
          WHERE record_key >= ?1 AND record_key < ?2 AND record_key > ?3 AND (expires_at IS NULL OR expires_at > ?4)
          ORDER BY record_key LIMIT ?5`)
          .bind(prefix, `${prefix}\uffff`, options?.cursor ?? "", Math.floor(Date.now() / 1000), limit + 1)
          .all<{ record_key: string; metadata_json: string | null; expires_at: number | null }>();
        const page = rows.results.slice(0, limit);
        const keys = page.map((row) => ({ name: row.record_key,
          ...(row.metadata_json === null ? {} : { metadata: JSON.parse(row.metadata_json) }),
          ...(row.expires_at === null ? {} : { expiration: row.expires_at }),
        }));
        return rows.results.length <= limit ? { keys, list_complete: true } : { keys, list_complete: false, cursor: page[page.length - 1]!.record_key };
      };
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
