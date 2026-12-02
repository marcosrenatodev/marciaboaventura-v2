import { isValidCnjCaseNumber } from "../../../../packages/contracts/src/index";

export type DataJudMovement = {
  sourceHash: string;
  code: string | null;
  name: string;
  sourceDate: string;
  grade: string | null;
};

export type DataJudEnvironment = "production";

export class DataJudProviderError extends Error {
  constructor(
    readonly code: "rate_limited" | "source_unavailable" | "invalid_response" | "unsupported_tribunal",
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(code);
    this.name = "DataJudProviderError";
  }
}

const tribunalAliases: Record<string, string> = {
  "816": "tjpr",
  "821": "tjrs",
  "824": "tjsc",
  "404": "trf4",
};
export const dataJudTribunalCodes = Object.keys(tribunalAliases);
const tribunalLabels: Record<string, string> = {
  "816": "TJPR",
  "821": "TJRS",
  "824": "TJSC",
  "404": "TRF4",
};
const maximumResponseBytes = 2_097_152;
const maximumHits = 10;
const maximumMovementsPerHit = 500;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function safeText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  return text.length > 0 && text.length <= maxLength ? text : null;
}

function validSourceDate(value: unknown): string | null {
  const text = safeText(value, 64);
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const date = new Date(`${text}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : null;
  }
  const timestamp = Date.parse(text);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function retryAfterSeconds(response: Response): number | null {
  const header = response.headers.get("Retry-After");
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.min(3600, Math.max(1, Math.ceil(seconds)));
  const date = Date.parse(header);
  return Number.isFinite(date) ? Math.min(3600, Math.max(1, Math.ceil((date - Date.now()) / 1000))) : null;
}

async function readLimitedJson(response: Response): Promise<unknown> {
  const contentLength = Number(response.headers.get("Content-Length"));
  if (Number.isFinite(contentLength) && contentLength > maximumResponseBytes) throw new DataJudProviderError("invalid_response");
  if (!response.body) throw new DataJudProviderError("invalid_response");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalLength = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalLength += value.byteLength;
      if (totalLength > maximumResponseBytes) {
        await reader.cancel();
        throw new DataJudProviderError("invalid_response");
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder().decode(bytes)) as unknown; }
  catch { throw new DataJudProviderError("invalid_response"); }
}

function parseMovement(value: unknown, grade: string | null): Omit<DataJudMovement, "sourceHash"> {
  const movement = asRecord(value);
  if (!movement) throw new DataJudProviderError("invalid_response");
  const name = safeText(movement.nome, 500);
  const sourceDate = validSourceDate(movement.dataHora);
  const code = movement.codigo === null || movement.codigo === undefined ? null : safeText(movement.codigo, 64);
  if (!name || !sourceDate || (movement.codigo !== null && movement.codigo !== undefined && !code)) {
    throw new DataJudProviderError("invalid_response");
  }
  return { code, name, sourceDate, grade };
}

async function stableHash(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  let binary = "";
  for (const byte of digest) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function fetchDataJudMovements(
  processNumber: string,
  apiKey: string,
  userAgent: string,
  fetcher: typeof fetch = fetch,
): Promise<{ tribunalAlias: string; tribunalCode: string; sourceUpdatedAt: string | null; items: DataJudMovement[] }> {
  const digits = processNumber.replace(/\D/g, "");
  if (digits.length !== 20 || !isValidCnjCaseNumber(digits)) throw new DataJudProviderError("invalid_response");
  const tribunalCode = digits.slice(13, 16);
  const tribunalAlias = tribunalAliases[tribunalCode];
  if (!tribunalAlias) throw new DataJudProviderError("unsupported_tribunal");
  if (!/^[A-Za-z0-9+/_=-]{24,}$/.test(apiKey) || !userAgent.startsWith("Mozilla/")) {
    throw new DataJudProviderError("source_unavailable");
  }

  const url = `https://api-publica.datajud.cnj.jus.br/api_publica_${tribunalAlias}/_search`;
  let response: Response;
  try {
    response = await fetcher(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
      headers: {
        Authorization: `APIKey ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": userAgent,
      },
      body: JSON.stringify({
        size: maximumHits,
        _source: ["numeroProcesso", "grau", "classe.nome", "dataHoraUltimaAtualizacao", "movimentos.codigo", "movimentos.nome", "movimentos.dataHora"],
        query: { match: { numeroProcesso: digits } },
      }),
    });
  } catch { throw new DataJudProviderError("source_unavailable"); }

  if (response.status === 429) throw new DataJudProviderError("rate_limited", retryAfterSeconds(response));
  if (!response.ok) throw new DataJudProviderError("source_unavailable");
  const payload = asRecord(await readLimitedJson(response));
  const hitCollection = asRecord(payload?.hits);
  if (!payload || !hitCollection || !Array.isArray(hitCollection.hits) || hitCollection.hits.length > maximumHits) {
    throw new DataJudProviderError("invalid_response");
  }
  const shardState = asRecord(payload._shards);
  if (payload.timed_out === true || (typeof shardState?.failed === "number" && shardState.failed > 0)) {
    throw new DataJudProviderError("source_unavailable");
  }

  const items: DataJudMovement[] = [];
  let sourceUpdatedAt: string | null = null;
  const seen = new Set<string>();
  for (const hitValue of hitCollection.hits) {
    const hit = asRecord(hitValue);
    const source = asRecord(hit?._source);
    if (!source || typeof source.numeroProcesso !== "string") continue;
    if (source.numeroProcesso.replace(/\D/g, "") !== digits) continue;
    const updatedAt = validSourceDate(source.dataHoraUltimaAtualizacao);
    if (updatedAt && (!sourceUpdatedAt || Date.parse(updatedAt) > Date.parse(sourceUpdatedAt))) sourceUpdatedAt = updatedAt;
    if (!Array.isArray(source.movimentos) || source.movimentos.length > maximumMovementsPerHit) {
      throw new DataJudProviderError("invalid_response");
    }
    const grade = safeText(source.grau, 40);
    for (const rawMovement of source.movimentos) {
      const movement = parseMovement(rawMovement, grade);
      const identity = JSON.stringify([digits, tribunalCode, grade, movement.code, movement.name, movement.sourceDate]);
      const sourceHash = await stableHash(identity);
      if (seen.has(sourceHash)) continue;
      seen.add(sourceHash);
      items.push({ ...movement, sourceHash });
    }
  }
  return { tribunalAlias, tribunalCode: tribunalLabels[tribunalCode]!, sourceUpdatedAt, items };
}
