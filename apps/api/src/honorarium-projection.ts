export type ProjectedInstallment = { installmentNo: number; installmentCount: number; amountCents: number; dueOn: string };

function parseDateOnly(value: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new RangeError("invalid_date");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(0);
  probe.setUTCHours(0, 0, 0, 0);
  probe.setUTCFullYear(year, month - 1, day);
  if (year < 1 || probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
    throw new RangeError("invalid_date");
  }
  return { year, month, day };
}

function daysInMonth(year: number, monthIndex: number): number {
  const last = new Date(0);
  last.setUTCHours(0, 0, 0, 0);
  last.setUTCFullYear(year, monthIndex + 1, 0);
  return last.getUTCDate();
}

function formatDateOnly(year: number, monthIndex: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Pure civil-date projection shared by API validation and its offline tests. */
export function projectMonthlyInstallments(totalCents: number, count: number, firstDueOn: string): ProjectedInstallment[] {
  const anchor = parseDateOnly(firstDueOn);
  if (!Number.isSafeInteger(totalCents) || totalCents < 1 || !Number.isInteger(count) || count < 1 || count > 36 || totalCents < count) {
    throw new RangeError("invalid_installment_amount");
  }
  const base = Math.floor(totalCents / count);
  const remainder = totalCents % count;
  const startMonth = anchor.year * 12 + anchor.month - 1;
  return Array.from({ length: count }, (_, index) => {
    const monthNumber = startMonth + index;
    const year = Math.floor(monthNumber / 12);
    const monthIndex = monthNumber - year * 12;
    if (year < 1 || year > 9999) throw new RangeError("date_out_of_range");
    const day = Math.min(anchor.day, daysInMonth(year, monthIndex));
    return {
      installmentNo: index + 1,
      installmentCount: count,
      amountCents: base + (index === count - 1 ? remainder : 0),
      dueOn: formatDateOnly(year, monthIndex, day),
    };
  });
}

export function saoPauloDateOnly(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}
