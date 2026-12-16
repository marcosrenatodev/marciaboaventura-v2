import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { E2E_API_BASE_URL, E2E_USER, E2E_WEB_BASE_URL } from "./constants";
import isolationUser from "./isolation-user.json" with { type: "json" };
import { apiCookieHeader, dismissGuides, signInOwner } from "./office-session";
import { queryP00D1, seedPlan15P00Fixture } from "./plano15-p00-fixture";

type SearchResult = { type: string; id: string; title: string; detail: string; archived: boolean };

test("P00/P03: busca o processo 137 e vincula-o no Financeiro por busca remota", async ({ page, request }, testInfo) => {
  test.setTimeout(150_000);
  await signInOwner(page, request);
  const cookie = await apiCookieHeader(page);
  const owner = queryP00D1("SELECT membership.tenant_id, membership.user_id FROM tenant_memberships membership " +
    "JOIN user account ON account.id = membership.user_id WHERE account.email = '" + E2E_USER.email + "'")[0];
  expect(owner?.tenant_id).toBeTruthy();
  expect(owner?.user_id).toBeTruthy();
  const fixture = seedPlan15P00Fixture(String(owner!.tenant_id), String(owner!.user_id), E2E_USER.email, isolationUser.email);
  const targetClientId = "p15-p00-client-003";

  const searchRequest = async (data: Record<string, unknown>) => {
    const response = await request.post(`${E2E_API_BASE_URL}/api/workspace-search`, {
      headers: { Cookie: cookie, Origin: E2E_WEB_BASE_URL },
      data,
    });
    expect(response.status(), await response.text()).toBe(200);
    return (await response.json() as { item: { items: SearchResult[]; nextCursor: string | null } }).item;
  };
  const common = { term: "P00 processo 137", purpose: "link", scope: "all", types: ["case"], includeArchived: false };
  const noClientFilter = await searchRequest(common);
  const matchingClientFilter = await searchRequest({ ...common, caseClientId: targetClientId });
  const differentClientFilter = await searchRequest({ ...common, caseClientId: "p15-p00-client-004" });
  expect(noClientFilter.items.map((item) => item.id)).toEqual([fixture.targetCaseId]);
  expect(matchingClientFilter.items.map((item) => item.id)).toEqual([fixture.targetCaseId]);
  expect(differentClientFilter.items).toEqual([]);

  // Exercise the current seven-type find query, including the finance and document SQL sources.
  const sevenTypes = await searchRequest({
    term: "P00", purpose: "find", scope: "all",
    types: ["client", "matter", "case", "task", "appointment", "financial", "document"],
    includeArchived: false,
  });
  expect(sevenTypes.items.length).toBeGreaterThan(0);
  expect(sevenTypes.items.every((item) => !("notes" in item) && !("tenantId" in item))).toBe(true);

  const listRequests: string[] = [];
  const officeSearchRequests: Array<{ term: string; types: string[]; caseClientId?: string }> = [];
  page.on("request", (event) => {
    const url = new URL(event.url());
    if (url.origin !== E2E_API_BASE_URL) return;
    if (event.method() === "GET" && url.pathname === "/api/court-cases") listRequests.push(url.pathname + url.search);
    if (event.method() === "POST" && url.pathname === "/api/workspace-search") {
      const body = event.postDataJSON() as { term?: string; types?: string[]; caseClientId?: string };
      officeSearchRequests.push({ term: body.term ?? "", types: body.types ?? [], caseClientId: body.caseClientId });
    }
  });

  await page.goto("/processos");
  await dismissGuides(page);
  await expect(page.getByRole("heading", { name: "Processos, assuntos e clientes", exact: true })).toBeVisible();
  await page.getByTestId("court-case-scope-picker-trigger").click();
  await page.getByRole("option", { name: "Todos do escritório", exact: true }).click();
  await expect(page.getByText("50 processos", { exact: true })).toBeVisible({ timeout: 20_000 });
  const requestsBeforeRemoteSearch = listRequests.length;
  const processesSearch = page.getByLabel("Buscar processos cadastrados", { exact: true });
  await processesSearch.fill("P00 processo 137");
  const targetButton = page.getByRole("button", { name: `Abrir ficha do processo: ${fixture.targetCaseTitle}`, exact: true });
  await expect(targetButton).toBeVisible({ timeout: 20_000 });
  expect(officeSearchRequests.some((item) => item.term === "P00 processo 137" && item.types.includes("case"))).toBe(true);
  expect(listRequests.length).toBe(requestsBeforeRemoteSearch);
  await targetButton.click();
  await expect(page.getByTestId("court-case-detail")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: fixture.targetCaseTitle, exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Ver financeiro filtrado por este processo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Financeiro", exact: true }).first()).toBeVisible();
  await dismissGuides(page);
  await page.getByRole("button", { name: "Novo lançamento", exact: true }).click();
  await expect(page.getByTestId("finance-entry-dialog")).toBeVisible();

  await page.getByTestId("finance-client-picker-trigger").click();
  const clientSearch = page.getByTestId("finance-client-picker-search");
  await expect(clientSearch).toBeVisible();
  await clientSearch.fill("Educação Ipê");
  await page.getByRole("option", { name: fixture.deepAccentClientTitle, exact: true }).click();

  const requestsBeforeFinanceSearch = listRequests.length;
  await page.getByTestId("finance-case-picker-trigger").click();
  const caseSearch = page.getByTestId("finance-case-picker-search");
  await expect(caseSearch).toBeVisible();
  const filteredUiSearch = page.waitForRequest((event) => {
    if (event.method() !== "POST" || new URL(event.url()).pathname !== "/api/workspace-search") return false;
    const body = event.postDataJSON() as { term?: string; types?: string[]; caseClientId?: string };
    return body.term === "P00 processo 137" && body.types?.length === 1 && body.types[0] === "case"
      && body.caseClientId === targetClientId;
  });
  await caseSearch.fill("P00 processo 137");
  await filteredUiSearch;
  const financialSearch = officeSearchRequests.find((item) => item.term === "P00 processo 137" && item.types.length === 1 && item.types[0] === "case"
    && item.caseClientId === targetClientId);
  await expect(page.getByRole("option", { name: fixture.targetCaseTitle, exact: true })).toBeVisible({ timeout: 20_000 });
  expect(financialSearch).toBeTruthy();
  expect(listRequests.length).toBe(requestsBeforeFinanceSearch);
  await page.getByRole("option", { name: fixture.targetCaseTitle, exact: true }).click();
  await expect(page.getByRole("combobox", { name: `Processo (opcional): ${fixture.targetCaseTitle}`, exact: true })).toBeVisible();

  const evidenceDirectory = resolve(".local/visual-review/plano-15/P00/playwright", testInfo.project.name === "mobile-chromium" ? "final-mobile" : "final-desktop");
  await mkdir(evidenceDirectory, { recursive: true });
  await page.screenshot({ path: join(evidenceDirectory, "p00-finance-process-137-selected.png"), fullPage: true, animations: "disabled" });
});
