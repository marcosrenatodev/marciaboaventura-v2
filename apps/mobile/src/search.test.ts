import { describe, expect, it } from "vitest";
import { clientHints, relationSearchKey } from "./search";

describe("busca de vínculo", () => {
  it("diferencia homônimos mesmo com acentuação, espaços ou contato ausente", () => {
    const hints = clientHints([
      { id: "client-00000001", displayName: "Fictício   Ipê", email: "teste@example.invalid" },
      { id: "client-00000002", displayName: " FICTICIO IPE " },
      { id: "client-00000003", displayName: "Cadastro único" },
    ]);
    expect(hints.get("client-00000001")).toBe("teste@example.invalid · Cadastro 00000001");
    expect(hints.get("client-00000002")).toBe("Cadastro 00000002");
    expect(hints.has("client-00000003")).toBe(false);
  });

  it("encontra um número fictício com ou sem formatação", () => {
    const key = relationSearchKey("Processo", "0000000-00.2000.0.00.0000", null);
    expect(key).toContain("0000000-00.2000.0.00.0000");
    expect(key).toContain("00000000020000000000");
  });
});
