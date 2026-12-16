import { expect, test } from "@playwright/test";
import { E2E_API_BASE_URL } from "./constants";
import { dismissGuides, signInOwner } from "./office-session";
import { queryP00D1 } from "./plano15-p00-fixture";

test("Hoje abre só pendências salvas, e o calendário recupera a publicação conferida", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000);
  const reads: string[] = [];
  page.on("request", event => {
    const url = new URL(event.url());
    if (url.origin === new URL(E2E_API_BASE_URL).origin) reads.push(url.pathname);
  });
  await signInOwner(page, request);
  await dismissGuides(page);
  const session = await page.request.get(E2E_API_BASE_URL + "/api/session");
  expect(session.status()).toBe(200);
  const { tenant, user } = await session.json() as { tenant: { id: string }; user: { id: string } };
  for (const id of [tenant.id, user.id]) expect(id).toMatch(/^[A-Za-z0-9_-]+$/);
  const key = "review-" + testInfo.project.name + "-" + Date.now();
  const stamp = "2026-02-06T12:00:00.000Z";
  const fields = "'" + stamp + "','" + stamp + "','" + user.id + "','" + user.id + "'";
  const title = "Conferência fictícia " + testInfo.project.name;
  const taskDay = testInfo.project.name === "mobile-chromium" ? "2099-02-07" : "2099-02-06";
  queryP00D1(`INSERT INTO court_cases (tenant_id,case_id,court_name,jurisdiction,label,status,created_at,updated_at,created_by_user_id,updated_by_user_id)
    VALUES ('${tenant.id}','${key}','Tribunal de demonstração','PR','${title}','active',${fields});
    INSERT INTO court_publications (tenant_id,case_id,source_hash,source_environment,communication_type,available_on,first_seen_at,last_seen_at) VALUES
    ('${tenant.id}','${key}','syntheticPublication001','production','Comunicado fictício','2026-02-06','${stamp}','${stamp}'),
    ('${tenant.id}','${key}','syntheticPublication002','homologation','Teste de homologação','2026-02-06','${stamp}','${stamp}');
    INSERT INTO tasks (tenant_id,task_id,title,scheduled_on,case_id,origin_case_id,origin_hash,created_at,updated_at,created_by_user_id,updated_by_user_id)
    VALUES ('${tenant.id}','${key}','Analisar comunicado','${taskDay}','${key}','${key}','syntheticPublication001',${fields});`);
  await page.reload();
  await dismissGuides(page);
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  const pending = page.getByRole("button", { name: "Conferir 1 publicação", exact: true });
  await expect(pending).toBeVisible();
  expect(reads).not.toContain("/api/legal-researches");
  expect(reads).not.toContain("/api/social-drafts");
  await page.screenshot({ path: testInfo.outputPath("hoje-djen.png"), fullPage: true });
  await pending.click();
  await dismissGuides(page);
  await expect(page.getByRole("heading", { name: "Publicações para conferir" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Comunicado fictício" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Teste de homologação" })).toHaveCount(0);
  await page.getByRole("button", { name: "Marcar publicação como conferida" }).click();
  await expect(page.getByText("Marcada como conferida internamente.")).toBeVisible();
  await page.getByRole("button", { name: "Ver histórico completo" }).click();
  await expect(page.getByRole("button", { name: "Teste de homologação" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("Compromissos de hoje", { exact: true })).toBeVisible();
  await expect(pending).toHaveCount(0);

  await page.goto(`/agenda?day=${taskDay}`);
  await dismissGuides(page);
  await page.getByRole("button", { name: "Ver publicação de origem", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Publicação de origem" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Voltar para pendentes de conferência" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Teste de homologação" })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("agenda-origem.png"), fullPage: true });
  expect(reads.filter(path => path.endsWith("/sync"))).toEqual([]);
});
