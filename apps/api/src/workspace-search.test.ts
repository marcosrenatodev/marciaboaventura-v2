import { describe, expect, it } from "vitest";
import { workspaceSearch } from "./workspace-search";

function fakeD1(responses: Array<Array<Record<string, unknown>>>) {
  const queries: Array<{ sql: string; bindings: unknown[] }> = [];
  const db = {
    prepare(sql: string) {
      const query = { sql, bindings: [] as unknown[] };
      queries.push(query);
      return {
        bind(...bindings: unknown[]) { query.bindings = bindings; return this; },
        async all() { return { results: responses.shift() ?? [] }; },
      };
    },
  } as unknown as D1Database;
  return { db, queries };
}

function clientRow(id: string, position: string) {
  return { type: "client", id, title: `Pessoa sintética ${id}`, detail: "pessoa@example.test · 000000000", status: "active", activityAt: null, entryKind: null, position };
}

describe("workspaceSearch MCP query boundaries", () => {
  it("binds the current tenant and validates a cursor across paged results", async () => {
    const { db, queries } = fakeD1([
      [clientRow("client-a", "0:client:client-a"), clientRow("client-b", "0:client:client-b")],
      [clientRow("client-b", "0:client:client-b")],
      [],
    ]);
    const body = { term: "Pessoa", purpose: "find", scope: "all", types: ["client"], includeArchived: false, limit: 1 };

    const first = await workspaceSearch(db, "tenant-a", "user-a", "owner", body);
    expect(first?.items.map((item) => item.id)).toEqual(["client-a"]);
    expect(first?.nextCursor).toBeTruthy();
    expect(queries[0]?.bindings[0]).toBe("tenant-a");
    expect(queries[0]?.sql).toContain("FROM clients WHERE tenant_id=?1");

    const second = await workspaceSearch(db, "tenant-a", "user-a", "owner", { ...body, cursor: first!.nextCursor! });
    expect(second?.items.map((item) => item.id)).toEqual(["client-b"]);
    expect(queries[1]?.bindings[0]).toBe("tenant-a");
    expect(queries[1]?.bindings[5]).toBe("0:client:client-a");
    expect(second?.nextCursor).toBeNull();

    const otherTenant = await workspaceSearch(db, "tenant-b", "user-a", "owner", body);
    expect(otherTenant?.items).toEqual([]);
    expect(queries[2]?.bindings[0]).toBe("tenant-b");
  });

  it("keeps owner-only financial visibility bound to the authenticated role", async () => {
    const { db, queries } = fakeD1([[]]);
    await workspaceSearch(db, "tenant-member", "user-member", "member", {
      term: "Honorários", purpose: "find", scope: "all", types: ["financial"], includeArchived: false, limit: 5,
    });
    expect(queries[0]?.sql).toContain("?7='owner' OR f.owner_only=0");
    expect(queries[0]?.bindings[6]).toBe("member");
    expect(queries[0]?.bindings[0]).toBe("tenant-member");
  });
});
