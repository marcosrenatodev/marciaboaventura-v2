export type ProjectedInstallment = {
  installmentNo: number;
  installmentCount: number;
  amountCents: number;
  dueOn: string;
};

export type InstallmentStatus = "planned" | "paid" | "cancelled";
export type InstallmentDisplayState = "paid" | "cancelled" | "overdue" | "due_today" | "future" | "unscheduled";

const MAX_INSTALLMENTS = 36;

function parseCivilDate(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1000 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return { year, month, day };
}

/** Project monthly BRL installments from integer cents, anchored to the original day of month. */
export function projectHonorariumInstallments(totalCents: number, installmentCount: number, firstDueOn: string): ProjectedInstallment[] {
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) throw new RangeError("total_cents_must_be_a_positive_safe_integer");
  if (!Number.isInteger(installmentCount) || installmentCount < 1 || installmentCount > MAX_INSTALLMENTS) {
    throw new RangeError("installment_count_out_of_range");
  }
  if (totalCents < installmentCount) throw new RangeError("each_installment_must_be_positive");
  const firstDate = parseCivilDate(firstDueOn);
  if (!firstDate) throw new RangeError("first_due_on_must_be_a_valid_civil_date");

  const baseCents = Math.floor(totalCents / installmentCount);
  const remainderCents = totalCents - baseCents * installmentCount;
  return Array.from({ length: installmentCount }, (_, index) => {
    const monthIndex = firstDate.month - 1 + index;
    const year = firstDate.year + Math.floor(monthIndex / 12);
    const month = monthIndex % 12 + 1;
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const day = Math.min(firstDate.day, lastDay);
    return {
      installmentNo: index + 1,
      installmentCount,
      amountCents: baseCents + (index === installmentCount - 1 ? remainderCents : 0),
      dueOn: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    };
  });
}

/** Return the current civil date in the office timezone without depending on the device timezone. */
export function todayInSaoPaulo(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function installmentDisplayState(status: InstallmentStatus, dueOn: string | null | undefined, today: string): InstallmentDisplayState {
  if (status === "paid") return "paid";
  if (status === "cancelled") return "cancelled";
  if (!dueOn) return "unscheduled";
  if (dueOn < today) return "overdue";
  if (dueOn === today) return "due_today";
  return "future";
}
