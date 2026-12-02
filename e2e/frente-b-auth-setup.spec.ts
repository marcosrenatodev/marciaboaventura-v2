import { expect, test } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { E2E_API_BASE_URL, E2E_SETUP_TOKEN, E2E_USER } from "./constants";

type CapturedRequest = {
  method: string;
  path: string;
  stage: string;
  status?: number;
  failed?: { errorText: string; canceled: boolean };
};

test.use({ screenshot: "off", trace: "off", video: "off" });

test("Frente B: setup do escritório confirma sessão sem GET repetido", async ({ page }, testInfo) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  const captured: CapturedRequest[] = [];
  const byRequestId = new Map<string, CapturedRequest>();
  const pageErrors: string[] = [];
  let stage = "setup-hydration";

  cdp.on("Network.requestWillBeSent", (event) => {
    const url = new URL(event.request.url);
    if (url.origin !== E2E_API_BASE_URL || ![
      "/api/auth/get-session",
      "/api/setup/owner",
      "/api/auth/sign-in/email",
    ].includes(url.pathname)) return;
    const item: CapturedRequest = { method: event.request.method, path: url.pathname, stage };
    captured.push(item);
    byRequestId.set(event.requestId, item);
  });
  cdp.on("Network.responseReceived", (event) => {
    const item = byRequestId.get(event.requestId);
    if (item) item.status = event.response.status;
  });
  cdp.on("Network.loadingFailed", (event) => {
    const item = byRequestId.get(event.requestId);
    if (item) item.failed = { errorText: event.errorText, canceled: event.canceled ?? false };
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/setup");
  await expect(page.getByRole("heading", { name: "Configuração inicial" })).toBeVisible();
  stage = "setup-submit-and-sign-in";
  await page.getByLabel("Seu nome", { exact: true }).fill(E2E_USER.name);
  await page.getByLabel("E-mail", { exact: true }).fill(E2E_USER.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_USER.password);
  await page.getByLabel("Código de configuração", { exact: true }).fill(E2E_SETUP_TOKEN);

  const setupResponsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/setup/owner" && response.request().method() === "POST");
  const signInResponsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/auth/sign-in/email" && response.request().method() === "POST");
  await page.getByRole("button", { name: "Criar conta responsável" }).click();
  expect((await setupResponsePromise).status()).toBe(200);
  expect((await signInResponsePromise).status()).toBe(200);
  await expect(page.getByTestId("workspace-session-bar")).toBeVisible({ timeout: 20_000 });

  const hydrationReads = captured.filter((item) => item.path === "/api/auth/get-session" && item.stage === "setup-hydration");
  const setupStageReads = captured.filter((item) => item.path === "/api/auth/get-session" && item.stage === "setup-submit-and-sign-in");
  const setupPosts = captured.filter((item) => item.path === "/api/setup/owner" && item.method === "POST");
  const signInPosts = captured.filter((item) => item.path === "/api/auth/sign-in/email" && item.method === "POST");
  expect(hydrationReads).toHaveLength(1);
  expect(setupStageReads).toHaveLength(1);
  expect(setupPosts).toHaveLength(1);
  expect(signInPosts).toHaveLength(1);
  expect(captured.filter((item) => item.failed?.canceled)).toHaveLength(0);
  expect(pageErrors).toEqual([]);
  expect(captured.filter((item) => item.path === "/api/auth/get-session").map((item) => item.status)).toEqual([200, 200]);

  const evidence = {
    project: testInfo.project.name,
    scenario: "setup-owner-ui-com-signin-e-sessao-confirmada-pelo-sinal-automatico",
    apiOrigin: new URL(E2E_API_BASE_URL).origin,
    requests: captured,
    pageErrors,
  };
  const directory = resolve(".local/visual-review/execucao-lovable/fechamento-rede");
  await mkdir(directory, { recursive: true });
  await writeFile(resolve(directory, `auth-setup-${testInfo.project.name}.json`), JSON.stringify(evidence, null, 2));
  await cdp.detach();
});
