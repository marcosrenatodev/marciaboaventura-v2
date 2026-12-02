import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { E2E_API_BASE_URL, E2E_SETUP_TOKEN, E2E_USER, E2E_WEB_BASE_URL } from "./constants";
import { freshTotp } from "./totp";

type NavigationProbeEntry = { method: "pushState" | "replaceState"; pathname: string; stack: string[] };
declare global {
  interface Window { __marciaAuthNavigationProbe?: NavigationProbeEntry[]; }
}

// TOTP seeds and recovery codes are credentials. Never collect screenshots,
// videos, or traces from this flow, including on failure.
test.use({
  screenshot: "off",
  trace: "off",
  video: "off",
});

async function signIn(page: Page, password = E2E_USER.password) {
  await page.goto("/login");
  await page.getByRole("heading", { name: "Entrar" }).waitFor();
  await page.getByRole("textbox", { name: "E-mail" }).fill(E2E_USER.email);
  await page.getByRole("textbox", { name: "Senha", exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

async function skipGuidedTour(page: Page) {
  const tour = page.getByTestId("guided-tour-card");
  await tour.waitFor({ state: "visible", timeout: 1_500 }).catch(() => undefined);
  const skip = page.getByRole("button", { name: "Pular tour" });
  if (await skip.isVisible().catch(() => false)) {
    await skip.click();
    await expect(tour).toHaveCount(0);
  }
}

async function ensureSyntheticOwner(request: APIRequestContext) {
  const response = await request.post(`${E2E_API_BASE_URL}/api/setup/owner`, {
    headers: { Origin: E2E_WEB_BASE_URL },
    data: {
      name: E2E_USER.name,
      email: E2E_USER.email,
      password: E2E_USER.password,
      setupToken: E2E_SETUP_TOKEN,
    },
  });
  if (response.status() !== 200 && response.status() !== 409) {
    throw new Error("Could not prepare the isolated synthetic owner account for the MFA journey.");
  }
}

async function openSecuritySettings(page: Page) {
  await page.goto("/seguranca");
  await expect(page.getByRole("heading", { name: "Segurança da conta" })).toBeVisible();
}

async function logout(page: Page) {
  const sessionResponses: Array<{ response: import("@playwright/test").Response; startedAt: number }> = [];
  const captureSessionResponse = (response: import("@playwright/test").Response) => {
    const url = new URL(response.url());
    if (url.pathname !== "/api/auth/get-session" || response.request().method() !== "GET") return;
    sessionResponses.push({ response, startedAt: response.request().timing().startTime });
  };
  page.on("response", captureSessionResponse);
  const signOutResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/auth/sign-out" && response.request().method() === "POST";
  });
  await page.getByRole("button", { name: "Sair da conta" }).click();
  const signOut = await signOutResponse;
  expect(signOut.status()).toBe(200);
  const signOutTiming = signOut.request().timing();
  const signOutFinishedAt = signOutTiming.startTime + Math.max(0, signOutTiming.responseEnd);
  const clearedSession = sessionResponses.find((item) => item.startedAt >= signOutFinishedAt)?.response
    ?? await page.waitForResponse((response) => {
      const url = new URL(response.url());
      if (url.pathname !== "/api/auth/get-session" || response.request().method() !== "GET") return false;
      return response.request().timing().startTime >= signOutFinishedAt;
    });
  page.off("response", captureSessionResponse);
  expect(await clearedSession.json()).toBeNull();
  await expect(page.getByRole("heading", { name: "Acesse o escritório" })).toBeVisible();
  await expect(page.getByTestId("workspace-session-bar")).toHaveCount(0);
}

async function fillSensitive(field: Locator, value: string, label: string) {
  try {
    await field.fill(value);
  } catch {
    throw new Error(`Could not enter the ${label} in the account flow.`);
  }
}

async function codesOnScreen(page: Page): Promise<string[]> {
  const visibleCodes = page.getByTestId("two-factor-backup-code");
  await expect(visibleCodes).toHaveCount(10);
  const values = await visibleCodes.allTextContents();
  if (values.length !== 10 || values.some((value) => !value.trim())) {
    throw new Error("The account screen did not show the expected recovery-code set.");
  }
  return values.map((value) => value.trim());
}

async function useBackupCodeAtLogin(page: Page, code: string) {
  await expect(page.getByRole("heading", { name: "Confirmar acesso" })).toBeVisible();
  const field = page.getByRole("textbox", { name: "Código de recuperação" });
  if (!(await field.count())) {
    await page.getByRole("button", { name: "Usar código de recuperação" }).click();
  }
  await fillSensitive(field, code, "recovery code");
  await page.getByRole("button", { name: "Confirmar código" }).click();
}

test("configura e protege a conta com TOTP e códigos de recuperação", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000);
  const authTraffic: string[] = [];
  const authGuardTrace: string[] = [];
  const navigationTrail: string[] = [];
  let pageErrorCount = 0;
  await page.addInitScript(() => {
    const events: NavigationProbeEntry[] = [];
    window.__marciaAuthNavigationProbe = events;
    for (const method of ["pushState", "replaceState"] as const) {
      const original = history[method].bind(history);
      history[method] = ((data: unknown, unused: string, url?: string | URL | null) => {
        let pathname = location.pathname;
        if (url) {
          try { pathname = new URL(String(url), location.href).pathname; } catch { /* Keep pathname only. */ }
        }
        events.push({
          method,
          pathname,
          stack: (new Error().stack ?? "").split("\n").slice(2, 7).map((line) => line.replace(/https?:\/\/[^/\s]+/gu, "<bundle>")),
        });
        return original(data, unused, url);
      }) as History[typeof method];
    }
  });
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) navigationTrail.push(new URL(frame.url()).pathname);
  });
  page.on("console", (message) => {
    if (message.text().startsWith("[auth-route-guard] ")) authGuardTrace.push(message.text());
  });
  page.on("pageerror", () => { pageErrorCount += 1; });
  page.on("response", async (response) => {
    const url = new URL(response.url());
    if (url.pathname === "/api/auth/sign-in/email" || url.pathname === "/api/auth/get-session") {
      const body = await response.json().catch(() => null) as Record<string, unknown> | null;
      const nestedData = body?.data && typeof body.data === "object" ? body.data as Record<string, unknown> : null;
      const facts = url.pathname.endsWith("sign-in/email")
        ? `twoFactorRedirect=${nestedData?.twoFactorRedirect === true || body?.twoFactorRedirect === true};keys=${Object.keys(body ?? {}).sort().join(",")}`
        : `hasSession=${Boolean(body && typeof body.session === "object" && body.session)};twoFactorEnabled=${body && typeof body.user === "object" && body.user ? (body.user as Record<string, unknown>).twoFactorEnabled === true : false}`;
      authTraffic.push(`${response.request().method()} ${url.pathname} ${response.status()} ${facts}`);
    }
  });
  page.on("requestfailed", (requestEvent) => {
    const url = new URL(requestEvent.url());
    if (url.pathname === "/api/auth/sign-in/email" || url.pathname === "/api/auth/get-session") {
      authTraffic.push(`${requestEvent.method()} ${url.pathname} failed:${requestEvent.failure()?.errorText ?? "unknown"}`);
    }
  });
  await ensureSyntheticOwner(request);
  await signIn(page);
  try {
    await expect(page.getByTestId("workspace-session-bar")).toBeVisible({ timeout: 15_000 });
  } catch (error) {
    console.info("AUTH_MFA_SESSION_TRAFFIC", JSON.stringify(authTraffic));
    throw error;
  }
  await skipGuidedTour(page);
  await openSecuritySettings(page);

  // Make this journey repeatable if an earlier run was interrupted while the
  // synthetic account was still logged in with MFA enabled.
  if (await page.getByText(/Ativa: além da senha/).count()) {
    await page.getByLabel("Senha atual").first().fill(E2E_USER.password);
    await page.getByRole("button", { name: "Desativar proteção em duas etapas" }).click();
    await expect(page.getByText("Proteção em duas etapas desativada.")).toBeVisible();
  }

  const enrollmentPassword = page.getByLabel("Senha atual").first();
  await enrollmentPassword.fill(E2E_USER.password);
  const enrollmentButton = page.getByRole("button", { name: "Configurar autenticador" });
  await expect(enrollmentButton).toBeEnabled();
  await enrollmentButton.click();
  const secret = (await page.getByTestId("totp-enrollment-secret").textContent())?.trim() ?? "";
  if (!/^[A-Z2-7]{16,}$/.test(secret)) throw new Error("The account screen did not show a valid authenticator setup key.");
  const originalCodes = await codesOnScreen(page);
  await page.getByRole("checkbox", { name: "Confirmei que guardei os códigos de recuperação" }).click();

  const activationCode = await freshTotp(page, secret);
  const invalidActivationCode = String((Number(activationCode) + 1) % 1_000_000).padStart(6, "0");
  await fillSensitive(page.getByLabel("Código de seis dígitos do autenticador"), invalidActivationCode, "authenticator code");
  await page.getByRole("button", { name: "Confirmar e ativar" }).click();
  await expect(page.getByText(/O código não foi aceito/)).toBeVisible();
  await fillSensitive(page.getByLabel("Código de seis dígitos do autenticador"), await freshTotp(page, secret), "authenticator code");
  await page.getByRole("button", { name: "Confirmar e ativar" }).click();
  await expect(page.getByText("Proteção em duas etapas ativada para esta conta.")).toBeVisible();

  const sessionCookie = (await page.context().cookies(E2E_API_BASE_URL))
    .map(({ name, value }) => `${name}=${value}`).join("; ");
  const enabledSession = await request.get(`${E2E_API_BASE_URL}/api/auth/get-session`, {
    headers: { Cookie: sessionCookie },
  });
  expect(enabledSession.status()).toBe(200);
  const enabledSessionBody = await enabledSession.json() as { user?: { twoFactorEnabled?: unknown } };
  expect(enabledSessionBody.user?.twoFactorEnabled).toBe(true);

  await logout(page);
  authTraffic.length = 0;
  await signIn(page);
  try {
    await expect(page.getByRole("heading", { name: "Confirmar acesso" })).toBeVisible({ timeout: 15_000 });
  } catch (error) {
    console.info("AUTH_MFA_SECOND_LOGIN_TRAFFIC", JSON.stringify(authTraffic));
    const historyMutations = await page.evaluate(() => window.__marciaAuthNavigationProbe ?? []);
    console.info("AUTH_MFA_SECOND_LOGIN_ROUTE", JSON.stringify({ pathname: new URL(page.url()).pathname, navigationTrail, authGuardTrace, historyMutations }));
    throw error;
  }
  const loginCode = await freshTotp(page, secret);
  await fillSensitive(page.getByLabel("Código do autenticador"), String((Number(loginCode) + 1) % 1_000_000).padStart(6, "0"), "authenticator code");
  await page.getByRole("button", { name: "Confirmar código" }).click();
  await expect(page.getByText(/Código não aceito/)).toBeVisible();
  await fillSensitive(page.getByLabel("Código do autenticador"), await freshTotp(page, secret), "authenticator code");
  await page.getByRole("button", { name: "Confirmar código" }).click();
  await expect(page.getByTestId("workspace-session-bar")).toBeVisible();

  await logout(page);
  await signIn(page);
  await useBackupCodeAtLogin(page, originalCodes[0]!);
  await expect(page.getByTestId("workspace-session-bar")).toBeVisible();

  await openSecuritySettings(page);
  await page.getByLabel("Senha atual").first().fill(E2E_USER.password);
  await page.getByRole("button", { name: "Gerar novos códigos de recuperação" }).click();
  const regeneratedCodes = await codesOnScreen(page);
  if (new Set(regeneratedCodes).size !== 10 || regeneratedCodes.some((code) => originalCodes.includes(code))) {
    throw new Error("Recovery-code regeneration did not replace the previous code set.");
  }
  await page.getByRole("button", { name: "Já guardei os novos códigos" }).click();

  await logout(page);
  await signIn(page);
  await useBackupCodeAtLogin(page, originalCodes[1]!);
  await expect(page.getByText(/códigos de recuperação só podem ser usados uma vez/)).toBeVisible();
  await useBackupCodeAtLogin(page, originalCodes[0]!);
  await expect(page.getByText(/códigos de recuperação só podem ser usados uma vez/)).toBeVisible();
  await page.getByRole("button", { name: "Usar código do autenticador" }).click();
  await fillSensitive(page.getByLabel("Código do autenticador"), await freshTotp(page, secret), "authenticator code");
  await page.getByRole("button", { name: "Confirmar código" }).click();
  await expect(page.getByTestId("workspace-session-bar")).toBeVisible();

  await openSecuritySettings(page);
  await page.getByLabel("Senha atual").first().fill(E2E_USER.password);
  await page.getByRole("button", { name: "Desativar proteção em duas etapas" }).click();
  await expect(page.getByText("Proteção em duas etapas desativada.")).toBeVisible();
  await logout(page);
  await signIn(page);
  await expect(page.getByTestId("workspace-session-bar")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Confirmar acesso" })).toHaveCount(0);
  expect(pageErrorCount).toBe(0);

  const evidence = {
    project: testInfo.project.name,
    routeAtCompletion: new URL(page.url()).pathname,
    secondFactorChallengeReached: true,
    navigationTrail,
    authGuardTrace,
    authTrafficAfterMfaLogin: authTraffic,
    pageErrorCount,
  };
  const evidenceDirectory = resolve(".local/visual-review/execucao-lovable/fechamento-rede");
  await mkdir(evidenceDirectory, { recursive: true });
  await writeFile(resolve(evidenceDirectory, `auth-mfa-guard-${testInfo.project.name}.json`), JSON.stringify(evidence, null, 2));
});
