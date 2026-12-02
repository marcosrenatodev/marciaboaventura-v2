import { describe, expect, it, vi } from "vitest";
import { isValidCnjCaseNumber } from "../../../../packages/contracts/src/index";
import { fetchDataJudMovements } from "./datajud";

const processNumber = "99999995320998160000";
const apiKey = "A".repeat(32);
const userAgent = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36";

function response(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
}

describe("DataJud public movement adapter", () => {
  it("queries the CNJ alias, forwards a browser User-Agent, and keeps only exact process matches", async () => {
    expect(isValidCnjCaseNumber(processNumber)).toBe(true);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response({
      timed_out: false,
      _shards: { failed: 0 },
      hits: { hits: [
        { _source: {
          numeroProcesso: processNumber,
          grau: "G1",
          dataHoraUltimaAtualizacao: "2026-11-20T14:00:00.000Z",
          movimentos: [{ codigo: 26, nome: "Distribuição (movimento sintético)", dataHora: "2026-11-20T13:45:00.000Z" }],
        } },
        { _source: { numeroProcesso: "11111111111111111111", movimentos: [{ codigo: 1, nome: "Outro processo", dataHora: "2026-11-20" }] } },
      ] },
    }));

    const result = await fetchDataJudMovements(processNumber, apiKey, userAgent, fetcher);

    expect(result.tribunalAlias).toBe("tjpr");
    expect(result.tribunalCode).toBe("TJPR");
    expect(result.sourceUpdatedAt).toBe("2026-11-20T14:00:00.000Z");
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      code: "26",
      name: "Distribuição (movimento sintético)",
      sourceDate: "2026-11-20T13:45:00.000Z",
      grade: "G1",
    });
    expect(result.items[0]?.sourceHash).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe("https://api-publica.datajud.cnj.jus.br/api_publica_tjpr/_search");
    expect(new Headers(init?.headers).get("User-Agent")).toBe(userAgent);
    expect(new Headers(init?.headers).get("Authorization")).toBe(`APIKey ${apiKey}`);
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("treats rate limiting as an error and does not retry", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response({}, { status: 429, headers: { "Retry-After": "90" } }));
    await expect(fetchDataJudMovements(processNumber, apiKey, userAgent, fetcher))
      .rejects.toMatchObject({ code: "rate_limited", retryAfterSeconds: 90 });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("rejects partial search responses instead of treating them as an empty timeline", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response({
      timed_out: true,
      _shards: { failed: 0 },
      hits: { hits: [] },
    }));
    await expect(fetchDataJudMovements(processNumber, apiKey, userAgent, fetcher))
      .rejects.toMatchObject({ code: "source_unavailable" });
  });

  it("does not call DataJud for an unsupported court number", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(fetchDataJudMovements("12345674820268260001", apiKey, userAgent, fetcher))
      .rejects.toMatchObject({ code: "unsupported_tribunal" });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
