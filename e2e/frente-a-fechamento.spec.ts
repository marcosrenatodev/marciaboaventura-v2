import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { E2E_API_BASE_URL, E2E_SETUP_TOKEN, E2E_USER } from "./constants";

const evidenceDirectory = resolve(".local/visual-review/execucao-lovable/fechamento-validacao");

async function saveEvidence(page: Page, testInfo: TestInfo, name: string) {
  await page.evaluate(() => new Promise<void>((resolveFrame) => requestAnimationFrame(() => requestAnimationFrame(() => resolveFrame()))));
  const image = await page.screenshot({ fullPage: true, animations: "disabled" });
  const filename = `${name}-${testInfo.project.name}.png`;
  await mkdir(evidenceDirectory, { recursive: true });
  await writeFile(resolve(evidenceDirectory, filename), image);
  await testInfo.attach(filename, { body: image, contentType: "image/png" });
}

async function saveAccessibilityTree(page: Page, testInfo: TestInfo, name: string) {
  const snapshot = await page.locator("body").ariaSnapshot();
  const filename = `${name}-${testInfo.project.name}.aria.yml`;
  await mkdir(evidenceDirectory, { recursive: true });
  await writeFile(resolve(evidenceDirectory, filename), snapshot + "\n");
  await testInfo.attach(filename, { body: Buffer.from(snapshot), contentType: "text/yaml" });
}

async function expectNoHorizontalOverflow(page: Page, width: number) {
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(dimensions.viewport).toBe(width);
  expect(dimensions.content, JSON.stringify(dimensions)).toBeLessThanOrEqual(dimensions.viewport + 1);
}

async function openMobileArea(page: Page, label: string) {
  await page.getByRole("button", { name: "Mais áreas", exact: true }).click();
  await page.getByRole("dialog", { name: "Mais áreas" }).getByRole("button", { name: label, exact: true }).click();
}

test("Fechamento A: viewports, árvore acessível, foco e navegação por teclado", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.stack ?? error.message));

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
    { width: 360, height: 740 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Acesse o escritório", exact: true })).toBeVisible({ timeout: 20_000 });
    const logo = page.getByRole("img", { name: "Logotipo MB Advocacia de Márcia Boaventura" });
    await expect(logo).toBeVisible();
    await expect(page.getByRole("button", { name: /Entrar com e-mail/u })).toBeVisible();
    await expectNoHorizontalOverflow(page, viewport.width);
    await saveEvidence(page, testInfo, `fechamento-acesso-${viewport.width}x${viewport.height}`);
    if (viewport.width === 1440) await saveAccessibilityTree(page, testInfo, "fechamento-acesso");
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Acesse o escritório", exact: true })).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("Tab");
  const firstFocused = await page.evaluate(() => ({
    label: document.activeElement?.getAttribute("aria-label"),
    role: document.activeElement?.getAttribute("role"),
    outline: document.activeElement ? getComputedStyle(document.activeElement).outlineStyle : null,
    borderColor: document.activeElement ? getComputedStyle(document.activeElement).borderColor : null,
  }));
  expect(firstFocused.label).toMatch(/Entrar com e-mail/u);
  await writeFile(resolve(evidenceDirectory, `fechamento-teclado-${testInfo.project.name}.json`), JSON.stringify(firstFocused, null, 2));
  await saveEvidence(page, testInfo, "fechamento-acesso-foco-teclado");

  await page.getByRole("button", { name: "Explorar demonstração local" }).click();
  await expect(page.getByRole("heading", { name: /^(Bom dia|Boa tarde|Boa noite), Márcia$/u })).toBeVisible();
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
    { width: 360, height: 740 },
  ]) {
    await page.setViewportSize(viewport);
    await expectNoHorizontalOverflow(page, viewport.width);
    await saveEvidence(page, testInfo, `fechamento-hoje-${viewport.width}x${viewport.height}`);
    if (viewport.width === 1440) {
      const railToday = page.getByRole("tablist", { name: "Áreas do escritório" }).getByRole("tab", { name: "Hoje", exact: true });
      await railToday.focus();
      await expect(railToday).toBeFocused();
      await saveEvidence(page, testInfo, "fechamento-rail-foco-1440x900");
      await saveAccessibilityTree(page, testInfo, "fechamento-hoje");
    } else {
      await page.getByRole("button", { name: "Mais áreas", exact: true }).click();
      const menu = page.getByRole("dialog", { name: "Mais áreas" });
      await expect(menu).toBeVisible();
      await expectNoHorizontalOverflow(page, viewport.width);
      await saveEvidence(page, testInfo, `fechamento-menu-mais-${viewport.width}x${viewport.height}`);
      await saveAccessibilityTree(page, testInfo, `fechamento-menu-mais-${viewport.width}`);
      const firstItem = menu.getByRole("button", { name: "Arquivos", exact: true });
      await firstItem.focus();
      await expect(firstItem).toBeFocused();
      const itemFocus = await firstItem.evaluate((element) => ({
        borderColor: getComputedStyle(element).borderColor,
        borderWidth: getComputedStyle(element).borderWidth,
        outlineStyle: getComputedStyle(element).outlineStyle,
      }));
      expect(itemFocus.borderColor).not.toBe("rgba(0, 0, 0, 0)");
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Mais áreas", exact: true })).toBeFocused();
    }
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await openMobileArea(page, "Pesquisa");
  await expect(page.getByRole("heading", { name: "Pesquisa jurídica", exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page, 390);
  await saveEvidence(page, testInfo, "fechamento-pesquisa-390x844");
  await saveAccessibilityTree(page, testInfo, "fechamento-pesquisa");

  expect(pageErrors, JSON.stringify(pageErrors)).toEqual([]);
});

test("Fechamento A: reflow com largura CSS equivalente a zoom 200%", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "A emulação de desktop só se aplica ao projeto Chromium desktop.");
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Acesse o escritório", exact: true })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Explorar demonstração local" }).click();
  await expect(page.getByRole("heading", { name: /^(Bom dia|Boa tarde|Boa noite), Márcia$/u })).toBeVisible();

  await page.setViewportSize({ width: 720, height: 450 });
  await expect.poll(() => page.evaluate(() => innerWidth)).toBe(720);
  await expectNoHorizontalOverflow(page, 720);
  await saveEvidence(page, testInfo, "fechamento-hoje-largura-zoom-200-equivalente-720x450");
  await openMobileArea(page, "Pesquisa");
  await expect(page.getByRole("heading", { name: "Pesquisa jurídica", exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page, 720);
  await saveEvidence(page, testInfo, "fechamento-pesquisa-largura-zoom-200-equivalente-720x450");
  await saveAccessibilityTree(page, testInfo, "fechamento-pesquisa-zoom-200-equivalente");
});

test("Fechamento A: login direto preserva o destino sem e com sessão", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  const sessionRequests: Array<{ status: number | null; method: string }> = [];
  page.on("pageerror", (error) => pageErrors.push(error.stack ?? error.message));
  page.on("request", (requestEvent) => {
    const url = new URL(requestEvent.url());
    if (url.pathname === "/api/auth/get-session") sessionRequests.push({ status: null, method: requestEvent.method() });
  });
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.pathname !== "/api/auth/get-session") return;
    const requestIndex = sessionRequests.findIndex((item) => item.status === null);
    if (requestIndex >= 0) sessionRequests[requestIndex] = { ...sessionRequests[requestIndex], status: response.status() };
  });

  const setup = await request.post(`${E2E_API_BASE_URL}/api/setup/owner`, {
    headers: { Origin: process.env.MARCIA_E2E_WEB_BASE_URL ?? "http://127.0.0.1:8081", "Sec-Fetch-Site": "same-origin", "CF-Connecting-IP": "203.0.113.47" },
    data: { name: E2E_USER.name, email: E2E_USER.email, password: E2E_USER.password, setupToken: E2E_SETUP_TOKEN },
  });
  expect([200, 409]).toContain(setup.status());

  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Entrar", exact: true })).toBeVisible({ timeout: 20_000 });
  expect(new URL(page.url()).pathname).toBe("/login");
  const unauthenticatedSessionRequests = sessionRequests.length;
  expect(unauthenticatedSessionRequests).toBeGreaterThanOrEqual(1);
  await saveEvidence(page, testInfo, "fechamento-login-direto-sem-sessao");

  await page.getByLabel("E-mail", { exact: true }).fill(E2E_USER.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_USER.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByTestId("workspace-session-bar")).toBeVisible({ timeout: 20_000 });
  const beforeActiveDirectLoad = sessionRequests.length;
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: /^Boa (?:dia|tarde|noite), Márcia\.?$/u })).toBeVisible({ timeout: 20_000 });
  expect(new URL(page.url()).pathname).not.toBe("/login");
  const activeDirectSessionRequests = sessionRequests.slice(beforeActiveDirectLoad);
  expect(activeDirectSessionRequests.length).toBeGreaterThanOrEqual(1);
  expect(activeDirectSessionRequests.length).toBeLessThanOrEqual(2);
  expect(pageErrors, JSON.stringify(pageErrors)).toEqual([]);

  await mkdir(evidenceDirectory, { recursive: true });
  await writeFile(resolve(evidenceDirectory, `fechamento-login-direto-${testInfo.project.name}.json`), JSON.stringify({
    unauthenticatedRoute: "/login",
    activeSessionRedirectRoute: new URL(page.url()).pathname,
    sessionRequestsBeforeSignIn: sessionRequests.slice(0, unauthenticatedSessionRequests),
    sessionRequestsAfterDirectActiveLoad: activeDirectSessionRequests,
    pageErrors,
  }, null, 2) + "\n");
  await saveEvidence(page, testInfo, "fechamento-login-direto-com-sessao");
});
