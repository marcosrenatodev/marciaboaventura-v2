import { describe, expect, it } from "vitest";
import { installmentDisplayState, projectHonorariumInstallments, todayInSaoPaulo } from "./financial-projection";

describe("projectHonorariumInstallments", () => {
  it("divides whole BRL cents and assigns the remainder to the last installment", () => {
    const installments = projectHonorariumInstallments(10_000, 3, "2027-01-15");
    expect(installments.map((item) => item.amountCents)).toEqual([3_333, 3_333, 3_334]);
    expect(installments.reduce((sum, item) => sum + item.amountCents, 0)).toBe(10_000);
  });

  it("anchors the original day after clamping February to its last day", () => {
    expect(projectHonorariumInstallments(30_000, 3, "2027-01-31").map((item) => item.dueOn))
      .toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(projectHonorariumInstallments(40_000, 4, "2028-01-31").map((item) => item.dueOn))
      .toEqual(["2028-01-31", "2028-02-29", "2028-03-31", "2028-04-30"]);
  });

  it("crosses year boundaries and supports one installment", () => {
    expect(projectHonorariumInstallments(11_000, 2, "2027-12-31").map((item) => item.dueOn))
      .toEqual(["2027-12-31", "2028-01-31"]);
    expect(projectHonorariumInstallments(5_000, 1, "2027-06-30")).toMatchObject([
      { installmentNo: 1, installmentCount: 1, amountCents: 5_000, dueOn: "2027-06-30" },
    ]);
  });

  it("rejects invalid totals, counts, nonpositive slices, and civil dates", () => {
    expect(() => projectHonorariumInstallments(0, 1, "2027-01-01")).toThrow();
    expect(() => projectHonorariumInstallments(Number.MAX_SAFE_INTEGER + 1, 1, "2027-01-01")).toThrow();
    expect(() => projectHonorariumInstallments(100, 0, "2027-01-01")).toThrow();
    expect(() => projectHonorariumInstallments(100, 37, "2027-01-01")).toThrow();
    expect(() => projectHonorariumInstallments(2, 3, "2027-01-01")).toThrow();
    expect(() => projectHonorariumInstallments(100, 2, "2027-02-29")).toThrow();
  });
});

describe("installment civil-date status", () => {
  it("distinguishes due today, overdue, paid, cancelled and future", () => {
    expect(installmentDisplayState("planned", "2027-02-01", "2027-02-01")).toBe("due_today");
    expect(installmentDisplayState("planned", "2027-01-31", "2027-02-01")).toBe("overdue");
    expect(installmentDisplayState("planned", "2027-02-02", "2027-02-01")).toBe("future");
    expect(installmentDisplayState("paid", "2027-01-01", "2027-02-01")).toBe("paid");
    expect(installmentDisplayState("cancelled", "2027-01-01", "2027-02-01")).toBe("cancelled");
  });

  it("derives today's civil date in Sao Paulo from the instant", () => {
    expect(todayInSaoPaulo(new Date("2027-01-01T01:30:00.000Z"))).toBe("2026-12-31");
  });
});
