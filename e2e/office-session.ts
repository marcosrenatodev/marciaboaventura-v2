import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { E2E_API_BASE_URL, E2E_D1_DIR, E2E_SETUP_TOKEN, E2E_USER, E2E_WEB_BASE_URL } from "./constants";

function resetSyntheticRateLimits() {
  execFileSync("pnpm", ["exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", E2E_D1_DIR,
    "--command", "DELETE FROM rateLimit; DELETE FROM api_rate_limits;"], {
    cwd: resolve(process.cwd(), "apps/api"),
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
    stdio: "pipe",
  });
}

export async function signInOwner(page: Page, request: APIRequestContext) {
  resetSyntheticRateLimits();
  const setup = await request.post(`${E2E_API_BASE_URL}/api/setup/owner`, {
    headers: { Origin: E2E_WEB_BASE_URL, "CF-Connecting-IP": "203.0.113.244" },
    data: { name: E2E_USER.name, email: E2E_USER.email, password: E2E_USER.password, setupToken: E2E_SETUP_TOKEN },
  });
  expect([200, 409]).toContain(setup.status());
  await page.goto("/");
  const signInAction = page.getByRole("button", { name: /^Entrar com e-mail/u });
  await expect(signInAction).toBeVisible();
  await signInAction.click();
  await expect(page.getByLabel("E-mail", { exact: true })).toBeVisible();
  await page.getByLabel("E-mail", { exact: true }).fill(E2E_USER.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_USER.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByTestId("workspace-session-bar")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("workspace-session-bar")).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
}

export async function apiCookieHeader(page: Page) {
  const cookies = await page.context().cookies(E2E_API_BASE_URL);
  return cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
}

export async function dismissGuides(page: Page) {
  const skipTour = page.getByRole("button", { name: "Pular tour", exact: true });
  await skipTour.waitFor({ state: "visible", timeout: 1_000 }).catch(() => undefined);
  if (await skipTour.isVisible().catch(() => false)) {
    await skipTour.click();
    await expect(skipTour).toHaveCount(0);
  }

  for (const label of ["Fechar guia desta tela", "Fechar guia"]) {
    const closeGuide = page.getByRole("button", { name: label, exact: true });
    await closeGuide.waitFor({ state: "visible", timeout: 1_000 }).catch(() => undefined);
    if (!await closeGuide.isVisible().catch(() => false)) continue;
    await closeGuide.click();
    await expect(closeGuide).toHaveCount(0);
    break;
  }

  await expect(page.getByTestId("guided-tour-card")).toHaveCount(0);
  await expect(page.getByTestId("guided-screen-card")).toHaveCount(0);
}
