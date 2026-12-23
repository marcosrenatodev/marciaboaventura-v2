import { describe, expect, it } from "vitest";
import { projectMonthlyInstallments, saoPauloDateOnly } from "./honorarium-projection";

describe("projeção mensal de honorários", () => {
  it("distribui os centavos restantes na última parcela", () => {
    expect(projectMonthlyInstallments(10_000, 3, "2027-02-15").map((item) => item.amountCents))
      .toEqual([3_333, 3_333, 3_334]);
  });

  it("projeta as parcelas sobre o saldo depois da entrada", () => {
    expect(projectMonthlyInstallments(240_000, 6, "2027-02-15").map((item) => item.amountCents))
      .toEqual([40_000, 40_000, 40_000, 40_000, 40_000, 40_000]);
  });

  it("mantém o dia âncora depois de um mês curto", () => {
    expect(projectMonthlyInstallments(4_000, 4, "2027-01-31").map((item) => item.dueOn))
      .toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  });

  it("considera fevereiro bissexto e a mudança de ano", () => {
    expect(projectMonthlyInstallments(3_000, 3, "2028-12-31").map((item) => item.dueOn))
      .toEqual(["2028-12-31", "2029-01-31", "2029-02-28"]);
    expect(projectMonthlyInstallments(3_000, 2, "2028-01-31").map((item) => item.dueOn))
      .toEqual(["2028-01-31", "2028-02-29"]);
  });

  it("rejeita valores que gerariam parcela zerada e data civil inválida", () => {
    expect(() => projectMonthlyInstallments(2, 3, "2027-01-01")).toThrow("invalid_installment_amount");
    expect(() => projectMonthlyInstallments(300, 3, "2027-02-29")).toThrow("invalid_date");
  });

  it("obtém a data civil no fuso de São Paulo", () => {
    expect(saoPauloDateOnly(new Date("2027-01-01T01:30:00.000Z"))).toBe("2026-12-31");
  });
});
