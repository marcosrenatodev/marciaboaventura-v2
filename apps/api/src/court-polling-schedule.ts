import { CourtPollingScheduleSchema } from "../../../packages/contracts/src/index";
import type { z } from "zod";

type Schedule = z.infer<typeof CourtPollingScheduleSchema>;

export function weekdaysMask(weekdays: number[]) {
  return weekdays.reduce((mask, weekday) => mask | (1 << (weekday - 1)), 0);
}

export function scheduleFromRow(mask: number, time: string, timeZone: string): Schedule | null {
  if (!mask) return null;
  const weekdays = Array.from({ length: 7 }, (_, index) => index + 1)
    .filter((weekday) => (mask & weekdaysMask([weekday])) !== 0);
  return CourtPollingScheduleSchema.parse({ weekdays, time, timeZone });
}

export function localPollingClock(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const part = (name: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === name)?.value;
  const date = new Date(`${part("year")}-${part("month")}-${part("day")}T00:00:00Z`);
  const weekday = date.getUTCDay() || 7;
  return { date, weekday, mask: weekdaysMask([weekday]), time: `${part("hour")}:${part("minute")}` };
}

export function pollingWindow(now: Date, schedule: Schedule) {
  const clock = localPollingClock(now, schedule.timeZone);
  const windowOpen = schedule.weekdays.includes(clock.weekday) && clock.time >= schedule.time;
  const next = new Date(clock.date);
  if (clock.time >= schedule.time) next.setUTCDate(next.getUTCDate() + 1);
  while (!schedule.weekdays.includes(next.getUTCDay() || 7)) next.setUTCDate(next.getUTCDate() + 1);
  return { windowOpen, nextWindowOn: next.toISOString().slice(0, 10) };
}
