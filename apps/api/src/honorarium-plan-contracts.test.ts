import { describe, expect, it } from "vitest";
import { HonorariumPlanCreateSchema, HonorariumPlanDownPaymentUpdateSchema } from "../../../packages/contracts/src/index";

const basePlan = {
  clientId: "client_demo",
  caseId: null,
  description: "Honorários fictícios",
  totalCents: 300_000,
  installmentCount: 6,
  firstDueOn: "2027-02-15",
  idempotencyKey: "plan_demo",
};

describe("contrato de entrada de honorários", () => {
  it("mantém planos existentes sem entrada compatíveis", () => {
    expect(HonorariumPlanCreateSchema.parse(basePlan)).toMatchObject({
      entryCents: 0,
      entryStatus: "planned",
      entryDueOn: null,
      entryReceivedOn: null,
    });
  });

  it("aceita entrada em aberto ou recebida com a data informada", () => {
    expect(HonorariumPlanCreateSchema.safeParse({
      ...basePlan,
      entryCents: 60_000,
      entryStatus: "planned",
      entryDueOn: "2027-01-20",
    }).success).toBe(true);
    expect(HonorariumPlanCreateSchema.safeParse({
      ...basePlan,
      entryCents: 60_000,
      entryStatus: "paid",
      entryReceivedOn: "2026-12-20",
    }).success).toBe(true);
  });

  it("exige saldo positivo por parcela e impede entrada igual ao contrato", () => {
    expect(HonorariumPlanCreateSchema.safeParse({ ...basePlan, entryCents: 300_000 }).success).toBe(false);
    expect(HonorariumPlanCreateSchema.safeParse({ ...basePlan, entryCents: 299_995 }).success).toBe(false);
  });

  it("exige data para entrada recebida e impede data de recebimento em aberto", () => {
    expect(HonorariumPlanCreateSchema.safeParse({ ...basePlan, entryCents: 1, entryStatus: "paid" }).success).toBe(false);
    expect(HonorariumPlanCreateSchema.safeParse({
      ...basePlan,
      entryCents: 1,
      entryStatus: "planned",
      entryReceivedOn: "2026-12-20",
    }).success).toBe(false);
  });

  it("versiona correções e exige data ao confirmar recebimento", () => {
    const expectedUpdatedAt = "2026-12-22T15:00:00.000Z";
    expect(HonorariumPlanDownPaymentUpdateSchema.safeParse({
      expectedUpdatedAt,
      status: "paid",
      receivedOn: "2026-12-20",
    }).success).toBe(true);
    expect(HonorariumPlanDownPaymentUpdateSchema.safeParse({
      expectedUpdatedAt,
      status: "paid",
      receivedOn: null,
    }).success).toBe(false);
  });
});
