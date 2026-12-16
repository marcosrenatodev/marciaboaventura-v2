import { useCallback, useMemo, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useWorkData } from "@/work-api";

type Page = Awaited<ReturnType<ReturnType<typeof useWorkData>["readAgenda"]>>;
const civil = (date: Date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");

export function interval(from: string, count: number) {
  const start = new Date(from + "T00:00:00");
  const end = new Date(start);
  end.setDate(start.getDate() + count);
  return { from, until: civil(end), startsAt: start.toISOString(), endsAt: end.toISOString() };
}

export function useAgendaWindow(mode: "calendar" | "today", from: string, enabled: boolean) {
  const { readAgenda, sessionInfo, tasks, appointments, financialRevision } = useWorkData();
  const [revision, retry] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: Page; failed?: boolean }>();
  const key = enabled && sessionInfo ? [sessionInfo.tenant.id, sessionInfo.user.id, mode, from, revision].join("/") : "";
  const money = mode === "today" ? financialRevision : null;
  const params = useMemo(() => ({
    mode, ...interval(from, mode === "today" ? 1 : 42),
    // Use the same request for a render-only change, invalidate on a confirmed write.
    revision: [tasks, appointments, money],
  }), [mode, from, tasks, appointments, money]);
  useFocusEffect(useCallback(() => {
    if (!key) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
      setResult({ key, failed: true });
    }, 15000);
    async function load() {
      const { from, until, startsAt, endsAt, mode } = params;
      const input = { from, until, startsAt, endsAt, mode };
      const data = await readAgenda(input, controller.signal);
      while (data.next && !controller.signal.aborted) {
        const page = await readAgenda({ ...input, after: data.next }, controller.signal);
        if (page.next && page.next.appointment === data.next.appointment && page.next.task === data.next.task) throw new Error();
        data.tasks.push(...page.tasks);
        data.appointments.push(...page.appointments);
        data.next = page.next;
      }
      if (!controller.signal.aborted) setResult({ key, data });
    }
    setResult({ key });
    void load().catch(() => {
      if (!controller.signal.aborted) setResult({ key, failed: true });
    }).finally(() => clearTimeout(timeout));
    return () => { clearTimeout(timeout); controller.abort(); };
    // A confirmed mutation invalidates the affected period even if the date is unchanged.
  }, [key, params, readAgenda]));
  const current = key && result?.key === key ? result : undefined;
  return { data: current?.data, failed: current?.failed, pending: !!key && !current?.data && !current?.failed,
    retry: () => retry(v => v + 1) };
}

// The calendar needs every marker in its visible interval. The list only needs one page at a time.
export function useAgendaList(tab: "tasks" | "calendar", search: string, onlyOpen: boolean, enabled: boolean, itemId?: string) {
  const { readAgenda, tasks, appointments, sessionInfo } = useWorkData();
  const records = tab === "tasks" ? tasks : appointments;
  const term = search.trim().replace(/\s+/g, " ");
  const [revision, bump] = useState(0);
  const tenant = sessionInfo?.tenant.id;
  const user = sessionInfo?.user.id;
  const query = useMemo(() => enabled && tenant && (itemId || records.length >= 100)
    ? { tenant, user, records, revision, tab, term, onlyOpen, itemId } : null,
  [enabled, tenant, user, records, revision, tab, term, onlyOpen, itemId]);
  const [result, setResult] = useState<{ query: typeof query; page?: Page; pending?: boolean; failed?: boolean }>();
  const active = useRef<AbortController | null>(null);

  const request = useCallback((previous?: Page) => {
    if (!query || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setResult({ query, page: previous, pending: true });
    const timer = setTimeout(() => {
      if (active.current !== controller) return;
      active.current = null;
      controller.abort();
      setResult({ query, page: previous, failed: true });
    }, 15000);
    const task = query.tab === "tasks";
    void readAgenda({
      mode: task ? "tasks" : "appointments", ...interval(civil(new Date()), 1),
      ...(query.itemId ? { itemId: query.itemId } : {
        term: query.term || undefined, openOnly: task && query.onlyOpen, after: previous?.next ?? undefined,
      }),
    }, controller.signal).then(page => {
      if (controller.signal.aborted) return;
      if (previous) {
        page.tasks = [...previous.tasks, ...page.tasks];
        page.appointments = [...previous.appointments, ...page.appointments];
      }
      setResult({ query, page });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ query, page: previous, failed: true });
    }).finally(() => {
      clearTimeout(timer);
      if (active.current === controller) active.current = null;
    });
  }, [query, readAgenda]);

  useFocusEffect(useCallback(() => {
    if (!query) return;
    const timer = setTimeout(() => request(), query.term && !query.itemId ? 300 : 0);
    return () => { clearTimeout(timer); active.current?.abort(); active.current = null; };
  }, [query, request]));
  const state = query && query === result?.query ? result : undefined;
  return {
    page: state?.page, pending: !!query && (!state || state.pending), failed: state?.failed,
    retry: () => state?.page ? request(state.page) : bump(value => value + 1),
    more: state?.page?.next ? () => request(state.page) : undefined,
  };
}
