import { expect, test, type APIRequestContext, type Browser, type Locator, type Page, type Route, type TestInfo } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer as createNetServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import {
  E2E_API_BASE_URL,
  E2E_AUTH_SECRET,
  E2E_D1_DIR,
  E2E_MAINTENANCE_API_BASE_URL,
  E2E_SETUP_TOKEN,
  E2E_USER,
  E2E_WEB_BASE_URL,
} from "./constants";
import isolationUser from "./isolation-user.json" with { type: "json" };

let ownerCreatedDuringRun = false;
let setupLoginLifecycleVerified = false;
const WORKSPACE_SETUP_PASSWORD = "Senha-E2E12!";

async function signIn(page: Page, email = E2E_USER.email, password = WORKSPACE_SETUP_PASSWORD) {
  // Workspace projects share one disposable D1. Reset Better Auth's local
  // limiter between synthetic journeys so desktop/mobile runs do not turn a
  // valid test login into a 429 after several projects reuse the same account.
  executeSyntheticD1Sql("DELETE FROM rateLimit;");
  await page.getByRole("button", { name: "Entrar com e-mail" }).click();
  await page.getByRole("textbox", { name: "E-mail" }).fill(email);
  await fillSecretField(page, "Senha", password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

async function fillSecretField(page: Page, label: string, value: string, toggleSubject = label.toLocaleLowerCase("pt-BR")) {
  const field = page.getByLabel(label, { exact: true });
  const accessibleSubject = toggleSubject.toLocaleLowerCase("pt-BR");
  await expect(field).toHaveJSProperty("type", "password");
  await page.getByRole("button", { name: `Mostrar ${accessibleSubject}`, exact: true }).click();
  await expect(field).toHaveJSProperty("type", "text");
  await page.getByRole("button", { name: `Ocultar ${accessibleSubject}`, exact: true }).click();
  await expect(field).toHaveJSProperty("type", "password");
  await field.fill(value);
}

async function verifySetupApiPasswordBounds(request: APIRequestContext) {
  const before = queryE2eD1("SELECT status, candidate_email, claim_id FROM setup_control WHERE id = 1")[0];
  expect(before?.status).toBe("ready");

  for (const [password, sourceIp] of [["x".repeat(11), "203.0.113.211"], ["x".repeat(129), "203.0.113.212"]]) {
    const email = `invalid-password-${password.length}@example.test`;
    const response = await request.post(`${E2E_API_BASE_URL}/api/setup/owner`, {
      headers: { Origin: E2E_WEB_BASE_URL, "CF-Connecting-IP": sourceIp },
      data: { name: "Cadastro sintético inválido", email, password, setupToken: E2E_SETUP_TOKEN },
    });
    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_setup_request" });
    expect(Number(queryE2eD1(`SELECT COUNT(*) AS count FROM user WHERE email = '${email}'`)[0]?.count)).toBe(0);
  }

  expect(queryE2eD1("SELECT status, candidate_email, claim_id FROM setup_control WHERE id = 1")[0]).toEqual(before);
}

async function verifySetupFormBounds(page: Page, request: APIRequestContext, testInfo: TestInfo) {
  await verifySetupApiPasswordBounds(request);
  await page.getByRole("button", { name: "Primeira configuração do escritório" }).click();
  await expect(page.getByRole("heading", { name: "Configuração inicial" })).toBeVisible();
  await expectBrandLogoRendered(page);
  await capturePage(page, testInfo, "auth-setup");
  const setupViewport = page.viewportSize();
  if (setupViewport && setupViewport.width > 760) {
    await page.setViewportSize({ width: 390, height: 844 });
    await expectBrandLogoRendered(page);
    await capturePage(page, testInfo, "auth-setup-viewport-mobile-390x844");
    await page.setViewportSize(setupViewport);
    await expectBrandLogoRendered(page);
  }

  let setupRequests = 0;
  page.on("request", (requestEvent) => {
    if (new URL(requestEvent.url()).pathname === "/api/setup/owner") setupRequests += 1;
  });

  const submit = page.getByRole("button", { name: "Criar conta responsável" });
  const name = page.getByLabel("Seu nome", { exact: true });
  const email = page.getByLabel("E-mail", { exact: true });
  await expect(page.getByText("0/120 caracteres · campo obrigatório")).toBeVisible();
  await expect(page.getByText("Informe um e-mail no formato nome@exemplo.com.")).toBeVisible();
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveCSS("opacity", "1");
  await expect(submit).toHaveCSS("background-color", "rgb(101, 95, 93)");
  await expect(page.getByText("Criar conta responsável", { exact: true })).toHaveCSS("color", "rgb(254, 253, 252)");

  await name.fill("N".repeat(121));
  await expect(page.getByText("121/120 caracteres · limite excedido")).toBeVisible();
  await expect(submit).toBeDisabled();
  await name.fill("N".repeat(120));
  await expect(page.getByText("120/120 caracteres · nome preenchido")).toBeVisible();
  await name.fill(E2E_USER.name);
  await email.fill("email-invalido");
  await expect(page.getByText("Informe um e-mail no formato nome@exemplo.com.")).toBeVisible();
  await expect(submit).toBeDisabled();
  await email.fill(E2E_USER.email);

  await fillSecretField(page, "Senha", "x".repeat(11));
  await expect(page.getByText("11/12 caracteres · mínimo necessário")).toBeVisible();
  await expect(submit).toBeDisabled();
  await fillSecretField(page, "Senha", "x".repeat(129));
  await expect(page.getByText("129/128 caracteres · limite excedido")).toBeVisible();
  await expect(submit).toBeDisabled();
  await fillSecretField(page, "Senha", "x".repeat(128));
  await expect(page.getByText("128 caracteres · tamanho adequado")).toBeVisible();
  await expect(submit).toBeDisabled();
  await fillSecretField(page, "Senha", WORKSPACE_SETUP_PASSWORD);
  await expect(page.getByText("12 caracteres · tamanho adequado")).toBeVisible();

  await fillSecretField(page, "Código de configuração", "t".repeat(31));
  await expect(page.getByText("31/32 caracteres · mínimo necessário")).toBeVisible();
  await expect(submit).toBeDisabled();
  await fillSecretField(page, "Código de configuração", "t".repeat(513));
  await expect(page.getByText("513/512 caracteres · limite excedido")).toBeVisible();
  await expect(submit).toBeDisabled();
  await fillSecretField(page, "Código de configuração", "t".repeat(512));
  await expect(page.getByText("512 caracteres · tamanho adequado")).toBeVisible();
  await expect(submit).toBeEnabled();
  await fillSecretField(page, "Código de configuração", "t".repeat(32));
  await expect(page.getByText("32 caracteres · tamanho adequado")).toBeVisible();
  await expect(submit).toBeEnabled();
  await expect(submit).toHaveCSS("background-color", "rgb(111, 42, 56)");
  await expect(submit).toHaveCSS("border-color", "rgb(111, 42, 56)");
  await expect(page.getByText("Criar conta responsável", { exact: true })).toHaveCSS("color", "rgb(253, 249, 244)");
  await capturePage(page, testInfo, "auth-setup-ready");
  if (setupViewport && setupViewport.width > 760) {
    await page.setViewportSize({ width: 390, height: 844 });
    await expectBrandLogoRendered(page);
    await expect(submit).toHaveCSS("background-color", "rgb(111, 42, 56)");
    await capturePage(page, testInfo, "auth-setup-ready-viewport-mobile-390x844");
    await page.setViewportSize(setupViewport);
    await expectBrandLogoRendered(page);
  }
  await fillSecretField(page, "Código de configuração", E2E_SETUP_TOKEN);

  expect(setupRequests).toBe(0);
  await expect(submit).toBeEnabled();
}

async function verifyOwnerCanLogInAfterSetup(browser: Browser) {
  if (setupLoginLifecycleVerified) return;
  const context = await browser.newContext({ baseURL: E2E_WEB_BASE_URL });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Acesse o escritório" })).toBeVisible();
    await page.getByRole("button", { name: "Entrar com e-mail" }).click();
    await page.getByLabel("E-mail", { exact: true }).fill(E2E_USER.email);
    await fillSecretField(page, "Senha", "Senha incorreta de E2E!");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByText("Não foi possível entrar. Confira o e-mail e a senha e tente novamente.")).toBeVisible({ timeout: 15_000 });
    expect((await context.request.get(`${E2E_API_BASE_URL}/api/session`)).status()).toBe(401);

    await fillSecretField(page, "Senha", WORKSPACE_SETUP_PASSWORD);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
    const session = await context.request.get(`${E2E_API_BASE_URL}/api/session`);
    expect(session.status()).toBe(200);
    expect(await session.json()).toMatchObject({ user: { email: E2E_USER.email }, tenant: { role: "owner" } });
    setupLoginLifecycleVerified = true;
  } finally {
    await context.close();
  }
}

function expectSearchTermNotInUrl(page: Page, query: string) {
  const url = new URL(page.url());
  expect(url.searchParams.has("q")).toBe(false);
  expect(decodeURIComponent(url.href).replaceAll("+", " ")).not.toContain(query);
}

function setupRateLimitBucketKey(sourceIp: string) {
  return createHmac("sha256", E2E_AUTH_SECRET)
    .update(JSON.stringify(["marcia-api-rate-limit-v1", "setup-owner", sourceIp]))
    .digest("hex");
}

function setSetupRateLimitBucket(sourceIp: string, count: number, windowSeconds: number) {
  const bucketKey = setupRateLimitBucketKey(sourceIp);
  const windowStart = Math.floor(Date.now() / 1000 / windowSeconds) * windowSeconds;
  const sql = `INSERT INTO api_rate_limits (bucket_key, window_start, request_count)
    VALUES ('${bucketKey}', ${windowStart}, ${count})
    ON CONFLICT (bucket_key) DO UPDATE SET window_start = excluded.window_start, request_count = excluded.request_count;`;
  execFileSync("pnpm", ["exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", E2E_D1_DIR, "--command", sql], {
    cwd: resolve(process.cwd(), "apps/api"),
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
    stdio: "pipe",
  });
}

function clearSetupRateLimitBucket(sourceIp: string) {
  const bucketKey = setupRateLimitBucketKey(sourceIp);
  execFileSync("pnpm", [
    "exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", E2E_D1_DIR,
    "--command", `DELETE FROM api_rate_limits WHERE bucket_key = '${bucketKey}';`,
  ], {
    cwd: resolve(process.cwd(), "apps/api"),
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
    stdio: "pipe",
  });
}

function queryE2eD1(sql: string): Array<Record<string, unknown>> {
  let output = "";
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      output = execFileSync("pnpm", [
        "exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", E2E_D1_DIR,
        "--json", "--command", sql,
      ], {
        cwd: resolve(process.cwd(), "apps/api"),
        env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      break;
    } catch (error) {
      const details = error instanceof Error && "stderr" in error ? `${error.message}\n${String(error.stderr)}` : String(error);
      if (!/SQLITE_BUSY|database is locked/u.test(details) || attempt === 5) throw error;
      // A local Worker batch can briefly hold SQLite while the test helper reads D1.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * 2 ** attempt);
    }
  }
  const parsed = JSON.parse(output) as Array<{ results?: Array<Record<string, unknown>> }> | { results?: Array<Record<string, unknown>> };
  return (Array.isArray(parsed) ? parsed : [parsed]).flatMap((result) => result.results ?? []);
}

function runLocalR2Command(args: string[], maxBuffer = 12 * 1024 * 1024): Buffer {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return execFileSync("pnpm", ["exec", "wrangler", "r2", "object", ...args, "--local", "--persist-to", E2E_D1_DIR], {
        cwd: resolve(process.cwd(), "apps/api"),
        env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
        maxBuffer,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (error) {
      const failure = error as NodeJS.ErrnoException & { stderr?: Buffer | string };
      const details = `${failure.message ?? ""}\n${failure.stderr?.toString() ?? ""}`;
      if (attempt === 3 || !details.includes("Network connection lost")) throw error;
      // Wrangler's local R2 shim can briefly drop its loopback connection while
      // the Worker and the CLI share the disposable persistence directory.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250 * attempt);
    }
  }
  throw new Error("A operação local de R2 excedeu o limite de tentativas.");
}

function readE2eR2Object(bucketName: string, objectKey: string): Buffer {
  return runLocalR2Command(["get", `${bucketName}/${objectKey}`, "--pipe"]);
}

function deleteE2eR2Object(bucketName: string, objectKey: string) {
  runLocalR2Command(["delete", `${bucketName}/${objectKey}`, "--force"]);
}

async function replaceE2eR2Object(bucketName: string, objectKey: string, bytes: Uint8Array) {
  const fixturePath = join(tmpdir(), `marcia-e2e-corrupt-${randomUUID()}.bin`);
  await writeFile(fixturePath, bytes, { mode: 0o600, flag: "wx" });
  try {
    runLocalR2Command(["put", `${bucketName}/${objectKey}`, "--file", fixturePath, "--content-type", "application/octet-stream", "--force"]);
  } finally {
    await rm(fixturePath, { force: true });
  }
}

async function verifySetupRateLimit(request: APIRequestContext) {
  const sourceIp = "198.51.100.42";
  setSetupRateLimitBucket(sourceIp, 5, 15 * 60);
  try {
    const response = await request.post(`${E2E_API_BASE_URL}/api/setup/owner`, {
      headers: { Origin: E2E_WEB_BASE_URL, "CF-Connecting-IP": sourceIp },
      data: { name: "Setup bloqueado de exemplo", email: "limite-setup@example.test", password: E2E_USER.password, setupToken: E2E_SETUP_TOKEN },
    });
    expect(response.status()).toBe(429);
    expect(Number(response.headers()["retry-after"])).toBeGreaterThan(0);
    expect(await response.json()).toMatchObject({ error: "rate_limited" });
  } finally {
    clearSetupRateLimitBucket(sourceIp);
  }
}

async function signInOrSetUp(page: Page, request: APIRequestContext, browser: Browser, testInfo: TestInfo) {
  page.on("console", (message) => {
    if (message.type() === "error") console.warn(`[browser] ${message.text()}`);
  });
  page.on("requestfailed", (request) => {
    const reason = request.failure()?.errorText ?? "unknown";
    if (reason !== "net::ERR_ABORTED") console.warn(`[browser request failed] ${request.method()} ${new URL(request.url()).pathname} ${reason}`);
  });
  await page.goto("/");
  const welcome = page.getByRole("heading", { name: "Acesse o escritório" });
  await expect(welcome).toBeVisible();
  await expectBrandLogoRendered(page);
  await page.getByRole("button", { name: "Entrar com e-mail" }).click();
  await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
  await expectBrandLogoRendered(page);
  await capturePage(page, testInfo, "auth-login");
  await page.goto("/");
  await expect(welcome).toBeVisible();

  const setupStatus = queryE2eD1("SELECT status FROM setup_control WHERE id = 1")[0]?.status;
  if (ownerCreatedDuringRun || setupStatus === "complete") {
    await signIn(page);
    ownerCreatedDuringRun = true;
  } else {
    expect(setupStatus).toBe("ready");
    await verifySetupFormBounds(page, request, testInfo);
    await page.getByLabel("Seu nome").fill(E2E_USER.name);
    await page.getByRole("textbox", { name: "E-mail" }).fill(E2E_USER.email);
    await fillSecretField(page, "Senha", WORKSPACE_SETUP_PASSWORD);
    await fillSecretField(page, "Código de configuração", E2E_SETUP_TOKEN);
    const setupEndpoint = `${E2E_API_BASE_URL}/api/setup/owner`;
    await page.route(setupEndpoint, (route) => route.fulfill({
      status: 503,
      headers: {
        "Access-Control-Allow-Origin": E2E_WEB_BASE_URL,
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Expose-Headers": "Retry-After",
        "Retry-After": "5",
        Vary: "Origin",
      },
      contentType: "application/json",
      body: JSON.stringify({ error: "setup_unavailable_retry_same_email" }),
    }));
    const temporaryFailure = page.waitForResponse((response) => response.url() === setupEndpoint);
    await page.getByRole("button", { name: "Criar conta responsável" }).click();
    expect((await temporaryFailure).status()).toBe(503);
    await expect(page.getByText("Ocorreu uma falha temporária. Seus dados continuam no formulário; tente novamente com este mesmo e-mail.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Criar conta responsável" })).toBeEnabled();
    expect(await page.getByLabel("Senha", { exact: true }).evaluate((input, expected) => (input as HTMLInputElement).value === expected, WORKSPACE_SETUP_PASSWORD)).toBe(true);
    expect(await page.getByLabel("Código de configuração", { exact: true }).evaluate((input, expected) => (input as HTMLInputElement).value === expected, E2E_SETUP_TOKEN)).toBe(true);
    expect(queryE2eD1("SELECT status FROM setup_control WHERE id = 1")[0]?.status).toBe("ready");
    expect(Number(queryE2eD1(`SELECT COUNT(*) AS count FROM user WHERE email = '${E2E_USER.email}'`)[0]?.count)).toBe(0);
    await page.unroute(setupEndpoint);

    const setupResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/setup/owner");
    await page.getByRole("button", { name: "Criar conta responsável" }).click();
    const result = await setupResponse;
    if (result.status() === 409) {
      await page.getByRole("link", { name: "Voltar" }).click();
      await signIn(page);
    } else {
      expect(result.status()).toBe(200);
      await verifyOwnerCanLogInAfterSetup(browser);
    }
    ownerCreatedDuringRun = true;
  }

  const sessionBar = page.getByTestId("workspace-session-bar").first();
  await expect(sessionBar).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
  await expectBrandLogoRendered(page, true);
  await expect(sessionBar).toBeVisible();
  const sessionBarBox = await sessionBar.boundingBox();
  expect(sessionBarBox).not.toBeNull();
  expect(sessionBarBox!.height).toBeLessThan(90);
  await expect(page.getByRole("heading", { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible();
  await verifySetupRateLimit(request);
}

async function apiCookieHeader(page: Page) {
  const cookies = await page.context().cookies(`${E2E_API_BASE_URL}`);
  return cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
}

async function reserveLoopbackPort(): Promise<number> {
  const server = createNetServer();
  await new Promise<void>((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not reserve a local E2E port.");
  const port = address.port;
  await new Promise<void>((resolveClose, rejectClose) => {
    server.close((error) => error ? rejectClose(error) : resolveClose());
  });
  return port;
}

async function startDocumentKeyProbeWorker(persistDir: string, keyMode: "missing" | "wrong") {
  const port = await reserveLoopbackPort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const documentKey = keyMode === "missing" ? "" : Buffer.alloc(32, 0x99).toString("base64");
  const worker = spawn("pnpm", [
    "exec", "wrangler", "dev", "--local", "--ip", "127.0.0.1", "--port", String(port),
    "--persist-to", persistDir,
    "--var", `AUTH_BASE_URL:${baseUrl}`,
    "--var", `AUTH_SECRET:${E2E_AUTH_SECRET}`,
    "--var", `WEB_ORIGIN:${E2E_WEB_BASE_URL}`,
    "--var", `SETUP_OWNER_TOKEN:${E2E_SETUP_TOKEN}`,
    "--var", `INTEGRATION_CREDENTIALS_KEY:${Buffer.alloc(32, 0x42).toString("base64")}`,
    "--var", `DOCUMENTS_ENCRYPTION_KEY:${documentKey}`,
    "--var", "DOCUMENT_BACKUP_ENABLED:true",
    "--var", "INTEGRATION_CREDENTIALS_ENABLED:true",
    "--var", "INTEGRATION_OAUTH_ENABLED:false",
    "--var", "DJEN_ENABLED:false",
    "--var", "DJEN_SCHEMA_VERIFIED:false",
    "--var", "DJEN_ENVIRONMENT:homologation",
    "--var", "DJEN_TEST_FIXTURES:false",
    "--var", "MARCIA_E2E_OAUTH_FIXTURES:0",
    "--var", "MARCIA_E2E_AUTH_FIXTURES:0",
  ], {
    cwd: resolve("apps/api"),
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
  });
  let output = "";
  const collect = (chunk: Buffer) => { output = `${output}${chunk.toString("utf8")}`.slice(-4_000); };
  worker.stdout?.on("data", collect);
  worker.stderr?.on("data", collect);

  const stop = async () => {
    const processGroup = worker.pid && process.platform !== "win32" ? -worker.pid : null;
    const groupIsAlive = () => {
      if (!processGroup) return worker.exitCode === null && worker.signalCode === null;
      try {
        process.kill(processGroup, 0);
        return true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ESRCH") return false;
        throw error;
      }
    };
    const exited = new Promise<void>((resolveExit) => {
      if (worker.exitCode !== null || worker.signalCode !== null) resolveExit();
      else worker.once("exit", () => resolveExit());
    });
    if (groupIsAlive()) {
      try {
        if (processGroup) process.kill(processGroup, "SIGTERM");
        else worker.kill("SIGTERM");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      }
    }
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      if ((worker.exitCode !== null || worker.signalCode !== null) && !groupIsAlive()) return;
      await delay(50);
    }
    if (groupIsAlive()) {
      try {
        if (processGroup) process.kill(processGroup, "SIGKILL");
        else worker.kill("SIGKILL");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      }
    }
    await Promise.race([exited, delay(1_000)]);
    if (worker.exitCode === null && worker.signalCode === null) {
      throw new Error(`Document key probe worker did not terminate: ${output.slice(-1_500)}`);
    }
    if (groupIsAlive()) throw new Error("Document key probe left a local Wrangler process running.");
  };

  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (worker.exitCode !== null || worker.signalCode !== null) {
      await stop();
      throw new Error(`Document key probe worker exited early: ${output.slice(-1_500)}`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/auth/get-session`, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) return { baseUrl, stop };
    } catch {
      // Wrangler is still starting; retry briefly while the child is healthy.
    }
    await delay(200);
  }
  await stop();
  throw new Error(`Document key probe worker did not become ready: ${output.slice(-1_500)}`);
}

async function verifyDocumentDownloadFailsClosed(documentId: string, cookieHeader: string) {
  for (const keyMode of ["missing", "wrong"] as const) {
    const persistDir = mkdtempSync(join(tmpdir(), "marcia-document-key-probe-"));
    try {
      cpSync(E2E_D1_DIR, persistDir, { recursive: true });
      const worker = await startDocumentKeyProbeWorker(persistDir, keyMode);
      try {
        const response = await fetch(`${worker.baseUrl}/api/documents/${documentId}/download`, {
          headers: { Cookie: cookieHeader },
        });
        expect(response.status).toBe(503);
        expect(await response.json()).toEqual({
          error: keyMode === "missing" ? "document_vault_not_configured" : "document_object_unavailable",
        });
      } finally {
        await worker.stop();
      }
    } finally {
      rmSync(persistDir, { recursive: true, force: true });
    }
  }
}

function setFinancialAuditFailureTrigger(enabled: boolean) {
  const d1Dir = resolve(process.env.MARCIA_E2E_D1_DIR ?? join(tmpdir(), "marcia-e2e-d1"));
  const sql = enabled
    ? "CREATE TRIGGER e2e_fail_financial_status_audit BEFORE INSERT ON audit_events WHEN NEW.entity_type = 'financial_entry' AND NEW.action = 'status_changed' BEGIN SELECT RAISE(ABORT, 'synthetic_e2e_audit_failure'); END;"
    : "DROP TRIGGER IF EXISTS e2e_fail_financial_status_audit;";
  execFileSync("pnpm", ["exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", d1Dir, "--command", sql], {
    cwd: resolve(process.cwd(), "apps/api"),
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
    stdio: "pipe",
  });
}

function seedRateLimitBucket(tenantId: string, userId: string, scope: string, count: number, windowSeconds: number) {
  const bucketKey = createHmac("sha256", E2E_AUTH_SECRET)
    .update(JSON.stringify(["marcia-api-rate-limit-v1", "tenant", tenantId, "user", userId, scope]))
    .digest("hex");
  const windowStart = Math.floor(Date.now() / 1000 / windowSeconds) * windowSeconds;
  const sql = `INSERT INTO api_rate_limits (bucket_key, window_start, request_count)
    VALUES ('${bucketKey}', ${windowStart}, ${count})
    ON CONFLICT (bucket_key) DO UPDATE SET window_start = excluded.window_start, request_count = excluded.request_count;`;
  execFileSync("pnpm", ["exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", E2E_D1_DIR, "--command", sql], {
    cwd: resolve(process.cwd(), "apps/api"),
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
    stdio: "pipe",
  });
}

function clearRateLimitBucket(tenantId: string, userId: string, scope: string) {
  const bucketKey = createHmac("sha256", E2E_AUTH_SECRET)
    .update(JSON.stringify(["marcia-api-rate-limit-v1", "tenant", tenantId, "user", userId, scope]))
    .digest("hex");
  execFileSync("pnpm", [
    "exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", E2E_D1_DIR,
    "--command", `DELETE FROM api_rate_limits WHERE bucket_key = '${bucketKey}';`,
  ], {
    cwd: resolve(process.cwd(), "apps/api"),
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
    stdio: "pipe",
  });
}

function executeSyntheticD1Sql(sql: string) {
  execFileSync("pnpm", ["exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", E2E_D1_DIR, "--command", sql], {
    cwd: resolve(process.cwd(), "apps/api"),
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
    stdio: "pipe",
  });
}

function sqlOpaqueId(value: string) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new Error("Expected a synthetic opaque identifier.");
  return `'${value}'`;
}

function sqlText(value: string) {
  return `'${value.replaceAll("'", "''")}'`;
}

function syntheticDjenCaseNumber(oabNumber: string, offset = 0) {
  const sequence = String(Math.max(0, Number(oabNumber) - offset)).padStart(7, "0").slice(-7);
  const suffix = "20998160000";
  let remainder = 0;
  for (const digit of `${sequence}${suffix}00`) remainder = (remainder * 10 + Number(digit)) % 97;
  return `${sequence}${String(98 - remainder).padStart(2, "0")}${suffix}`;
}

function seedSyntheticCourtCasePagination(tenantId: string, userId: string, count: number, runId: string) {
  if (!Number.isSafeInteger(count) || count < 51 || count > 100) throw new Error("Unexpected synthetic court-case fixture size.");
  if (!/^[a-z0-9-]{1,32}$/.test(runId)) throw new Error("Unexpected synthetic court-case fixture run id.");
  const createdAt = "2024-01-01T00:00:00.000Z";
  const rows = Array.from({ length: count }, (_, index) => {
    const suffix = String(index).padStart(3, "0");
    const id = `e2e-court-${runId}-page-${suffix}`;
    const label = `E2E ${runId} paginação de processo ${suffix}`;
    return `(${sqlOpaqueId(tenantId)}, ${sqlOpaqueId(id)}, NULL, 'Tribunal fictício E2E', 'Demonstração', NULL, ${sqlText(label)}, 'active', '${createdAt}', '${createdAt}', NULL, ${sqlOpaqueId(userId)}, ${sqlOpaqueId(userId)})`;
  });
  executeSyntheticD1Sql(`INSERT INTO court_cases (tenant_id, case_id, matter_id, court_name, jurisdiction, case_number, label, status, created_at, updated_at, deleted_at, created_by_user_id, updated_by_user_id) VALUES ${rows.join(",\n")};`);
}

function setSyntheticUserSessionAge(userId: string, createdAt: string) {
  const user = sqlOpaqueId(userId);
  executeSyntheticD1Sql(`UPDATE session SET createdAt = '${createdAt}' WHERE userId = ${user};`);
}

function setSyntheticTenantMembershipRole(tenantId: string, userId: string, role: "owner" | "member") {
  executeSyntheticD1Sql(`UPDATE tenant_memberships SET role = '${role}' WHERE tenant_id = ${sqlOpaqueId(tenantId)} AND user_id = ${sqlOpaqueId(userId)};`);
}

function seedSyntheticOversizedExportNotes(tenantId: string, caseId: string, userId: string, count: number) {
  if (!Number.isSafeInteger(count) || count < 1 || count > 900) throw new Error("Unexpected synthetic export-limit fixture size.");
  executeSyntheticD1Sql(`
    WITH RECURSIVE fixture_note(n) AS (
      SELECT 1 UNION ALL SELECT n + 1 FROM fixture_note WHERE n < ${count}
    )
    INSERT INTO court_case_notes (tenant_id, note_id, case_id, body, created_at, created_by_user_id)
    SELECT ${sqlOpaqueId(tenantId)}, 'synthetic-export-limit-' || n, ${sqlOpaqueId(caseId)},
      hex(zeroblob(4000)), '2026-11-18T00:00:00.000Z', ${sqlOpaqueId(userId)}
    FROM fixture_note;
  `);
}

function clearSyntheticOversizedExportNotes(tenantId: string) {
  executeSyntheticD1Sql(`DELETE FROM court_case_notes WHERE tenant_id = ${sqlOpaqueId(tenantId)} AND note_id LIKE 'synthetic-export-limit-%';`);
}

async function readGuidedTourProgress(page: Page, request: APIRequestContext) {
  const cookieHeader = await apiCookieHeader(page);
  const response = await request.get(`${E2E_API_BASE_URL}/api/onboarding/office-tour-v1`, { headers: { Cookie: cookieHeader } });
  expect(response.status()).toBe(200);
  return await response.json() as { tourId: string; status: string; stepIndex: number; updatedAt: string | null };
}

async function readGuidedTourScreens(page: Page, request: APIRequestContext) {
  const response = await request.get(`${E2E_API_BASE_URL}/api/onboarding/office-screens-v1`, { headers: { Cookie: await apiCookieHeader(page) } });
  expect(response.status()).toBe(200);
  return await response.json() as { tourId: string; seenScreenIds: string[] };
}

async function assertTourSpotlightGeometry(page: Page, anchorId: string, cardTestId = "guided-tour-card") {
  const target = page.getByTestId(`tour-anchor-${anchorId}`);
  const frame = page.getByTestId("guided-tour-spotlight");
  const card = page.getByTestId(cardTestId);
  await expect(target).toBeAttached({ timeout: 15_000 });
  await expect(target).toBeVisible({ timeout: 15_000 });
  await expect(frame).toBeVisible({ timeout: 15_000 });
  await expect(card).toBeVisible();
  await expect(frame).toHaveCSS("pointer-events", "none");
  await expect(page.getByTestId("guided-tour-mask-top")).toHaveCSS("pointer-events", "none");
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  await expect.poll(async () => {
    const [targetBox, frameBox, cardBox] = await Promise.all([target.boundingBox(), frame.boundingBox(), card.boundingBox()]);
    if (!targetBox || !frameBox || !cardBox || !viewport) return false;
    const targetInsideFrame = frameBox.x <= targetBox.x + 1 && frameBox.y <= targetBox.y + 1 &&
      frameBox.x + frameBox.width >= targetBox.x + targetBox.width - 1 &&
      frameBox.y + frameBox.height >= targetBox.y + targetBox.height - 1;
    const cardMissesTarget = cardBox.x + cardBox.width <= targetBox.x || cardBox.x >= targetBox.x + targetBox.width ||
      cardBox.y + cardBox.height <= targetBox.y || cardBox.y >= targetBox.y + targetBox.height;
    const bothInsideViewport = targetBox.x >= 0 && targetBox.y >= 0 && targetBox.x + targetBox.width <= viewport.width + 1 && targetBox.y + targetBox.height <= viewport.height + 1 &&
      frameBox.x >= 0 && frameBox.y >= 0 && frameBox.x + frameBox.width <= viewport.width + 1 && frameBox.y + frameBox.height <= viewport.height + 1 &&
      cardBox.x >= 0 && cardBox.y >= 0 && cardBox.x + cardBox.width <= viewport.width + 1 && cardBox.y + cardBox.height <= viewport.height + 1;
    return targetInsideFrame && cardMissesTarget && bothInsideViewport;
  }, { timeout: 15_000 }).toBe(true);
}

async function completeFirstUseTour(page: Page, request: APIRequestContext) {
  const tour = page.getByTestId("guided-tour-card");
  let currentProgress = await readGuidedTourProgress(page, request);
  await expect.poll(async () => {
    if (currentProgress.status === "not_started") currentProgress = await readGuidedTourProgress(page, request);
    return currentProgress.status !== "not_started";
  }, { timeout: 15_000 }).toBe(true);
  if (currentProgress.status === "completed" || currentProgress.status === "skipped") {
    await openTab(page, "Hoje");
    await reopenTourFromHelp(page);
  } else {
    await expect(tour).toBeVisible({ timeout: 15_000 });
  }
  await expect(tour).toBeVisible({ timeout: 15_000 });
  await expect(tour.getByText("ETAPA 1 DE 6", { exact: true })).toBeVisible();
  await expect(tour.getByRole("heading", { name: "Hoje" })).toBeVisible();
  await assertTourSpotlightGeometry(page, "today.new-task");

  await page.getByRole("button", { name: "Próxima tela" }).click();
  await expect(tour.getByText("ETAPA 2 DE 6", { exact: true })).toBeVisible();
  await expect(tour.getByRole("heading", { name: "Processos" })).toBeVisible();
  await assertTourSpotlightGeometry(page, "cases.new-process");
  const originalViewport = page.viewportSize();
  if (originalViewport) {
    const narrowerViewport = originalViewport.width >= 760 ? { width: 700, height: 900 } : { width: 360, height: 740 };
    await page.setViewportSize(narrowerViewport);
    await assertTourSpotlightGeometry(page, "cases.new-process");
    await page.setViewportSize(originalViewport);
    await assertTourSpotlightGeometry(page, "cases.new-process");
  }
  await page.getByTestId("tour-anchor-cases.new-process").getByRole("button", { name: "Novo processo" }).click();
  await expect(page.getByTestId("court-picker-trigger")).toBeVisible();
  await assertTourSpotlightGeometry(page, "cases.tribunal");
  await closeDrawer(page, "court-case-dialog");
  await expect(page.getByTestId("court-case-form")).toHaveCount(0);
  await assertTourSpotlightGeometry(page, "cases.new-process");
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(tour.getByText("ETAPA 1 DE 6", { exact: true })).toBeVisible();
  await assertTourSpotlightGeometry(page, "today.new-task");
  await page.getByRole("button", { name: "Próxima tela" }).click();
  await expect(tour.getByText("ETAPA 2 DE 6", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Fechar e continuar depois" }).click();
  await expect(tour).toHaveCount(0);
  await page.reload();
  await expect(tour).toBeVisible({ timeout: 15_000 });
  await expect(tour.getByText("ETAPA 2 DE 6", { exact: true })).toBeVisible();
  await expect(tour.getByRole("heading", { name: "Processos" })).toBeVisible();
  await openTab(page, "Financeiro");
  await expectSelectedNavigation(page, "Financeiro");
  await expect(tour).toHaveCount(0);
  expect(await readGuidedTourProgress(page, request)).toMatchObject({ tourId: "office_basics_v1", status: "in_progress", stepIndex: 1 });
  // A fresh tabs stack must preserve an explicit destination with a tour in progress.
  await page.goto("/agenda?quick=appointment");
  await expect(page.getByLabel("Título do compromisso", { exact: true })).toBeVisible();
  await closeDrawer(page, "agenda-appointment-dialog");
  await expectSelectedNavigation(page, "Agenda");
  await expect(tour).toHaveCount(0);
  await page.getByTestId("guided-tour-help").click();
  await expect(tour).toBeVisible();
  await expect(tour.getByText("ETAPA 2 DE 6", { exact: true })).toBeVisible();
  await expect(tour.getByRole("heading", { name: "Processos" })).toBeVisible();
  await expectSelectedNavigation(page, "Processos");
  await page.getByRole("button", { name: "Pular tour" }).click();
  await expect(tour).toHaveCount(0);

  const skippedProgress = await readGuidedTourProgress(page, request);
  expect(skippedProgress).toMatchObject({ tourId: "office_basics_v1", status: "skipped", stepIndex: 1 });
  await expect.poll(async () => (await readGuidedTourScreens(page, request)).seenScreenIds).toEqual(expect.arrayContaining(["cases", "today"]));
  const staleTourWrite = await request.put(`${E2E_API_BASE_URL}/api/onboarding/office-tour-v1`, {
    headers: { Cookie: await apiCookieHeader(page) }, data: { status: "in_progress", stepIndex: 0, expectedUpdatedAt: null },
  });
  expect(staleTourWrite.status()).toBe(409);
  const invalidTourCompletion = await request.put(`${E2E_API_BASE_URL}/api/onboarding/office-tour-v1`, {
    headers: { Cookie: await apiCookieHeader(page) }, data: { status: "completed", stepIndex: 1, expectedUpdatedAt: skippedProgress.updatedAt },
  });
  expect(invalidTourCompletion.status()).toBe(400);

  const unauthorizedScreenGuides = await request.get(`${E2E_API_BASE_URL}/api/onboarding/office-screens-v1`);
  expect(unauthorizedScreenGuides.status()).toBe(401);
  const invalidScreenGuide = await request.post(`${E2E_API_BASE_URL}/api/onboarding/office-screens-v1`, {
    headers: { Cookie: await apiCookieHeader(page) }, data: { screenId: "client-files" },
  });
  expect(invalidScreenGuide.status()).toBe(400);

  const screensSeenBeforeContextualVisits = (await readGuidedTourScreens(page, request)).seenScreenIds;
  const screenCard = page.getByTestId("guided-screen-card");
  let calendarSaveFailuresRemaining = 1;
  await page.route("**/api/onboarding/office-screens-v1", async (route) => {
    const request = route.request();
    if (request.method() === "POST" && request.postDataJSON()?.screenId === "calendar" && calendarSaveFailuresRemaining > 0) {
      calendarSaveFailuresRemaining -= 1;
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "temporary_unavailable" }) });
      return;
    }
    await route.continue();
  });
  for (const { tab, title, screenId } of [
    { tab: "Agenda", title: "Agenda", screenId: "calendar" },
    { tab: "Financeiro", title: "Financeiro", screenId: "finance" },
    { tab: "Pesquisa", title: "Pesquisa", screenId: "research" },
    { tab: "Arquivos", title: "Arquivos", screenId: "files" },
  ]) {
    await openTab(page, tab);
    if (screensSeenBeforeContextualVisits.includes(screenId)) {
      await expect(screenCard).toHaveCount(0);
    } else {
      await expect(screenCard).toBeVisible();
      await expect(screenCard.getByRole("heading", { name: title })).toBeVisible();
      await expect(screenCard.getByText("Como usar", { exact: true })).toBeVisible();
      const targetByScreen: Record<string, string> = {
        calendar: "agenda.new-entry", finance: "finance.new-entry", research: "research.question", files: "files.add-document",
      };
      await assertTourSpotlightGeometry(page, targetByScreen[screenId]!, "guided-screen-card");
      await page.getByRole("button", { name: "Fechar guia", exact: true }).click();
      if (screenId === "calendar") {
        await expect(screenCard).toBeVisible();
        await expect(screenCard.getByText("Não foi possível acessar o escritório agora. Tente novamente.", { exact: true })).toBeVisible();
        await expect(screenCard.getByRole("button", { name: "Tentar salvar orientação" })).toBeVisible();
        await screenCard.getByRole("button", { name: "Tentar salvar orientação" }).click();
        await expect(screenCard).toHaveCount(0);
        expect(calendarSaveFailuresRemaining).toBe(0);
      }
      await expect(screenCard).toHaveCount(0);
      await expect.poll(async () => (await readGuidedTourScreens(page, request)).seenScreenIds).toContain(screenId);
    }
    const marked = await request.post(`${E2E_API_BASE_URL}/api/onboarding/office-screens-v1`, {
      headers: { Cookie: await apiCookieHeader(page) }, data: { screenId },
    });
    expect(marked.status()).toBe(200);
  }
  await page.unroute("**/api/onboarding/office-screens-v1");
  expect((await readGuidedTourScreens(page, request)).seenScreenIds).toEqual(expect.arrayContaining(["today", "cases", "calendar", "finance", "research", "files"]));
  await openTab(page, "Agenda");
  await expect(screenCard).toHaveCount(0);
  await page.getByTestId("guided-tour-help").click();
  await expect(screenCard).toBeVisible();
  await expect(screenCard.getByRole("heading", { name: "Agenda" })).toBeVisible();
  await page.getByRole("button", { name: "Ver tour completo" }).click();

  await openTab(page, "Hoje");
  await reopenTourFromHelp(page);
  await expect(tour).toBeVisible();
  const tourScreens = ["Hoje", "Processos", "Agenda", "Financeiro", "Pesquisa", "Arquivos"];
  for (let index = 0; index < tourScreens.length; index += 1) {
    await expect(tour.getByText(`ETAPA ${index + 1} DE 6`, { exact: true })).toBeVisible();
    await expect(tour.getByRole("heading", { name: tourScreens[index]! })).toBeVisible();
    const targetByScreen = ["today.new-task", "cases.new-process", "agenda.new-entry", "finance.new-entry", "research.question", "files.add-document"];
    await assertTourSpotlightGeometry(page, targetByScreen[index]!);
    await page.getByRole("button", { name: index === tourScreens.length - 1 ? "Concluir tour" : "Próxima tela" }).click();
  }
  await expect(tour).toHaveCount(0);
  expect(await readGuidedTourProgress(page, request)).toMatchObject({ tourId: "office_basics_v1", status: "completed", stepIndex: 5 });
  await page.reload();
  await expect(tour).toHaveCount(0);
}

async function openTab(page: Page, name: string) {
  const desktopNavigation = (page.viewportSize()?.width ?? 0) >= 1024;
  const navigationTablist = page.getByRole("tablist", { name: desktopNavigation ? "Áreas do escritório" : "Navegação principal" });
  const navigationTabs = navigationTablist.getByRole("tab", { name, exact: true });
  if (["Hoje", "Processos", "Agenda", "Financeiro"].includes(name)) {
    await expect(navigationTabs).toBeVisible({ timeout: 10_000 });
    await navigationTabs.click();
    return;
  }
  const secondaryTabs = page.getByRole("tab", { name, exact: true });
  if (desktopNavigation && await secondaryTabs.count()) {
    await expect(secondaryTabs.first()).toBeVisible({ timeout: 10_000 });
    await secondaryTabs.first().click();
    return;
  }
  const visibleSecondaryTab = await visibleActiveTabElement(secondaryTabs);
  if (visibleSecondaryTab) { await visibleSecondaryTab.click(); return; }
  await page.getByRole("button", { name: "Mais áreas", exact: true }).click();
  await page.getByRole("dialog", { name: "Mais áreas" }).getByRole("button", { name, exact: true }).click();
}

async function fillRelationSearchIfVisible(container: Page | Locator, pickerTestId: string, query: string) {
  const search = container.getByTestId(`${pickerTestId}-search`);
  if (await search.isVisible().catch(() => false)) await search.fill(query);
}

async function closeDrawer(page: Page, dialogTestId: string) {
  await page.getByTestId(dialogTestId).getByRole("button", { name: "Fechar painel" }).click();
}

async function expectSelectedNavigation(page: Page, name: string) {
  const desktopTab = page.getByRole("tablist", { name: "Áreas do escritório" }).getByRole("tab", { name, exact: true });
  if (await desktopTab.count()) { await expect(desktopTab.first()).toHaveAttribute("aria-selected", "true"); return; }
  const mobileTab = page.getByRole("tablist", { name: "Navegação principal" }).getByRole("tab", { name, exact: true });
  if (await mobileTab.count()) { await expect(mobileTab).toHaveAttribute("aria-selected", "true"); return; }
  if (name === "Conta") {
    const accountTab = page.getByRole("tab", { name, exact: true });
    if (await accountTab.count()) { await expect(accountTab.first()).toHaveAttribute("aria-selected", "true"); return; }
  }
  await expect(page.getByRole("button", { name: "Mais áreas", exact: true })).toHaveAttribute("aria-selected", "true");
}

async function selectAgendaView(page: Page, view: "calendar" | "tasks") {
  const selectedName = view === "calendar" ? "Agenda selecionada" : "Tarefas selecionadas";
  const optionName = view === "calendar" ? "Agenda" : "Tarefas";
  if (await page.getByRole("button", { name: selectedName, exact: true }).count() === 0) {
    await page.getByRole("button", { name: optionName, exact: true }).click();
  }
  await expect(page.getByRole("button", { name: selectedName, exact: true })).toBeVisible();
}

function agendaMonthTitle(page: Page) {
  return page.getByRole("heading", { name: /^(janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+\d{4}$/i });
}

async function reopenTourFromHelp(page: Page) {
  await expect(page.getByRole("tab", { name: "Hoje" })).toHaveAttribute("aria-selected", "true");
  const tour = page.getByTestId("guided-tour-card");
  if (await tour.isVisible().catch(() => false)) return;
  const helpButton = page.getByTestId("guided-tour-help");
  await expect(helpButton).toHaveCount(1);
  await expect(helpButton).toBeVisible();
  await helpButton.click();
  const screenGuide = page.getByTestId("guided-screen-card");
  if (await screenGuide.isVisible().catch(() => false)) {
    await screenGuide.getByRole("button", { name: "Ver tour completo" }).click();
  }
}

async function connectThroughOAuthFixture(page: Page, provider: "google" | "microsoft") {
  const buttonName = provider === "google" ? "Conectar Google Drive" : "Conectar Microsoft OneDrive";
  const authorizationPattern = provider === "google"
    ? /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth(?:\?|$)/
    : /^https:\/\/login\.microsoftonline\.com\/common\/oauth2\/v2\.0\/authorize(?:\?|$)/;
  const fixtureAuthorization = async (route: Route) => {
    const authUrl = new URL(route.request().url());
    const redirectUri = authUrl.searchParams.get("redirect_uri");
    const state = authUrl.searchParams.get("state");
    const challenge = authUrl.searchParams.get("code_challenge");
    if (!redirectUri || !state || !challenge) return route.fulfill({ status: 400, body: "fixture request invalid" });
    const callback = new URL(redirectUri);
    callback.searchParams.set("code", `${provider}.${challenge}.${randomUUID()}`);
    callback.searchParams.set("state", state);
    return route.fulfill({ status: 302, headers: { Location: callback.toString() } });
  };
  await page.route(authorizationPattern, fixtureAuthorization);
  try {
    const authorizationRequest = page.waitForRequest((request) => authorizationPattern.test(request.url()));
    await page.getByRole("button", { name: buttonName }).click();
    const authUrl = new URL((await authorizationRequest).url());

    expect(authUrl.searchParams.get("response_type")).toBe("code");
    expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authUrl.searchParams.get("state")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(authUrl.searchParams.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const requestedScopes = (authUrl.searchParams.get("scope") ?? "").split(/\s+/);
    expect(requestedScopes).toContain(provider === "google" ? "https://www.googleapis.com/auth/drive.file" : "Files.Read");
    await expect(page.getByRole("heading", { name: "Conta conectada" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("A autorização foi guardada com segurança. A próxima etapa é escolher quais documentos o escritório quer vincular.")).toBeVisible();
    expect(new URL(page.url()).searchParams.get("code")).toBeNull();
    expect(page.url()).not.toMatch(/access_token|refresh_token|client_secret/i);
    return authUrl;
  } finally {
    await page.unroute(authorizationPattern, fixtureAuthorization);
  }
}

async function returnToIntegrationSettings(page: Page) {
  await page.getByRole("button", { name: "Voltar ao escritório" }).click();
  await openSettingsSection(page, "Integrações");
  await expect(page.getByRole("heading", { name: "Integrações" })).toBeVisible();
}

async function openSettingsSection(page: Page, section: "Integrações" | "Central de automações") {
  await openTab(page, "Configurações");
  const heading = page.getByRole("heading", { name: section, exact: true });
  const sectionContent = section === "Integrações"
    ? page.getByRole("button", { name: "Salvar configuração Google", exact: true })
    : page.getByRole("switch", { name: "Consultar automaticamente" });
  if (await sectionContent.isVisible().catch(() => false)) {
    await expect(heading).toBeVisible();
    return;
  }
  await expect(page.getByRole("button", { name: "Abrir integrações", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Abrir central de automações", exact: true })).toBeVisible();
  const entryLabel = section === "Integrações" ? "Abrir integrações" : "Abrir central de automações";
  await page.getByRole("button", { name: entryLabel, exact: true }).click();
  await expect(heading).toBeVisible();
}

async function activeTabElement(locator: Locator): Promise<Locator> {
  for (let index = 0; index < await locator.count(); index += 1) {
    const candidate = locator.nth(index);
    const belongsToInactiveTab = await candidate.evaluate((element) => Boolean(element.closest("[inert]")));
    if (!belongsToInactiveTab) return candidate;
  }
  throw new Error("Não encontrei o elemento na aba ativa.");
}

async function visibleActiveTabElement(locator: Locator): Promise<Locator | null> {
  for (let index = 0; index < await locator.count(); index += 1) {
    const candidate = locator.nth(index);
    if (await candidate.evaluate((element) => Boolean(element.closest("[inert]")))) continue;
    if (await candidate.isVisible().catch(() => false)) return candidate;
  }
  return null;
}

async function expectWorkspaceTabAfterReload(page: Page, tab: "Processos" | "Financeiro", route: string, inactiveHeading: string) {
  const path = new URL(page.url()).pathname;
  expect(path, `A URL após reload deveria identificar a aba ${tab}`).toBe(route);
  await expectSelectedNavigation(page, tab);
  const activeHeading = tab === "Processos" ? "Processos, assuntos e clientes" : tab;
  await expect(await activeTabElement(page.getByRole("heading", { name: activeHeading, exact: true }))).toBeVisible();

  const inactiveHeadings = page.getByRole("heading", { name: inactiveHeading, exact: true });
  for (let index = 0; index < await inactiveHeadings.count(); index += 1) {
    const heading = inactiveHeadings.nth(index);
    const belongsToInactiveTab = await heading.evaluate((element) => Boolean(element.closest("[inert]")));
    if (!belongsToInactiveTab) {
      await expect(heading, `Conteúdo de ${inactiveHeading} não pode estar visível quando ${tab} está selecionada`).toBeHidden();
    }
  }
}

async function expectBrandLogoRendered(page: Page, allowInert = false) {
  const logos = page.getByRole("img", { name: "Logotipo MB Advocacia de Márcia Boaventura" });
  if (!allowInert) {
    await expect.poll(async () => {
      for (let index = 0; index < await logos.count(); index += 1) {
        if (await logos.nth(index).evaluate((element) => !element.closest("[inert]"))) return true;
      }
      return false;
    }, { timeout: 10_000 }).toBe(true);
  }
  const logo = allowInert ? logos.first() : await activeTabElement(logos);
  await expect(logo).toBeVisible();
  await expect.poll(async () => logo.evaluate((element) => element instanceof HTMLImageElement
    ? { complete: element.complete, width: element.naturalWidth, height: element.naturalHeight }
    : null)).toEqual({ complete: true, width: 278, height: 126 });
  const box = await logo.boundingBox();
  const viewport = page.viewportSize();
  expect(box).not.toBeNull();
  expect(viewport).not.toBeNull();
  expect(box!.width).toBeGreaterThan(0);
  expect(box!.height).toBeGreaterThan(0);
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport!.width + 1);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport!.height + 1);
}

async function clickButtonInActiveTab(page: Page, name: string) {
  await (await activeTabElement(page.getByRole("button", { name }))).click();
}

async function signOutFromActiveTab(page: Page) {
  const buttons = page.getByRole("button", { name: "Sair da conta" });
  for (let index = 0; index < await buttons.count(); index += 1) {
    const candidate = buttons.nth(index);
    const belongsToInactiveTab = await candidate.evaluate((element) => Boolean(element.closest("[inert]")));
    if (!belongsToInactiveTab) {
      await candidate.click();
      return;
    }
  }
  throw new Error("Não encontrei o controle de saída da aba ativa.");
}

async function capturePage(page: Page, testInfo: TestInfo, name: string) {
  const screenshot = await page.screenshot({ fullPage: true });
  const screenshotPath = testInfo.outputPath(`${name}.png`);
  await mkdir(dirname(screenshotPath), { recursive: true });
  await writeFile(screenshotPath, screenshot);
  await testInfo.attach(name, { body: screenshot, contentType: "image/png" });
}

async function captureAtViewport(page: Page, testInfo: TestInfo, name: string, width: number, height: number, primaryAction?: Locator) {
  await page.setViewportSize({ width, height });
  await expect(await activeTabElement(page.getByTestId("workspace-session-bar"))).toBeVisible();
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.querySelectorAll("*").forEach((node) => {
      if (!(node instanceof HTMLElement)) return;
      const element = node;
      const overflowY = getComputedStyle(element).overflowY;
      if (element.scrollHeight > element.clientHeight && overflowY !== "visible" && overflowY !== "hidden") {
        element.scrollTop = 0;
      }
    });
  });
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expectBrandLogoRendered(page);
  if (primaryAction) await expectControlsNotToOverlap(page.getByTestId("guided-tour-help"), primaryAction);
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth + 1);
  await capturePage(page, testInfo, `${name}-${width}x${height}`);
}

async function expectControlsNotToOverlap(helpAction: Locator, primaryAction: Locator) {
  const [helpBounds, actionBounds] = await Promise.all([helpAction.boundingBox(), primaryAction.boundingBox()]);
  expect(helpBounds).not.toBeNull();
  expect(actionBounds).not.toBeNull();
  if (!helpBounds || !actionBounds) throw new Error("Não foi possível medir os controles do cabeçalho.");
  const separated = helpBounds.x + helpBounds.width <= actionBounds.x || actionBounds.x + actionBounds.width <= helpBounds.x ||
    helpBounds.y + helpBounds.height <= actionBounds.y || actionBounds.y + actionBounds.height <= helpBounds.y;
  expect(separated, "Ajuda não pode cobrir a ação principal do cabeçalho").toBe(true);
}

function taskDateAfterDays(days: number): { input: string; iso: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((item) => item.type === type)?.value);
  const date = new Date(Date.UTC(part("year"), part("month") - 1, part("day") + days));
  const iso = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
  return { iso, input: `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` };
}

async function selectAgendaDay(page: Page, targetDate: string): Promise<string> {
  const monthNames = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const visibleMonthTitle = (await agendaMonthTitle(page).innerText()).toLocaleLowerCase("pt-BR");
  const titleParts = visibleMonthTitle.split(/\s+/);
  const visibleMonthName = titleParts[0];
  const visibleYear = Number(titleParts[titleParts.length - 1]);
  const visibleMonth = monthNames.indexOf(visibleMonthName!) + 1;
  const monthIndex = (year: number, month: number) => year * 12 + month - 1;
  let monthDelta = monthIndex(Number(targetDate.slice(0, 4)), Number(targetDate.slice(5, 7)))
    - monthIndex(visibleYear, visibleMonth);
  while (monthDelta > 0) {
    await page.getByRole("button", { name: "Mês seguinte" }).click();
    monthDelta -= 1;
  }
  while (monthDelta < 0) {
    await page.getByRole("button", { name: "Mês anterior" }).click();
    monthDelta += 1;
  }
  const fullDateLabel = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "full" })
    .format(new Date(`${targetDate}T12:00:00.000Z`));
  await page.getByRole("button", { name: fullDateLabel, exact: false }).click();
  return fullDateLabel;
}

async function saveEditedFinancialEntry(page: Page) {
  const dialog = page.getByRole("dialog", { name: "Editar lançamento" });
  await expect(dialog.getByTestId("finance-entry-form")).toBeVisible();
  const saveButton = dialog.getByRole("button", { name: "Salvar alterações" });
  await expect(saveButton).toBeVisible();
  await saveButton.click();
}

test("manutenção pausa a API antes de D1 e informa a pessoa na tela", async ({ page, request }) => {
  const origin = E2E_WEB_BASE_URL;
  const health = await request.get(`${E2E_MAINTENANCE_API_BASE_URL}/health`, { headers: { Origin: origin } });
  expect(health.status()).toBe(200);
  expect(health.headers()["access-control-allow-origin"]).toBe(origin);
  expect(await health.json()).toMatchObject({ status: "ok", maintenanceMode: true, database: "not_checked" });

  const blockedRequests: Array<{ path: string; method: string; data?: object }> = [
    { path: "/api/session", method: "GET" },
    { path: "/api/auth/get-session", method: "GET" },
    { path: "/api/setup/owner", method: "POST", data: {} },
    { path: "/api/onboarding/office-tour-v1", method: "PUT", data: {} },
    { path: "/api/clients/synthetic-client", method: "PATCH", data: {} },
    { path: "/api/clients/synthetic-client", method: "DELETE" },
    { path: "/api/session", method: "OPTIONS" },
    { path: "/api/documents", method: "GET" },
    { path: "/api/documents", method: "POST", data: {} },
    { path: "/__e2e/auth/reset-email", method: "GET" },
  ];
  for (const blocked of blockedRequests) {
    const response = await request.fetch(`${E2E_MAINTENANCE_API_BASE_URL}${blocked.path}`, {
      method: blocked.method,
      headers: { Origin: origin, "Content-Type": "application/json" },
      ...(blocked.data ? { data: blocked.data } : {}),
    });
    expect(response.status(), `${blocked.method} ${blocked.path}`).toBe(503);
    expect(response.headers()["retry-after"]).toBe("60");
    expect(await response.json()).toEqual({ error: "maintenance" });
  }

  await page.route("**/health", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ status: "ok", service: "marcia-api", maintenanceMode: true, database: "not_checked" }),
  }));
  await page.goto("/");
  await expect(page.getByText(/O sistema do escritório está em manutenção/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Entrar com e-mail" })).toBeDisabled();

  await page.unroute("**/health");
  await page.getByRole("button", { name: "Verificar se o sistema voltou" }).click();
  await expect(page.getByRole("button", { name: "Entrar com e-mail" })).toBeEnabled();
});

test("mantém a aba selecionada e o conteúdo correspondente após recarregar Processos e Financeiro", async ({ page, request, browser }, testInfo) => {
  test.setTimeout(180_000);
  await signInOrSetUp(page, request, browser, testInfo);
  await completeFirstUseTour(page, request);

  await openTab(page, "Processos");
  await expect(page).toHaveURL(/\/processos\/?$/);
  await openTab(page, "Financeiro");
  await expect(page).toHaveURL(/\/financeiro\/?$/);
  await openTab(page, "Processos");
  await expect(page).toHaveURL(/\/processos\/?$/);
  await page.reload();
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
  await expect(page.getByText("Carregando dados do escritório…", { exact: true })).toHaveCount(0);
  await expectWorkspaceTabAfterReload(page, "Processos", "/processos", "Financeiro");
  await expect(page.getByTestId("process-collection-courtCases")).toHaveAttribute("aria-selected", "true");
  await capturePage(page, testInfo, "refresh-processos-after-reload");

  await openTab(page, "Financeiro");
  await expect(page).toHaveURL(/\/financeiro\/?$/);
  await page.reload();
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
  await expect(page.getByText("Carregando…", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Carregando lançamentos…", { exact: true })).toHaveCount(0);
  await expectWorkspaceTabAfterReload(page, "Financeiro", "/financeiro", "Processos, assuntos e clientes");
  await capturePage(page, testInfo, "refresh-financeiro-after-reload");
});

test("sugere destinatários do DJEN e só preenche o cliente após seleção", async ({ page, request }, testInfo) => {
  test.setTimeout(180_000);
  if (queryE2eD1("SELECT status FROM setup_control WHERE id = 1")[0]?.status === "ready") {
    const response = await request.post(`${E2E_API_BASE_URL}/api/setup/owner`, {
      headers: { Origin: E2E_WEB_BASE_URL },
      data: { name: E2E_USER.name, email: E2E_USER.email, password: WORKSPACE_SETUP_PASSWORD, setupToken: E2E_SETUP_TOKEN },
    });
    expect(response.status()).toBe(200);
  }
  await page.goto("/");
  await signIn(page);
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
  await expect(page.getByLabel("Quantidade de assuntos ativos")).toHaveCount(0);
  await expect(page.getByText("Dados exibidos pela API do escritório. Se a conexão ou sessão falhar, os registros não serão apresentados como salvos.", { exact: true })).toHaveCount(0);
  await openTab(page, "Processos");
  const closeGuide = page.getByRole("button", { name: "Fechar guia desta tela" });
  if (await closeGuide.isVisible()) await closeGuide.click();
  await page.getByTestId("tour-anchor-cases.new-process").getByRole("button", { name: "Novo processo", exact: true }).click();
  const number = syntheticDjenCaseNumber("444444");
  let lookups = 0;
  await page.route(`${E2E_API_BASE_URL}/api/court-cases/djen-recipients`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    lookups += 1;
    expect(route.request().postDataJSON()).toMatchObject({ page: 1 });
    return route.fulfill({
      json: { recipients: [{ name: "Pessoa fictícia DJEN", pole: "A" }], hasMore: false },
      headers: { "Access-Control-Allow-Origin": E2E_WEB_BASE_URL, "Access-Control-Allow-Credentials": "true" },
    });
  });
  await page.getByTestId("court-number-input").fill(number);
  expect(lookups).toBe(0);
  await page.getByRole("button", { name: "Buscar destinatários no DJEN", exact: true }).click();
  const selector = page.getByTestId("djen-recipient-picker");
  await expect(selector).toBeVisible();
  await expect(page.getByTestId("court-case-new-client-name")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Pessoa fictícia DJEN/u })).toBeVisible();
  await capturePage(page, testInfo, "djen-destinatarios-cnj");
  await page.getByRole("button", { name: /Pessoa fictícia DJEN/u }).click();
  await expect(page.getByTestId("court-case-new-client-name")).toHaveValue("Pessoa fictícia DJEN");
  expect(lookups).toBe(1);
});

test("organiza resultado da OAB em painel visível e retoma o rascunho", async ({ page, request }, testInfo) => {
  test.setTimeout(90_000);
  if (queryE2eD1("SELECT status FROM setup_control WHERE id = 1")[0]?.status === "ready") {
    const response = await request.post(`${E2E_API_BASE_URL}/api/setup/owner`, {
      headers: { Origin: E2E_WEB_BASE_URL },
      data: { name: E2E_USER.name, email: E2E_USER.email, password: WORKSPACE_SETUP_PASSWORD, setupToken: E2E_SETUP_TOKEN },
    });
    expect(response.status()).toBe(200);
  }
  await page.goto("/");
  await signIn(page);
  await expect(page.getByRole("heading", { name: /^(Bom dia|Boa tarde|Boa noite),/u })).toBeVisible();
  const progress = await readGuidedTourProgress(page, request);
  const headers = { Cookie: await apiCookieHeader(page), Origin: E2E_WEB_BASE_URL };
  const dismissedTour = await request.put(`${E2E_API_BASE_URL}/api/onboarding/office-tour-v1`, {
    headers, data: { status: "skipped", stepIndex: 0, expectedUpdatedAt: progress.updatedAt },
  });
  expect(dismissedTour.status()).toBe(200);
  const seen = await request.post(`${E2E_API_BASE_URL}/api/onboarding/office-screens-v1`, { headers, data: { screenId: "cases" } });
  expect(seen.status()).toBe(200);
  await page.goto("/processos");
  await expect(page.getByRole("heading", { name: "Processos, assuntos e clientes", exact: true })).toBeVisible();
  const caseNumber = syntheticDjenCaseNumber("444444");
  const id = "triagem-painel-sintetico";
  const requestedPages: number[] = [];
  await page.route(`${E2E_API_BASE_URL}/api/court-cases/discover-djen`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const { page: pageNumber } = route.request().postDataJSON() as { page: number };
    requestedPages.push(pageNumber);
    return route.fulfill({
      headers: { "Access-Control-Allow-Origin": E2E_WEB_BASE_URL, "Access-Control-Allow-Credentials": "true" },
      json: {
        source: "DJEN", checkedAt: new Date().toISOString(), page: pageNumber, sourceCount: 2,
        returnedCount: 1, omittedCount: 0, hasMore: pageNumber === 1,
        items: [{ discoveryId: pageNumber === 1 ? id : "triagem-pagina-2-sintetica",
          discoveryStatus: "pending", discoveryUpdatedAt: new Date().toISOString(), existingCaseId: null,
          caseNumber: pageNumber === 1 ? caseNumber : syntheticDjenCaseNumber("444444", 1), tribunalCode: "TJPR", availableOn: "2099-01-10", alreadyRegistered: false,
          recipients: [{ name: "Pessoa fictícia da triagem", pole: "A" }] }],
      },
    });
  });
  await page.getByRole("button", { name: "Buscar processos por OAB", exact: true }).click();
  const filters = page.getByRole("button", { name: "Alterar filtros", exact: true });
  if (await filters.isVisible()) await filters.click();
  await page.getByTestId("djen-oab-number").fill("444444");
  await page.getByTestId("djen-oab-state").fill("Paraná");
  await page.getByTestId("djen-uf-PR").click();
  await expect(page.getByTestId("djen-start-date")).toHaveCount(0);
  await page.getByTestId("djen-period-custom").click();
  await page.getByTestId("djen-start-date-calendar-toggle").click();
  const calendar = page.getByTestId("djen-start-date-calendar");
  const nextMonth = calendar.getByRole("button", { name: "Mês seguinte" });
  await nextMonth.scrollIntoViewIfNeeded();
  await expect(nextMonth).toBeInViewport();
  const currentMonth = await calendar.getByRole("heading").innerText();
  await nextMonth.click();
  await expect(calendar.getByRole("heading")).not.toHaveText(currentMonth);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await capturePage(page, testInfo, "djen-calendario");
  await page.getByTestId("djen-start-date-calendar-toggle").click();
  await page.getByTestId("djen-period-last30").click();

  await page.getByTestId("djen-search-button").click();
  const row = page.getByTestId(`oab-discovery-item-${id}`);
  await expect(row).toHaveCount(1);
  await expect(page.getByTestId("oab-discovery-item-triagem-pagina-2-sintetica")).toBeVisible({ timeout: 20_000 });
  await capturePage(page, testInfo, "djen-lista-unica");
  const open = row.getByTestId(`oab-discovery-open-${id}`);
  await open.click();
  const panel = page.getByTestId("oab-discovery-organize-dialog");
  await expect(panel).toBeVisible();
  const viewport = page.viewportSize()!;
  if (viewport.width < 1024) {
    await expect.poll(async () => {
      const box = await panel.boundingBox();
      return box && Math.abs(box.x) < 2 && Math.abs(box.y) < 2
        && Math.abs(box.width - viewport.width) < 2 && Math.abs(box.height - viewport.height) < 2;
    }).toBe(true);
    await expect(panel.getByTestId("oab-discovery-organize-dialog-sidebar")).toHaveCount(0);
  } else {
    await expect.poll(async () => {
      const box = await panel.boundingBox();
      return box && box.width >= 900 && Math.abs(box.x - (viewport.width - box.width) / 2) < 2;
    }).toBe(true);
    if (viewport.width >= 1280) {
      await expect(panel.getByTestId("oab-discovery-organize-dialog-sidebar")).toBeVisible();
    }
  }
  const back = panel.getByRole("button", { name: "Voltar aos resultados", exact: true });
  const save = panel.getByTestId(`oab-discovery-resolve-${id}`);
  await expect(save).toBeInViewport();
  await panel.getByRole("button", { name: /Pessoa fictícia da triagem/u }).click();
  const name = panel.getByTestId(`oab-discovery-client-name-${id}`);
  await expect(name).toHaveValue("Pessoa fictícia da triagem");
  if (viewport.width >= 1280) {
    const secondId = "triagem-pagina-2-sintetica";
    await panel.getByTestId(`oab-discovery-sidebar-${secondId}`).click();
    await expect(panel.getByTestId(`oab-discovery-resolve-${secondId}`)).toBeVisible();
    await panel.getByTestId(`oab-discovery-sidebar-${id}`).click();
    await expect(name).toHaveValue("Pessoa fictícia da triagem");
  }
  await capturePage(page, testInfo, "djen-pre-cadastro-visivel");
  await back.click();
  await expect(panel).toHaveCount(0);
  await expect(open).toBeFocused();
  await open.click();
  await expect(name).toHaveValue("Pessoa fictícia da triagem");
  expect(requestedPages).toEqual([1, 2]);
});

test("restaura o foco ao alternar ações rápidas financeiras", async ({ page, request, browser }, testInfo) => {
  test.setTimeout(180_000);
  await signInOrSetUp(page, request, browser, testInfo);
  await completeFirstUseTour(page, request);
  await openTab(page, "Hoje");

  const quickActions = page.getByTestId("today-quick-actions");
  const actions = [
    { action: "Registrar receita", selected: "Receita selecionada" },
    { action: "Lançar despesa", selected: "Despesa selecionada" },
  ] as const;
  for (const { action, selected } of actions) {
    await quickActions.getByRole("button", { name: action }).click();
    await expect(page.getByRole("textbox", { name: "Descrição do lançamento" })).toBeFocused();
    await expect(page.getByRole("button", { name: selected })).toBeVisible();
    if (action === "Registrar receita") {
      await expect(page.getByTestId("finance-entry-dialog")).toHaveCSS("opacity", "1");
      await capturePage(page, testInfo, "finance-modal");
    }
    await closeDrawer(page, "finance-entry-dialog");
    await expect(page.getByTestId("finance-entry-form")).toHaveCount(0);
    await openTab(page, "Hoje");
  }

  await page.getByRole("button", { name: "Nova tarefa", exact: true }).click();
  const taskDialog = page.getByTestId("agenda-task-dialog");
  await expect(taskDialog.getByTestId("agenda-task-title-input")).toBeFocused();
  await expect(taskDialog.getByRole("button", { name: "Cadastrar tarefa", exact: true })).toBeInViewport();
  const viewport = page.viewportSize()!;
  await expect.poll(async () => {
    const box = await taskDialog.boundingBox();
    return box && (viewport.width < 1024
      ? Math.abs(box.width - viewport.width) < 2 && Math.abs(box.height - viewport.height) < 2 && Math.abs(box.y) < 2
      : Math.abs(box.width - 540) < 2 && Math.abs(box.x - (viewport.width - box.width) / 2) < 2);
  }).toBe(true);
  await expect(taskDialog).toHaveCSS("opacity", "1");
  await capturePage(page, testInfo, "agenda-task-modal");
  await closeDrawer(page, "agenda-task-dialog");
  await expect(taskDialog).toHaveCount(0);
});

test("ações do cabeçalho de processos cabem no viewport mobile depois do tour", async ({ page, request, browser }, testInfo) => {
  test.setTimeout(180_000);
  await signInOrSetUp(page, request, browser, testInfo);
  await completeFirstUseTour(page, request);
  await page.setViewportSize({ width: 390, height: 844 });
  await openTab(page, "Processos");

  const oabButton = page.getByRole("button", { name: "Buscar processos por OAB", exact: true });
  const newProcessButton = page.getByRole("button", { name: "Novo processo", exact: true });
  await expect(oabButton).toBeVisible();
  await expect(newProcessButton).toBeVisible();
  const [oabBounds, newProcessBounds] = await Promise.all([oabButton.boundingBox(), newProcessButton.boundingBox()]);
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  expect(oabBounds).not.toBeNull();
  expect(newProcessBounds).not.toBeNull();
  if (!viewport || !oabBounds || !newProcessBounds) throw new Error("Não foi possível medir as ações de Processos no mobile.");
  for (const bounds of [oabBounds, newProcessBounds]) {
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width + 1);
  }
  expect(newProcessBounds.y).toBeGreaterThanOrEqual(oabBounds.y + oabBounds.height);
  const documentWidths = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  expect(documentWidths.scroll).toBeLessThanOrEqual(documentWidths.client + 1);
});

test("configura o escritório, registra processo, tarefa e financeiro e conserva os dados", async ({ page, request, browser, browserName }, testInfo) => {
  // This scenario covers auth, onboarding, all workspace areas, edge cases,
  // persistence, and desktop/mobile visual captures against a disposable D1.
  test.setTimeout(600_000);
  await signInOrSetUp(page, request, browser, testInfo);
  const sessionResponse = await request.get(`${E2E_API_BASE_URL}/api/session`, { headers: { Cookie: await apiCookieHeader(page) } });
  expect(sessionResponse.status()).toBe(200);
  const session = await sessionResponse.json() as { tenant: { id: string } };
  const tenantId = sqlOpaqueId(session.tenant.id);
  executeSyntheticD1Sql(`
    DELETE FROM integration_credential_audit_events WHERE tenant_id = ${tenantId} AND provider = 'google_drive';
    DELETE FROM integration_connection_audit_events WHERE tenant_id = ${tenantId} AND provider = 'google_drive';
    DELETE FROM integration_oauth_transactions WHERE tenant_id = ${tenantId} AND provider = 'google_drive';
    DELETE FROM integration_connections WHERE tenant_id = ${tenantId} AND provider = 'google_drive';
    DELETE FROM integration_credentials WHERE tenant_id = ${tenantId} AND provider = 'google_drive';
  `);
  await completeFirstUseTour(page, request);
  await openTab(page, "Processos");
  const caseStatusTabs = page.getByRole("tablist", { name: "Status dos processos" });
  await expect(caseStatusTabs.getByRole("tab", { name: "Ativos" })).toHaveAttribute("aria-selected", "true");
  await caseStatusTabs.getByRole("tab", { name: "Arquivados" }).click();
  await expect(caseStatusTabs.getByRole("tab", { name: "Arquivados" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Sem processos" })).toBeVisible();
  await caseStatusTabs.getByRole("tab", { name: "Ativos" }).click();
  const newProcessButton = page.getByRole("button", { name: "Novo processo" });
  await expect(newProcessButton).toBeVisible();
  await expect(newProcessButton).toHaveCSS("background-color", "rgb(111, 42, 56)");
  await expect(newProcessButton).toHaveCSS("border-color", "rgb(111, 42, 56)");
  await expect(newProcessButton.getByText("Novo processo", { exact: true })).toHaveCSS("color", "rgb(253, 249, 244)");
  await expect(page.getByTestId("court-case-form")).toHaveCount(0);
  await page.getByRole("button", { name: "Novo processo" }).click();
  await expect(page.getByTestId("court-case-form")).toBeVisible();
  const courtPicker = page.getByTestId("court-picker-trigger");
  await expect(courtPicker).toBeFocused();
  await courtPicker.click();
  await page.getByRole("option", { name: "Outro tribunal" }).click();
  await page.getByLabel("Nome do outro tribunal").fill("Tribunal fictício em rascunho");
  await page.getByRole("button", { name: "Usar tribunal" }).click();
  await closeDrawer(page, "court-case-dialog");
  await expect(page.getByTestId("court-case-form")).toHaveCount(0);
  await page.getByRole("button", { name: "Continuar cadastro do processo" }).click();
  await expect(courtPicker).toHaveAccessibleName("Tribunal: Tribunal fictício em rascunho");
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(page.getByText("Descartar este cadastro? Os campos preenchidos serão apagados; nada foi salvo no escritório ainda.")).toBeVisible();
  await page.getByRole("button", { name: "Continuar preenchendo processo" }).click();
  await expect(courtPicker).toHaveAccessibleName("Tribunal: Tribunal fictício em rascunho");
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.getByRole("button", { name: "Descartar cadastro do processo" }).click();
  await expect(page.getByTestId("court-case-form")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Novo processo" })).toBeVisible();
  await openTab(page, "Hoje");
  const todayNewTask = page.getByRole("button", { name: "Nova tarefa", exact: true });
  await expect(todayNewTask).toBeVisible();
  await expect(todayNewTask).toHaveCSS("background-color", "rgb(111, 42, 56)");
  await expect(todayNewTask).toHaveCSS("border-color", "rgb(111, 42, 56)");
  const todayNewTaskBox = await todayNewTask.boundingBox();
  expect(todayNewTaskBox).not.toBeNull();
  expect(todayNewTaskBox!.y).toBeGreaterThanOrEqual(0);
  expect(todayNewTaskBox!.y + todayNewTaskBox!.height).toBeLessThanOrEqual(await page.evaluate(() => window.innerHeight));
  const todayWorkspaceSearch = page.getByRole("textbox", { name: "Buscar clientes, assuntos, processos, tarefas, compromissos ou lançamentos financeiros" });
  await expect(todayWorkspaceSearch).toBeVisible();
  const todayQuickActionsBox = await page.getByTestId("today-quick-actions").boundingBox();
  const todayWorkspaceSearchBox = await todayWorkspaceSearch.boundingBox();
  expect(todayQuickActionsBox).not.toBeNull();
  expect(todayWorkspaceSearchBox).not.toBeNull();
  expect(todayWorkspaceSearchBox!.y).toBeGreaterThan(todayQuickActionsBox!.y + todayQuickActionsBox!.height);
  await todayNewTask.click();
  await expect(page.getByRole("textbox", { name: "Título da tarefa" })).toBeFocused();
  await closeDrawer(page, "agenda-task-dialog");
  await expect(page.getByTestId("agenda-task-form")).toHaveCount(0);
  await openTab(page, "Hoje");
  await expect(page.getByRole("heading", { name: "Ações rápidas" })).toBeVisible();
  const quickActions = page.getByTestId("today-quick-actions");
  await expect(quickActions.getByRole("button", { name: "Nova tarefa", exact: true })).toHaveCount(0);
  await quickActions.getByRole("button", { name: "Novo processo" }).click();
  await expect(courtPicker).toBeFocused();
  await closeDrawer(page, "court-case-dialog");
  await expect(page.getByTestId("court-case-form")).toHaveCount(0);
  await openTab(page, "Hoje");
  await quickActions.getByRole("button", { name: "Registrar receita" }).click();
  await expect(page.getByRole("textbox", { name: "Descrição do lançamento" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Receita selecionada" })).toBeVisible();
  await closeDrawer(page, "finance-entry-dialog");
  await expect(page.getByTestId("finance-entry-form")).toHaveCount(0);
  await openTab(page, "Hoje");
  await quickActions.getByRole("button", { name: "Lançar despesa" }).click();
  await expect(page.getByRole("textbox", { name: "Descrição do lançamento" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Despesa selecionada" })).toBeVisible();
  await closeDrawer(page, "finance-entry-dialog");
  await expect(page.getByTestId("finance-entry-form")).toHaveCount(0);
  await openTab(page, "Hoje");
  const fixture = `E2E ${testInfo.project.name} tentativa ${testInfo.retry + 1}`;
  const clientName = `${fixture} — Cliente fictício`;
  const revisedClientName = `${fixture} — Cliente revisado`;
  const matterTitle = `${fixture} — Pasta de exemplo`;
  const renamedMatterTitle = `${fixture} — Pasta revisada`;
  const taskTitle = `${fixture} — Próximo passo de trabalho`;
  const renamedTaskTitle = `${fixture} — Providência revisada`;
  const taskSchedule = taskDateAfterDays(7);
  const revisedTaskSchedule = taskDateAfterDays(8);
  const appointmentSchedule = taskDateAfterDays(14);
  const expenseTitle = `${fixture} — Despesa fictícia`;
  const revisedExpenseTitle = `${fixture} — Despesa revisada`;
  const expenseCategory = `${fixture} — Categoria operacional`;
  const revisedExpenseCategory = `${fixture} — Categoria revista`;
  const serverUpdatedExpenseTitle = `${fixture} — Despesa corrigida em paralelo`;
  const appointmentTitle = `${fixture} — Reunião fictícia`;
  const revisedAppointmentTitle = `${fixture} — Reunião revisada`;
  const caseLabel = `${fixture} — Caso fictício`;
  const revisedCaseLabel = `${fixture} — Caso revisado`;
  const caseNoteBody = `${fixture} — Contato de exemplo registrado manualmente.`;
  const researchQuery = `${fixture} — responsabilidade civil falha na prestação de serviço`;
  const revisedResearchQuery = `${fixture} — responsabilidade civil em transporte de passageiros`;
  const socialDraftTopic = `${fixture} — Tema de divulgação sintético`;
  const socialDraftContent = `${fixture} — Texto sintético para validar o salvamento. Sem caso, cliente ou orientação jurídica.`;
  const concurrentSocialDraftContent = `${fixture} — Texto editado em outra tela. Sem caso, cliente ou orientação jurídica.`;
  const revisedSocialDraftContent = `${fixture} — Texto sintético revisado. Sem caso, cliente ou orientação jurídica.`;
  const documentDisplayName = `${fixture} — Documento de demonstração`;
  const documentBytes = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n", "utf8");
  const googleImportedName = "Peça de demonstração Google.pdf";
  const microsoftImportedName = "Peça de demonstração OneDrive.pdf";

  const unauthorized = await request.get(`${E2E_API_BASE_URL}/api/session`);
  expect(unauthorized.status()).toBe(401);
  expect(unauthorized.headers()).toMatchObject({
    "cache-control": "no-store",
    "content-security-policy": "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
  });
  const unauthorizedTour = await request.get(`${E2E_API_BASE_URL}/api/onboarding/office-tour-v1`);
  expect(unauthorizedTour.status()).toBe(401);
  const crossSiteMutation = await request.post(`${E2E_API_BASE_URL}/api/legal-researches`, {
    headers: { "Sec-Fetch-Site": "cross-site" },
    data: { query: `${fixture} teste`, courtId: "tjpr" },
  });
  expect(crossSiteMutation.status()).toBe(403);
  const trustedCrossOrigin = await request.post(`${E2E_API_BASE_URL}/api/legal-researches`, {
    headers: { Origin: `${E2E_WEB_BASE_URL}`, "Sec-Fetch-Site": "cross-site" },
    data: { query: `${fixture} teste`, courtId: "tjpr" },
  });
  expect(trustedCrossOrigin.status()).toBe(401);
  const publicSignup = await request.post(`${E2E_API_BASE_URL}/api/auth/sign-up/email`, {
    data: { name: "Conta bloqueada E2E", email: "cadastro-publico@example.test", password: E2E_USER.password },
  });
  expect([400, 401, 403]).toContain(publicSignup.status());

  const cookies = await page.context().cookies(`${E2E_API_BASE_URL}`);
  let cookieHeader = cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
  await openTab(page, "Configurações");
  await expect(page.getByRole("heading", { name: "Configurações", exact: true })).toBeVisible();
  if ((page.viewportSize()?.width ?? 0) >= 1000) {
    const configurationFollowsAccount = await page.evaluate(() => {
      const account = document.querySelector('[role="tab"][aria-label="Conta"]');
      const configuration = document.querySelector('[role="tab"][aria-label="Configurações"]');
      return Boolean(account && configuration && (account.compareDocumentPosition(configuration) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    expect(configurationFollowsAccount).toBe(true);
  } else {
    await page.getByRole("button", { name: "Mais áreas", exact: true }).click();
    const moreMenu = page.getByRole("dialog", { name: "Mais áreas" });
    const entries = await moreMenu.getByRole("button").evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent ?? ""));
    const accountIndex = entries.findIndex((label) => label.includes("Conta"));
    const settingsIndex = entries.findIndex((label) => label.includes("Configurações"));
    expect(accountIndex).toBeGreaterThanOrEqual(0);
    expect(settingsIndex).toBeGreaterThan(accountIndex);
    await capturePage(page, testInfo, "navegacao-conta-configuracoes-mobile");
    await moreMenu.getByRole("button", { name: "Fechar menu Mais áreas" }).click();
  }
  await capturePage(page, testInfo, "configuracoes-home");
  await openSettingsSection(page, "Integrações");
  await expect(page.getByRole("heading", { name: "Integrações" })).toBeVisible();
  const pollingSettingsResponse = await request.get(`${E2E_API_BASE_URL}/api/court-polling-settings`, { headers: { Cookie: cookieHeader } });
  expect(pollingSettingsResponse.status()).toBe(200);
  expect(await pollingSettingsResponse.json()).toMatchObject({ enabled: false, providerAvailable: false, updatedAt: null });
  const blockedPollingEnable = await request.put(`${E2E_API_BASE_URL}/api/court-polling-settings`, {
    headers: { Cookie: cookieHeader, Origin: E2E_WEB_BASE_URL, "Sec-Fetch-Site": "same-origin" },
    data: { enabled: true },
  });
  expect(blockedPollingEnable.status()).toBe(503);
  await page.getByRole("button", { name: "Central de automações" }).click();
  const pollingSwitch = page.getByRole("switch", { name: "Consultar automaticamente" });
  await expect(pollingSwitch).toBeDisabled();
  await expect(page.getByText("O DataJud ainda precisa ser configurado neste ambiente.")).toBeVisible();
  await page.getByRole("button", { name: "Voltar para configurações" }).click();
  await openSettingsSection(page, "Integrações");
  await fillSecretField(page, "Google Picker API key", "fake-picker-key-e2e-only", "chave da API do Google Picker");
  await page.getByLabel("Google OAuth Client ID").fill("google-client-e2e.apps.example.test");
  await fillSecretField(page, "Google OAuth Client Secret", "fake-google-client-secret-e2e-only", "segredo oauth do google");
  await page.getByRole("button", { name: "Salvar configuração Google" }).click();
  await expect(page.getByText("Credenciais salvas cifradas no servidor. Nenhum segredo foi devolvido ao app.")).toBeVisible();
  const integrationResponse = await request.get(`${E2E_API_BASE_URL}/api/integrations`, { headers: { Cookie: cookieHeader } });
  expect(integrationResponse.status()).toBe(200);
  const googleSettings = await integrationResponse.json() as { googleDrive: { configured: boolean; clientId: string | null; pickerApiKeyConfigured: boolean; clientSecretConfigured: boolean; connectionStatus: string } };
  expect(googleSettings.googleDrive).toMatchObject({
    configured: true, clientId: "google-client-e2e.apps.example.test", pickerApiKeyConfigured: true,
    clientSecretConfigured: true, connectionStatus: "not_connected",
  });
  const settingsBody = JSON.stringify(googleSettings);
  expect(settingsBody).not.toContain("fake-picker-key-e2e-only");
  expect(settingsBody).not.toContain("fake-google-client-secret-e2e-only");
  const googleAuthorizationUrl = await connectThroughOAuthFixture(page, "google");
  const googleCallbackUrl = new URL(googleAuthorizationUrl.searchParams.get("redirect_uri")!);
  googleCallbackUrl.searchParams.set("code", "replayed-google-code");
  googleCallbackUrl.searchParams.set("state", googleAuthorizationUrl.searchParams.get("state")!);
  expect((await request.get(googleCallbackUrl.toString(), { maxRedirects: 0 })).status()).toBe(400);
  const connectedGoogleResponse = await request.get(`${E2E_API_BASE_URL}/api/integrations`, { headers: { Cookie: cookieHeader } });
  const connectedGoogle = await connectedGoogleResponse.json() as { googleDrive: { connectionStatus: string; connectedAccountLabel: string | null; grantedScopes: string[] } };
  expect(connectedGoogle.googleDrive).toMatchObject({ connectionStatus: "connected", connectedAccountLabel: "google-e2e@example.test" });
  expect(connectedGoogle.googleDrive.grantedScopes).toContain("https://www.googleapis.com/auth/drive.file");
  const connectedGoogleBody = JSON.stringify(connectedGoogle);
  expect(connectedGoogleBody).not.toContain("synthetic-google-access-token");
  expect(connectedGoogleBody).not.toContain("synthetic-google-refresh-token");
  expect(connectedGoogleBody).not.toContain("fake-google-client-secret-e2e-only");
  const googlePickerResponse = await request.get(`${E2E_API_BASE_URL}/api/integrations/google-drive/picker-session`, {
    headers: { Cookie: cookieHeader, Origin: `${E2E_WEB_BASE_URL}` },
  });
  expect(googlePickerResponse.status()).toBe(200);
  expect(await googlePickerResponse.json()).toMatchObject({
    developerKey: "fake-picker-key-e2e-only",
    accessToken: "synthetic-google-refreshed-access-token",
  });
  await returnToIntegrationSettings(page);
  let failInitialIntegrationSettingsRequest = true;
  let integrationSettingsRequests = 0;
  await page.route(`${E2E_API_BASE_URL}/api/integrations`, async (route) => {
    if (route.request().method() === "GET") integrationSettingsRequests += 1;
    if (failInitialIntegrationSettingsRequest) {
      failInitialIntegrationSettingsRequest = false;
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "synthetic_integration_outage" }) });
      return;
    }
    await route.continue();
  });
  await openTab(page, "Arquivos");
  await expect(page.getByTestId("documents-source-form")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Arquivos do escritório" })).toBeVisible();
  expect(integrationSettingsRequests).toBe(0);
  await page.getByRole("button", { name: "Adicionar documento", exact: true }).click();
  await expect(page.getByTestId("documents-source-form")).toBeVisible();
  expect(integrationSettingsRequests).toBe(0);
  await page.getByRole("button", { name: "Importar do Google Drive ou OneDrive", exact: true }).click();
  await expect(page.getByTestId("documents-integration-issue")).toBeVisible();
  expect(integrationSettingsRequests).toBe(1);
  await expect(page.getByText("Google Drive desconectado.", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Tentar verificar conexões" }).click();
  await expect(page.getByTestId("documents-integration-issue")).toHaveCount(0);
  expect(integrationSettingsRequests).toBe(2);
  await expect(page.getByRole("button", { name: "Escolher PDF no Google Drive" })).toBeVisible();
  await page.unroute(`${E2E_API_BASE_URL}/api/integrations`);
  await page.evaluate(() => {
    class TestDocsView {
      setIncludeFolders() { return this; }
      setMimeTypes() { return this; }
    }
    class TestPickerBuilder {
      private callback?: (result: { action: string; docs?: Array<{ id: string; name: string; mimeType: string }> }) => void;
      addView() { return this; }
      setOAuthToken() { return this; }
      setDeveloperKey() { return this; }
      setOrigin() { return this; }
      setCallback(callback: (result: { action: string; docs?: Array<{ id: string; name: string; mimeType: string }> }) => void) {
        this.callback = callback;
        return this;
      }
      build() {
        return { setVisible: (visible: boolean) => {
          if (visible) this.callback?.({
            action: "picked",
            docs: [{ id: "synthetic-google-pdf", name: "Peça de demonstração Google.pdf", mimeType: "application/pdf" }],
          });
        } };
      }
    }
    Object.defineProperty(window, "gapi", {
      configurable: true,
      value: {
        load: (_name: string, options: { callback: () => void }) => options.callback(),
        picker: { DocsView: TestDocsView, PickerBuilder: TestPickerBuilder, Action: { PICKED: "picked", CANCEL: "cancel" }, ViewId: { DOCS: "docs" } },
      },
    });
  });
  const documentsBeforeCanceledPickerResponse = await request.get(`${E2E_API_BASE_URL}/api/documents`, { headers: { Cookie: cookieHeader } });
  const documentsBeforeCanceledPicker = (await documentsBeforeCanceledPickerResponse.json() as { items: Array<{ id: string }> }).items.map((item) => item.id).sort();
  await page.getByRole("button", { name: "Escolher PDF no Google Drive" }).click();
  await expect(page.getByTestId("selected-cloud-document").getByText(googleImportedName, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancelar seleção do arquivo do Drive" }).click();
  await expect(page.getByTestId("selected-cloud-document")).toHaveCount(0);
  const documentsAfterCanceledPicker = await request.get(`${E2E_API_BASE_URL}/api/documents`, { headers: { Cookie: cookieHeader } });
  expect((await documentsAfterCanceledPicker.json() as { items: Array<{ id: string }> }).items.map((item) => item.id).sort()).toEqual(documentsBeforeCanceledPicker);
  await page.getByRole("button", { name: "Escolher PDF no Google Drive" }).click();
  await expect(page.getByTestId("selected-cloud-document").getByText(googleImportedName, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Importar PDF para o cofre" }).click();
  await expect(page.getByText(`“${googleImportedName}” foi copiado para o cofre privado do escritório.`)).toBeVisible();
  await expect(await activeTabElement(page.getByRole("heading", { name: googleImportedName, exact: true }))).toBeVisible();
  const googleVaultResponse = await request.get(`${E2E_API_BASE_URL}/api/documents`, { headers: { Cookie: cookieHeader } });
  const googleVault = await googleVaultResponse.json() as { items: Array<{ id: string; fileName: string; byteSize: number }> };
  const importedGooglePdf = googleVault.items.find((item) => item.fileName === googleImportedName);
  expect(importedGooglePdf).toMatchObject({ fileName: googleImportedName, byteSize: documentBytes.byteLength });
  const googlePdfDownload = await request.get(`${E2E_API_BASE_URL}/api/documents/${importedGooglePdf!.id}/download`, { headers: { Cookie: cookieHeader } });
  expect(Buffer.from(await googlePdfDownload.body()).equals(documentBytes)).toBe(true);
  expect((await request.post(`${E2E_API_BASE_URL}/api/integrations/google-drive/import`, {
    headers: { Cookie: cookieHeader }, data: { fileId: "synthetic-google-invalid-pdf" },
  })).status()).toBe(415);
  expect((await request.post(`${E2E_API_BASE_URL}/api/integrations/google-drive/import`, {
    headers: { Cookie: cookieHeader }, data: { fileId: "synthetic-google-large-pdf" },
  })).status()).toBe(413);
  const googleDocImport = await request.post(`${E2E_API_BASE_URL}/api/integrations/google-drive/import`, {
    headers: { Cookie: cookieHeader }, data: { fileId: "synthetic-google-doc" },
  });
  expect(googleDocImport.status()).toBe(201);
  expect((await googleDocImport.json() as { item: { fileName: string } }).item.fileName).toBe("Documento convertido do Google.pdf");
  await openSettingsSection(page, "Integrações");
  await page.getByRole("button", { name: "Desconectar Google Drive" }).click();
  await page.getByRole("button", { name: "Confirmar desconexão Google" }).click();
  await expect(page.getByText("A conta foi desconectada deste app. Para remover a autorização no Google, revise os apps conectados na sua Conta Google.")).toBeVisible();
  await page.getByRole("button", { name: "Remover todas as credenciais Google" }).click();
  await page.getByRole("button", { name: "Confirmar remoção Google" }).click();
  await expect(page.getByText("Credenciais removidas do cofre. A conta nunca esteve conectada a arquivos.")).toBeVisible();
  const clearedIntegrationResponse = await request.get(`${E2E_API_BASE_URL}/api/integrations`, { headers: { Cookie: cookieHeader } });
  const clearedSettings = await clearedIntegrationResponse.json() as { googleDrive: { configured: boolean } };
  expect(clearedSettings.googleDrive.configured).toBe(false);
  await page.getByLabel("Microsoft Application Client ID").fill("microsoft-client-e2e-app");
  await page.getByLabel("Microsoft Tenant ID").fill("common");
  await fillSecretField(page, "Microsoft Client Secret", "fake-microsoft-client-secret-e2e-only", "segredo do aplicativo microsoft");
  await page.getByRole("button", { name: "Salvar configuração Microsoft" }).click();
  await expect(page.getByText("Credenciais salvas cifradas no servidor. Nenhum segredo foi devolvido ao app.")).toBeVisible();
  const microsoftSettingsResponse = await request.get(`${E2E_API_BASE_URL}/api/integrations`, { headers: { Cookie: cookieHeader } });
  const microsoftSettings = await microsoftSettingsResponse.json() as { microsoftGraph: { configured: boolean; clientId: string | null; tenantId: string | null; clientSecretConfigured: boolean; connectionStatus: string } };
  expect(microsoftSettings.microsoftGraph).toMatchObject({
    configured: true, clientId: "microsoft-client-e2e-app", tenantId: "common", clientSecretConfigured: true, connectionStatus: "not_connected",
  });
  expect(JSON.stringify(microsoftSettings)).not.toContain("fake-microsoft-client-secret-e2e-only");
  await connectThroughOAuthFixture(page, "microsoft");
  const connectedMicrosoftResponse = await request.get(`${E2E_API_BASE_URL}/api/integrations`, { headers: { Cookie: cookieHeader } });
  const connectedMicrosoft = await connectedMicrosoftResponse.json() as { microsoftGraph: { connectionStatus: string; connectedAccountLabel: string | null; grantedScopes: string[] } };
  expect(connectedMicrosoft.microsoftGraph).toMatchObject({ connectionStatus: "connected", connectedAccountLabel: "microsoft-e2e@example.test" });
  expect(connectedMicrosoft.microsoftGraph.grantedScopes).toContain("Files.Read");
  const connectedMicrosoftBody = JSON.stringify(connectedMicrosoft);
  expect(connectedMicrosoftBody).not.toContain("synthetic-microsoft-access-token");
  expect(connectedMicrosoftBody).not.toContain("synthetic-microsoft-refresh-token");
  expect(connectedMicrosoftBody).not.toContain("fake-microsoft-client-secret-e2e-only");
  await returnToIntegrationSettings(page);
  await openTab(page, "Arquivos");
  await page.getByRole("button", { name: "Adicionar documento", exact: true }).click();
  await page.getByRole("button", { name: "Importar do Google Drive ou OneDrive", exact: true }).click();
  await page.getByRole("button", { name: "Abrir arquivos do OneDrive" }).click();
  await expect(page.getByRole("button", { name: "Abrir pasta: Pasta de demonstração" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Selecionar PDF: Peça de demonstração OneDrive.pdf" })).toBeVisible();
  await page.getByRole("button", { name: "Carregar mais arquivos" }).click();
  await expect(page.getByRole("button", { name: "Selecionar PDF: Segundo arquivo Microsoft.pdf" })).toBeVisible();
  await page.getByRole("button", { name: "Abrir pasta: Pasta de demonstração" }).click();
  await expect(page.getByRole("button", { name: "Selecionar PDF: Anexo da pasta.pdf" })).toBeVisible();
  await page.getByRole("button", { name: "Voltar para Meus arquivos" }).click();
  await page.getByRole("button", { name: "Selecionar PDF: Peça de demonstração OneDrive.pdf" }).click();
  await expect(page.getByTestId("selected-cloud-document").getByText(microsoftImportedName, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Importar PDF para o cofre" }).click();
  await expect(page.getByText(`“${microsoftImportedName}” foi copiado para o cofre privado do escritório.`)).toBeVisible();
  await expect(await activeTabElement(page.getByRole("heading", { name: microsoftImportedName, exact: true }))).toBeVisible();
  const microsoftVaultResponse = await request.get(`${E2E_API_BASE_URL}/api/documents`, { headers: { Cookie: cookieHeader } });
  const microsoftVault = await microsoftVaultResponse.json() as { items: Array<{ id: string; fileName: string; byteSize: number }> };
  const importedMicrosoftPdf = microsoftVault.items.find((item) => item.fileName === microsoftImportedName);
  expect(importedMicrosoftPdf).toMatchObject({ fileName: microsoftImportedName, byteSize: documentBytes.byteLength });
  const microsoftPdfDownload = await request.get(`${E2E_API_BASE_URL}/api/documents/${importedMicrosoftPdf!.id}/download`, { headers: { Cookie: cookieHeader } });
  expect(Buffer.from(await microsoftPdfDownload.body()).equals(documentBytes)).toBe(true);
  const unsafeMicrosoftRedirect = await request.post(`${E2E_API_BASE_URL}/api/integrations/microsoft-graph/import`, {
    headers: { Cookie: cookieHeader }, data: { fileId: "synthetic-microsoft-unsafe" },
  });
  expect(unsafeMicrosoftRedirect.status()).toBe(502);
  if (testInfo.project.name === "desktop-chromium") {
    const oversizedProviderPdf = await request.post(`${E2E_API_BASE_URL}/api/integrations/microsoft-graph/import`, {
      headers: { Cookie: cookieHeader }, data: { fileId: "synthetic-microsoft-stream-large" },
    });
    expect(oversizedProviderPdf.status()).toBe(413);
  }
  await openSettingsSection(page, "Integrações");
  await page.getByRole("button", { name: "Desconectar Microsoft" }).click();
  await page.getByRole("button", { name: "Confirmar desconexão Microsoft" }).click();
  await expect(page.getByText("A conta foi desconectada deste app. Para revogar o consentimento Microsoft, revise os aplicativos autorizados na conta ou peça ajuda ao administrador do Microsoft 365.")).toBeVisible();
  await page.getByRole("button", { name: "Remover todas as credenciais Microsoft" }).click();
  await page.getByRole("button", { name: "Confirmar remoção Microsoft" }).click();
  await expect(page.getByText("Credenciais removidas do cofre. A conta nunca esteve conectada a arquivos.")).toBeVisible();
  await openTab(page, "Processos");
  await page.getByTestId("process-collection-clients").click();
  await expect(page.getByTestId("client-form")).toHaveCount(0);
  await page.getByRole("button", { name: "Novo cliente", exact: true }).click();
  await expect(page.getByLabel("Nome do cliente")).toBeFocused();
  await page.getByRole("button", { name: "Cadastrar cliente" }).click();
  await expect(page.getByText("Informe o nome do cliente.")).toBeVisible();
  await expect(page.getByTestId("client-form")).toBeVisible();
  await page.getByLabel("Nome do cliente").fill(`${clientName} em rascunho`);
  await page.getByTestId("client-dialog-close-button").click();
  await expect(page.getByTestId("client-form")).toHaveCount(0);
  await page.getByTestId("process-collection-matters").click();
  await expect(page.getByTestId("client-form")).toHaveCount(0);
  await page.getByTestId("process-collection-clients").click();
  await page.getByRole("button", { name: "Continuar cadastro do cliente", exact: true }).click();
  await expect(page.getByLabel("Nome do cliente")).toHaveValue(`${clientName} em rascunho`);
  await page.getByTestId("client-dialog-close-button").click();
  await expect(page.getByTestId("client-form")).toHaveCount(0);
  await page.getByRole("button", { name: "Continuar cadastro do cliente" }).click();
  await expect(page.getByLabel("Nome do cliente")).toHaveValue(`${clientName} em rascunho`);
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.getByRole("button", { name: "Continuar preenchendo cliente" }).click();
  await expect(page.getByLabel("Nome do cliente")).toHaveValue(`${clientName} em rascunho`);
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.getByRole("button", { name: "Descartar cadastro do cliente" }).click();
  await expect(page.getByTestId("client-form")).toHaveCount(0);
  await page.getByRole("button", { name: "Novo cliente", exact: true }).click();
  await page.getByLabel("Nome do cliente").fill(clientName);
  await page.getByLabel("E-mail do cliente, opcional").fill("contato-e2e@example.test");
  await page.getByLabel("Telefone do cliente, opcional").fill("41999990000");
  await page.getByRole("button", { name: "Cadastrar cliente" }).click();
  await expect(page.getByText("Cliente cadastrado.")).toBeVisible();
  await expect(page.getByRole("button", { name: `Editar cliente: ${clientName}`, exact: true })).toBeVisible();
  await expect(page.getByTestId("client-dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Novo cliente", exact: true }).click();
  await page.getByLabel("Nome do cliente").fill(`${clientName} rascunho não sobrescrito`);
  await page.getByTestId("client-dialog-close-button").click();
  await expect(page.getByTestId("client-form")).toHaveCount(0);
  await page.getByRole("button", { name: `Editar cliente: ${clientName}` }).click();
  await expect(page.getByText("Há um rascunho de cliente. Continue ou descarte-o antes de editar outro.")).toBeVisible();
  await page.getByRole("button", { name: "Continuar cadastro do cliente", exact: true }).click();
  await expect(page.getByLabel("Nome do cliente")).toHaveValue(`${clientName} rascunho não sobrescrito`);
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.getByRole("button", { name: "Descartar cadastro do cliente" }).click();
  await page.getByRole("button", { name: `Editar cliente: ${clientName}` }).click();
  await page.getByLabel("Nome do cliente").fill(revisedClientName);
  await page.getByLabel("E-mail do cliente, opcional").fill("revisado-e2e@example.test");
  await page.getByRole("button", { name: "Salvar alterações do cliente" }).click();
  await expect(page.getByText("Alterações do cliente salvas.")).toBeVisible();
  await expect(page.getByRole("button", { name: `Editar cliente: ${revisedClientName}`, exact: true })).toBeVisible();
  await openTab(page, "Hoje");
  const officeSearch = page.getByRole("textbox", { name: "Buscar clientes, assuntos, processos, tarefas, compromissos ou lançamentos financeiros" });
  await expect(officeSearch).toHaveAttribute("autocomplete", "off");
  await officeSearch.focus();
  await expect(officeSearch).toHaveCSS("border-top-color", "rgb(113, 73, 31)");
  await officeSearch.fill(revisedClientName);
  await page.getByRole("button", { name: `Abrir cliente: ${revisedClientName}` }).click();
  expectSearchTermNotInUrl(page, revisedClientName);
  await expect(page).toHaveURL(url => url.pathname === "/clientes" && url.searchParams.has("id"));
  await expect(page.getByRole("heading", { name: revisedClientName, exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Contato", exact: true }).locator("..")
    .getByText("revisado-e2e@example.test", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Voltar para clientes" }).click();
  await expect(page.getByRole("button", { name: `Abrir ficha de ${revisedClientName}`, exact: true })).toBeVisible();
  await openTab(page, "Processos");
  await page.getByTestId("process-collection-courtCases").click();
  await page.getByLabel("Buscar processos cadastrados").fill("");
  const clientsResponse = await request.get(`${E2E_API_BASE_URL}/api/clients`, { headers: { Cookie: cookieHeader } });
  expect(clientsResponse.status()).toBe(200);
  const clientList = await clientsResponse.json() as { items: Array<{ id: string; displayName: string; email: string | null; phone: string | null; status: string }> };
  const linkedClient = clientList.items.find((client) => client.displayName === revisedClientName);
  expect(linkedClient).toBeDefined();
  expect(linkedClient?.email).toBe("revisado-e2e@example.test");
  expect(linkedClient?.phone).toBe("41999990000");
  await page.getByTestId("process-collection-matters").click();
  await expect(page.getByTestId("matter-form")).toHaveCount(0);
  const matterStatusTabs = page.getByRole("tablist", { name: "Status dos assuntos" });
  await expect(matterStatusTabs.getByRole("tab", { name: "Ativos" })).toHaveAttribute("aria-selected", "true");
  await matterStatusTabs.getByRole("tab", { name: "Arquivados" }).click();
  await expect(matterStatusTabs.getByRole("tab", { name: "Arquivados" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Sem assuntos" })).toBeVisible();
  await matterStatusTabs.getByRole("tab", { name: "Ativos" }).click();
  await page.getByRole("button", { name: "Novo assunto", exact: true }).click();
  await expect(page.getByLabel("Nome do assunto")).toBeFocused();
  await page.getByRole("button", { name: "Cadastrar assunto" }).click();
  await expect(page.getByText("Informe um nome para o assunto.")).toBeVisible();
  await expect(page.getByTestId("matter-form")).toBeVisible();
  await page.getByLabel("Nome do assunto").fill(`${matterTitle} em rascunho`);
  await closeDrawer(page, "matter-dialog");
  await expect(page.getByTestId("matter-form")).toHaveCount(0);
  await page.getByTestId("process-collection-courtCases").click();
  await expect(page.getByTestId("matter-form")).toHaveCount(0);
  await page.getByTestId("process-collection-matters").click();
  await page.getByRole("button", { name: "Continuar cadastro do assunto" }).click();
  await expect(page.getByLabel("Nome do assunto")).toHaveValue(`${matterTitle} em rascunho`);
  await expect(page.getByLabel("Nome do assunto")).toBeFocused();
  await closeDrawer(page, "matter-dialog");
  await expect(page.getByTestId("matter-form")).toHaveCount(0);
  await page.getByRole("button", { name: "Continuar cadastro do assunto" }).click();
  await expect(page.getByLabel("Nome do assunto")).toHaveValue(`${matterTitle} em rascunho`);
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.getByTestId("matter-dialog-footer").getByRole("button", { name: "Continuar preenchendo assunto", exact: true }).click();
  await expect(page.getByLabel("Nome do assunto")).toHaveValue(`${matterTitle} em rascunho`);
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.getByTestId("matter-dialog-footer").getByRole("button", { name: "Descartar cadastro do assunto", exact: true }).click();
  await expect(page.getByTestId("matter-form")).toHaveCount(0);
  await page.getByRole("button", { name: "Novo assunto", exact: true }).click();
  await page.getByLabel("Nome do assunto").fill(matterTitle);
  await page.getByTestId("matter-client-picker-trigger").click();
  await fillRelationSearchIfVisible(page, "matter-client-picker", revisedClientName);
  await page.getByRole("option", { name: revisedClientName }).click();
  await page.getByRole("button", { name: "Cadastrar assunto" }).click();
  await expect(page.getByRole("heading", { name: matterTitle })).toBeVisible();
  await expect(page.getByText(`Cliente: ${revisedClientName}`).first()).toBeVisible();
  await page.getByRole("button", { name: "Novo assunto", exact: true }).click();
  await page.getByLabel("Nome do assunto").fill(`${matterTitle} rascunho não sobrescrito`);
  await closeDrawer(page, "matter-dialog");
  await page.getByRole("button", { name: `Editar assunto: ${matterTitle}` }).click();
  await expect(page.getByText("Há um rascunho de assunto. Continue ou descarte-o antes de editar outro.")).toBeVisible();
  await page.getByRole("button", { name: "Continuar cadastro do assunto" }).click();
  await expect(page.getByLabel("Nome do assunto")).toHaveValue(`${matterTitle} rascunho não sobrescrito`);
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.getByTestId("matter-dialog-footer").getByRole("button", { name: "Descartar cadastro do assunto", exact: true }).click();
  await page.getByRole("button", { name: `Editar assunto: ${matterTitle}` }).click();
  await page.getByLabel("Nome do assunto").fill(renamedMatterTitle);
  await page.getByRole("button", { name: "Salvar alterações do assunto" }).click();
  await expect(page.getByText("Alterações do assunto salvas.")).toBeVisible();
  await expect(page.getByRole("heading", { name: renamedMatterTitle })).toBeVisible();

  await page.getByLabel("Buscar assuntos cadastrados").fill(renamedMatterTitle);
  await page.getByTestId("process-collection-courtCases").click();
  await page.getByLabel("Buscar processos cadastrados").fill("busca de processo preservada");
  await page.getByTestId("process-collection-matters").click();
  await expect(page.getByLabel("Buscar assuntos cadastrados")).toHaveValue(renamedMatterTitle);
  await expect(page.getByRole("heading", { name: renamedMatterTitle })).toBeVisible();
  await page.getByTestId("process-collection-courtCases").click();
  await page.getByLabel("Buscar processos cadastrados").fill("");
  await page.getByRole("button", { name: "Buscar processos por OAB", exact: true }).click();
  const oabByProject: Record<string, string> = { "desktop-chromium": "111111", "mobile-chromium": "222222", "mobile-webkit": "333333" };
  const syntheticOab = oabByProject[testInfo.project.name] ?? "111111";
  let djenQueries = 0;
  const countDjenQuery = (request: import("@playwright/test").Request) => {
    if (new URL(request.url()).pathname === "/api/court-cases/discover-djen") djenQueries += 1;
  };
  page.on("request", countDjenQuery);
  await page.getByLabel("Número da OAB", { exact: true }).fill(syntheticOab);
  await page.getByLabel("UF da inscrição. Busque por sigla ou nome do estado.", { exact: true }).fill("PR");
  await page.getByTestId("djen-uf-PR").click();
  const discoveryResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/court-cases/discover-djen");
  await page.getByRole("button", { name: "Buscar processos no DJEN" }).click();
  const discovery = await discoveryResponse;
  expect(discovery.status()).toBe(200);
  const discoveryBody = await discovery.json();
  expect(discoveryBody).toMatchObject({ page: 1, sourceCount: 6, returnedCount: 5, omittedCount: 1, hasMore: true });
  expect(discoveryBody.items).toHaveLength(2);
  expect(discoveryBody.items).toContainEqual(expect.objectContaining({
    discoveryId: expect.any(String), discoveryStatus: "pending", discoveryUpdatedAt: expect.any(String), existingCaseId: null,
    caseNumber: syntheticDjenCaseNumber(syntheticOab), tribunalCode: "TJPR", availableOn: expect.any(String), alreadyRegistered: false,
  }));
  const firstDiscovery = discoveryBody.items.find((item: { caseNumber: string }) => item.caseNumber === syntheticDjenCaseNumber(syntheticOab)) as { discoveryId: string; caseNumber: string };
  const secondDiscovery = discoveryBody.items.find((item: { caseNumber: string }) => item.caseNumber === syntheticDjenCaseNumber(syntheticOab, 1)) as { discoveryId: string; caseNumber: string };
  expect(firstDiscovery).toBeDefined();
  expect(secondDiscovery).toBeDefined();
  expect(new URL(discovery.url()).search).toBe("");
  await expect(page.getByText("2 processos encontrados nas páginas consultadas")).toBeVisible();
  const secondDiscoveryResponsePromise = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/court-cases/discover-djen");
  const secondDiscoveryResponse = await secondDiscoveryResponsePromise;
  expect(secondDiscoveryResponse.status()).toBe(200);
  const secondDiscoveryBody = await secondDiscoveryResponse.json();
  const thirdDiscovery = secondDiscoveryBody.items[0] as { discoveryId: string; caseNumber: string };
  expect(thirdDiscovery.caseNumber).toBe(syntheticDjenCaseNumber(syntheticOab, 2));
  await expect(page.getByText("3 processos encontrados nas páginas consultadas")).toBeVisible();
  await page.getByTestId("oab-discovery-load-pending").click();
  await expect(page.getByText("3 resultados pendentes nesta fila.", { exact: true })).toBeVisible();

  const formatSyntheticCnj = (value: string) => value.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/u, "$1-$2.$3.$4.$5.$6");
  await page.getByTestId(`oab-discovery-open-${firstDiscovery.discoveryId}`).click();
  await expect(page.getByTestId(`oab-discovery-assignment-${firstDiscovery.discoveryId}`)).toBeVisible();
  await expect(page.getByTestId(`oab-discovery-assignment-${firstDiscovery.discoveryId}-lead-trigger`))
    .toHaveAccessibleName(`Responsável principal: ${E2E_USER.name}`);
  await page.getByTestId(`oab-discovery-matter-${firstDiscovery.discoveryId}-trigger`).click();
  await fillRelationSearchIfVisible(page, `oab-discovery-matter-${firstDiscovery.discoveryId}`, renamedMatterTitle);
  await page.getByRole("option", { name: renamedMatterTitle, exact: true }).click();
  await expect(page.getByText(`Este assunto já pertence a ${revisedClientName}; esse cliente será mantido no processo.`, { exact: true })).toBeVisible();
  await page.getByTestId(`oab-discovery-resolve-${firstDiscovery.discoveryId}`).click();
  await expect(page.getByText(`Processo ${formatSyntheticCnj(firstDiscovery.caseNumber)} cadastrado e ligado à ficha.`, { exact: true })).toBeVisible();
  await expect(page.getByText("2 resultados pendentes nesta fila.", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Voltar aos processos" }).click();
  await page.getByRole("button", { name: "Buscar processos por OAB", exact: true }).click();
  await page.getByTestId("oab-discovery-load-pending").click();
  await expect(page.getByText("2 resultados pendentes nesta fila.", { exact: true })).toBeVisible();
  await expect(page.getByTestId(`oab-discovery-item-${firstDiscovery.discoveryId}`)).toHaveCount(0);
  await expect(page.getByTestId(`oab-discovery-item-${thirdDiscovery.discoveryId}`)).toBeVisible();

  await page.getByTestId(`oab-discovery-open-${secondDiscovery.discoveryId}`).click();
  await page.getByTestId(`oab-discovery-client-${secondDiscovery.discoveryId}-trigger`).click();
  await fillRelationSearchIfVisible(page, `oab-discovery-client-${secondDiscovery.discoveryId}`, revisedClientName);
  await page.getByRole("option", { name: revisedClientName, exact: true }).click();
  await page.getByTestId(`oab-discovery-resolve-${secondDiscovery.discoveryId}`).click();
  await expect(page.getByText(`Processo ${formatSyntheticCnj(secondDiscovery.caseNumber)} cadastrado e ligado à ficha.`, { exact: true })).toBeVisible();
  await expect(page.getByText("1 resultado pendente nesta fila.", { exact: true })).toBeVisible();
  const dismissResponsePromise = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith(`/api/court-case-discoveries/${thirdDiscovery.discoveryId}/dismiss`));
  await page.getByTestId(`oab-discovery-dismiss-${thirdDiscovery.discoveryId}`).click();
  const dismissResponse = await dismissResponsePromise;
  expect(dismissResponse.status()).toBe(200);
  expect(await dismissResponse.json()).toMatchObject({ item: { status: "dismissed", caseNumber: thirdDiscovery.caseNumber } });
  await expect(page.getByText("0 resultados pendentes nesta fila.", { exact: true })).toBeVisible();
  expect(djenQueries).toBe(2);
  page.off("request", countDjenQuery);
  const linkedCasesResponse = await request.get(`${E2E_API_BASE_URL}/api/court-cases`, { headers: { Cookie: cookieHeader } });
  expect(linkedCasesResponse.status()).toBe(200);
  const linkedCases = await linkedCasesResponse.json() as { items: Array<{ caseNumber: string | null; matterId: string | null; clientId: string | null; myAssignmentRole?: string | null }> };
  const linkedByMatter = linkedCases.items.find((item) => item.caseNumber?.replace(/\D/g, "") === firstDiscovery.caseNumber);
  const linkedDirectly = linkedCases.items.find((item) => item.caseNumber?.replace(/\D/g, "") === secondDiscovery.caseNumber);
  expect(linkedByMatter).toMatchObject({ matterId: expect.any(String), clientId: linkedClient?.id, myAssignmentRole: "lead" });
  expect(linkedDirectly).toMatchObject({ matterId: null, clientId: linkedClient?.id });

  await page.getByRole("button", { name: "Voltar aos processos" }).click();
  await expect(page.getByText(/processos encontrados nas páginas consultadas/u)).toBeHidden();
  await clickButtonInActiveTab(page, "Novo processo");
  await expect(courtPicker).toBeFocused();
  await courtPicker.click();
  await page.getByRole("option", { name: "TJPR · Tribunal de Justiça do Paraná" }).click();
  await expect(page.getByLabel("Estado ou região do processo")).toHaveValue("PR");
  const caseNumberField = page.getByRole("textbox", { name: "Número CNJ", exact: true });
  await caseNumberField.fill("0000000-00.9999.8.16.0001");
  await expect(page.getByText("O dígito verificador não confere. Revise os 20 dígitos antes de salvar.")).toBeVisible();
  await page.getByRole("button", { name: "Cadastrar processo" }).click();
  await expect(page.getByText("Revise os 20 dígitos do número CNJ: o dígito verificador não confere.")).toBeVisible();
  await caseNumberField.fill("0000000-04.9999.8.16.0001");
  await expect(caseNumberField).toHaveValue("0000000-04.9999.8.16.0001");
  await page.getByLabel("Identificação curta, opcional").fill(caseLabel);
  await page.getByTestId("court-case-matter-picker-trigger").click();
  await fillRelationSearchIfVisible(page, "court-case-matter-picker", renamedMatterTitle);
  await page.getByRole("option", { name: renamedMatterTitle }).click();
  await page.getByRole("button", { name: "Cadastrar processo" }).click();
  await expect(page.getByText("Processo cadastrado.", { exact: true })).toBeVisible();
  await expect(page.getByText("Tribunal de Justiça do Paraná").first()).toBeVisible();
  await expect(page.getByText("0000000-04.9999.8.16.0001", { exact: true }).first()).toBeVisible();
  const timelineSessionResponse = await request.get(`${E2E_API_BASE_URL}/api/session`, { headers: { Cookie: cookieHeader } });
  expect(timelineSessionResponse.status()).toBe(200);
  const timelineSession = await timelineSessionResponse.json() as { user: { id: string }; tenant: { id: string } };
  const timelineCaseListResponse = await request.get(`${E2E_API_BASE_URL}/api/court-cases`, { headers: { Cookie: cookieHeader } });
  expect(timelineCaseListResponse.status()).toBe(200);
  const timelineCaseList = await timelineCaseListResponse.json() as { items: Array<{ id: string; label: string | null }> };
  const timelineCase = timelineCaseList.items.find((item) => item.label === caseLabel);
  expect(timelineCase).toBeDefined();
  const timelineCheckedAt = "2026-11-23T12:00:00.000Z";
  executeSyntheticD1Sql(`INSERT INTO court_movements (
    tenant_id, case_id, source_hash, source, movement_code, movement_name, source_date, grade, first_seen_at, last_seen_at
  ) VALUES (
    ${sqlOpaqueId(timelineSession.tenant.id)}, ${sqlOpaqueId(timelineCase!.id)}, 'e2e-source-hash-movement-0001', 'DataJud/CNJ', '26',
    ${sqlText("Distribuição inicial (movimento sintético E2E)")}, '2026-11-20T13:45:00.000Z', 'G1', '${timelineCheckedAt}', '${timelineCheckedAt}'
  );
  INSERT INTO court_movement_syncs (
    tenant_id, case_id, status, tribunal_code, checked_at, source_updated_at, returned_count, warning_code, checked_by_user_id
  ) VALUES (
    ${sqlOpaqueId(timelineSession.tenant.id)}, ${sqlOpaqueId(timelineCase!.id)}, 'items_returned', 'TJPR', '${timelineCheckedAt}',
    '2026-11-22T14:00:00.000Z', 1, 'coverage_unverified', ${sqlOpaqueId(timelineSession.user.id)}
  );`);
  await openTab(page, "Hoje");
  await page.getByRole("textbox", { name: "Buscar clientes, assuntos, processos, tarefas, compromissos ou lançamentos financeiros" }).fill(caseLabel);
  await page.getByRole("button", { name: `Abrir processo: ${caseLabel}` }).click();
  expectSearchTermNotInUrl(page, caseLabel);
  await expect(page.getByRole("heading", { name: caseLabel })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Linha do tempo do processo" })).toBeVisible();
  await expect(page.getByText(/Cobertura parcial ou não verificada.*Última consulta em/)).toBeVisible();
  await expect(page.getByText("DataJud/CNJ · Andamento")).toBeVisible();
  await expect(page.getByText("Distribuição inicial (movimento sintético E2E)")).toBeVisible();
  const tjprLookupButton = page.getByRole("button", { name: `Abrir consulta pública TJPR (Projudi): ${caseLabel}` });
  await expect(tjprLookupButton).toBeVisible();
  await expect(tjprLookupButton.locator("xpath=..").getByText("Consulta manual no portal oficial. O app não envia o número do processo nem importa o resultado.")).toBeVisible();
  const detailViewport = page.viewportSize();
  await captureAtViewport(page, testInfo, "workspace-process-detail-desktop", 1440, 900);
  const detailDesktopRail = page.getByRole("tablist", { name: "Áreas do escritório" });
  await expect(detailDesktopRail).toBeVisible();
  await expect(detailDesktopRail.getByRole("tab", { name: "Processos", exact: true })).toHaveAttribute("aria-selected", "true");
  const movementsHeading = page.getByRole("heading", { name: "Linha do tempo do processo" });
  await movementsHeading.scrollIntoViewIfNeeded();
  await expect(movementsHeading).toBeInViewport();
  await capturePage(page, testInfo, "workspace-process-timeline-desktop");
  await captureAtViewport(page, testInfo, "workspace-process-detail-mobile", 375, 812);
  await movementsHeading.scrollIntoViewIfNeeded();
  await expect(movementsHeading).toBeInViewport();
  await capturePage(page, testInfo, "workspace-process-timeline-mobile");
  if (detailViewport) await page.setViewportSize(detailViewport);
  await page.context().route("https://consulta.tjpr.jus.br/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>Fixture local Projudi</title>" }));
  const tjprLookupPopup = page.waitForEvent("popup");
  await tjprLookupButton.click();
  const tjprLookupPage = await tjprLookupPopup;
  await expect.poll(() => tjprLookupPage.url()).toBe("https://consulta.tjpr.jus.br/projudi_consulta/processo/consultaPublica.do?actionType=pesquisar");
  await tjprLookupPage.close();
  await page.context().unroute("https://consulta.tjpr.jus.br/**");
  await page.getByRole("button", { name: `Como receber alertas deste tribunal: ${caseLabel}` }).click();
  await expect(page.getByTestId("official-alerts-guide")).toBeVisible();
  await expect(page.getByText("Configuração feita no tribunal · sem sincronização de e-mail com o app")).toBeVisible();
  await expect(page.getByText("Acesse o portal do TJPR para conferir os avisos disponíveis para o processo. Consulte também as publicações do DJEN.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Abrir portal do TJPR" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Abrir comunicações do CNJ (Jus.br)" })).toBeVisible();
  const alertGuideScreenshot = await page.getByTestId("official-alerts-guide").screenshot();
  await testInfo.attach("tjpr-alerts-guide", { body: alertGuideScreenshot, contentType: "image/png" });
  await page.getByRole("button", { name: "Nova anotação", exact: true }).click();
  await page.getByLabel("Nova anotação interna do processo").fill(caseNoteBody);
  await page.getByRole("button", { name: "Adicionar anotação ao histórico" }).click();
  await expect(page.getByText("Anotação salva no histórico do processo.")).toBeVisible();
  await expect(page.getByText(caseNoteBody)).toBeVisible();
  const caseListResponse = await request.get(`${E2E_API_BASE_URL}/api/court-cases`, { headers: { Cookie: cookieHeader } });
  expect(caseListResponse.status()).toBe(200);
  const caseList = await caseListResponse.json() as { items: Array<{ id: string; label: string | null }> };
  const notedCase = caseList.items.find((item) => item.label === caseLabel);
  expect(notedCase).toBeDefined();
  const caseNotesResponse = await request.get(`${E2E_API_BASE_URL}/api/court-cases/${notedCase!.id}/notes`, { headers: { Cookie: cookieHeader } });
  expect(caseNotesResponse.status()).toBe(200);
  const caseNotes = await caseNotesResponse.json() as { items: Array<{ body: string; source: string; caseId: string }> };
  expect(caseNotes.items).toHaveLength(1);
  expect(caseNotes.items[0]).toMatchObject({ body: caseNoteBody, source: "manual", caseId: notedCase!.id });

  await page.getByRole("button", { name: "Voltar para processos" }).click();
  await openTab(page, "Processos");
  await page.getByLabel("Buscar processos cadastrados").fill("");

  const paginationSessionResponse = await request.get(`${E2E_API_BASE_URL}/api/session`, { headers: { Cookie: cookieHeader } });
  expect(paginationSessionResponse.status()).toBe(200);
  const paginationSession = await paginationSessionResponse.json() as { user: { id: string }; tenant: { id: string } };
  const paginationRunId = `${testInfo.project.name}-${testInfo.retry + 1}`;
  seedSyntheticCourtCasePagination(paginationSession.tenant.id, paginationSession.user.id, 55, paginationRunId);
  const firstCourtCasePageResponse = await request.get(`${E2E_API_BASE_URL}/api/court-cases`, { headers: { Cookie: cookieHeader } });
  expect(firstCourtCasePageResponse.status()).toBe(200);
  const firstCourtCasePage = await firstCourtCasePageResponse.json() as { items: Array<{ id: string; label: string | null; createdAt: string }>; nextCursor: string | null };
  expect(firstCourtCasePage.items).toHaveLength(50);
  expect(firstCourtCasePage.nextCursor).toBeTruthy();
  const allCourtCasePages = [...firstCourtCasePage.items];
  let courtCaseCursor = firstCourtCasePage.nextCursor;
  while (courtCaseCursor) {
    const nextResponse = await request.get(`${E2E_API_BASE_URL}/api/court-cases?cursor=${encodeURIComponent(courtCaseCursor)}`, { headers: { Cookie: cookieHeader } });
    expect(nextResponse.status()).toBe(200);
    const nextPage = await nextResponse.json() as typeof firstCourtCasePage;
    expect(nextPage.items.length).toBeGreaterThan(0);
    allCourtCasePages.push(...nextPage.items);
    courtCaseCursor = nextPage.nextCursor;
  }
  expect(allCourtCasePages.filter((item) => item.label?.startsWith(`E2E ${paginationRunId} paginação de processo `))).toHaveLength(55);
  expect(new Set(allCourtCasePages.map((item) => item.id)).size).toBe(allCourtCasePages.length);
  for (let index = 1; index < allCourtCasePages.length; index += 1) {
    const previous = allCourtCasePages[index - 1]!;
    const current = allCourtCasePages[index]!;
    expect(previous.createdAt > current.createdAt || (previous.createdAt === current.createdAt && previous.id > current.id)).toBe(true);
  }
  const malformedCourtCaseCursor = await request.get(`${E2E_API_BASE_URL}/api/court-cases?cursor=not-a-cursor`, { headers: { Cookie: cookieHeader } });
  expect(malformedCourtCaseCursor.status()).toBe(400);
  const duplicateCourtCaseCursor = await request.get(`${E2E_API_BASE_URL}/api/court-cases?cursor=${encodeURIComponent(firstCourtCasePage.nextCursor!)}&cursor=${encodeURIComponent(firstCourtCasePage.nextCursor!)}`, { headers: { Cookie: cookieHeader } });
  expect(duplicateCourtCaseCursor.status()).toBe(400);

  const pageTwoOnlyCaseLabel = `E2E ${paginationRunId} paginação de processo 000`;
  await page.reload();
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
  await openTab(page, "Processos");
  const allOfficeCasesResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/court-cases" && url.searchParams.get("scope") === "all";
  });
  const caseScopePicker = page.getByTestId("court-case-scope-picker-trigger").filter({ visible: true }).last();
  await caseScopePicker.click();
  const allOfficeScopeOption = page.getByTestId("court-case-scope-picker-option-3");
  await expect(allOfficeScopeOption).toHaveAccessibleName("Todos do escritório");
  await allOfficeScopeOption.click();
  expect((await allOfficeCasesResponse).status()).toBe(200);
  await expect(caseScopePicker).toHaveAccessibleName("Visão dos processos: Todos do escritório");
  const pageTwoSearchResponse = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/workspace-search" && response.request().method() === "POST");
  await page.getByLabel("Buscar processos cadastrados").fill(pageTwoOnlyCaseLabel);
  expect((await pageTwoSearchResponse).status()).toBe(200);
  await expect(page.getByRole("button", { name: `Abrir ficha do processo: ${pageTwoOnlyCaseLabel}`, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Carregar mais processos", exact: true })).toHaveCount(0);
  await page.getByLabel("Buscar processos cadastrados").fill("");
  await expect(page.getByRole("button", { name: `Abrir ficha do processo: ${pageTwoOnlyCaseLabel}`, exact: true })).toHaveCount(0);
  const nextCourtCasePageResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/court-cases" && url.searchParams.get("scope") === "all" && Boolean(url.searchParams.get("cursor"));
  });
  await page.getByRole("button", { name: "Carregar mais processos", exact: true }).click();
  expect((await nextCourtCasePageResponse).status()).toBe(200);
  await expect(page.getByRole("button", { name: `Abrir ficha do processo: ${pageTwoOnlyCaseLabel}`, exact: true })).toBeVisible();
  await page.getByLabel("Buscar processos cadastrados").fill(pageTwoOnlyCaseLabel);
  await expect(page.getByRole("button", { name: `Abrir ficha do processo: ${pageTwoOnlyCaseLabel}`, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Carregar mais processos", exact: true })).toHaveCount(0);
  await page.getByLabel("Buscar processos cadastrados").fill("");

  await page.getByLabel("Buscar processos cadastrados").fill(caseLabel);
  await page.getByRole("button", { name: `Abrir ficha do processo: ${caseLabel}` }).click();
  const publicationSyncResponse = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/publications/sync"));
  await page.getByRole("button", { name: /Consultar DJEN e DataJud|Buscar publicações no DJEN|Buscar andamentos no DataJud/u }).click();
  expect((await publicationSyncResponse).status()).toBe(200);
  await expect(page.getByText("JUNTADA SINTÉTICA", { exact: true })).toBeVisible();
  await expect(page.getByText("2 de janeiro de 2099", { exact: true })).toBeVisible();
  await expect(page.getByText("Pendente de conferência")).toBeVisible();
  const publicationListUrl = `${E2E_API_BASE_URL}/api/court-cases/${notedCase!.id}/publications`;
  const pendingPublicationResponse = await request.get(publicationListUrl, { headers: { Cookie: cookieHeader } });
  expect(pendingPublicationResponse.status()).toBe(200);
  const pendingPublications = await pendingPublicationResponse.json() as {
    items: Array<{ sourceHash: string; review: { status: string; updatedAt: string | null }; deadlineMention: { startOn: string; earlyReadingQualification: boolean } | null }>;
    sync: { status: string; returnedCount: number; warningCode: string | null };
  };
  expect(pendingPublications.sync).toMatchObject({ status: "items_returned", returnedCount: 1, warningCode: "coverage_unverified" });
  const pendingPublication = pendingPublications.items.find((item) => item.sourceHash === "e2eSyntheticPublicationHash001");
  expect(pendingPublication?.review).toEqual({ status: "pending", reviewedAt: null, updatedAt: null });
  expect(pendingPublication?.deadlineMention).toEqual({ startOn: "2099-01-05", earlyReadingQualification: true });
  const forgedReview = await request.post(`${publicationListUrl}/${pendingPublication!.sourceHash}/review`, {
    headers: { Cookie: cookieHeader }, data: { status: "reviewed", expectedUpdatedAt: null, tenantId: "tenant-forjado-e2e" },
  });
  expect(forgedReview.status()).toBe(400);
  const timelineEntries = page.getByTestId("timeline-entry");
  await expect(timelineEntries.first()).toContainText("JUNTADA SINTÉTICA");
  await expect(timelineEntries.filter({ hasText: caseNoteBody })).toBeVisible();
  await expect(timelineEntries.filter({ hasText: "Distribuição inicial (movimento sintético E2E)" })).toBeVisible();
  const publicationWithDetails = await request.get(`${publicationListUrl}?details=1`, { headers: { Cookie: cookieHeader } });
  expect(publicationWithDetails.status()).toBe(200);
  expect((await publicationWithDetails.json()).items).toContainEqual(expect.objectContaining({
    sourceHash: "e2eSyntheticPublicationHash001",
    details: expect.objectContaining({
      courtUnit: "Vara Cível Sintética",
      movement: { title: "JUNTADA SINTÉTICA", sequence: "45", occurredOn: "2099-01-01" },
    }),
  }));
  expect(pendingPublication).not.toHaveProperty("details");
  await page.getByRole("button", { name: "JUNTADA SINTÉTICA" }).click();
  await expect(page.getByText("Órgão · Vara Cível Sintética", { exact: true })).toBeVisible();
  await expect(page.getByText("Texto da publicação", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Marcar publicação como conferida" }).click();
  await expect(page.getByText("Marcada como conferida internamente.")).toBeVisible();
  await expect(page.getByText("Conferida", { exact: true })).toBeVisible();
  const reviewedPublicationResponse = await request.get(publicationListUrl, { headers: { Cookie: cookieHeader } });
  const reviewedPublications = await reviewedPublicationResponse.json() as { items: Array<{ sourceHash: string; review: { status: string; reviewedAt: string | null; updatedAt: string | null } }> };
  const reviewedPublication = reviewedPublications.items.find((item) => item.sourceHash === "e2eSyntheticPublicationHash001");
  expect(reviewedPublication?.review.status).toBe("reviewed");
  expect(reviewedPublication?.review.reviewedAt).toBeTruthy();
  expect(reviewedPublication?.review.updatedAt).toBeTruthy();
  const replayedInitialReview = await request.post(`${publicationListUrl}/${pendingPublication!.sourceHash}/review`, {
    headers: { Cookie: cookieHeader }, data: { status: "reviewed", expectedUpdatedAt: null },
  });
  expect(replayedInitialReview.status()).toBe(409);
  await page.getByRole("button", { name: "Voltar para pendentes de conferência" }).click();
  await expect(page.getByText("Publicação devolvida para conferência interna.")).toBeVisible();
  await expect(page.getByText("Pendente de conferência")).toBeVisible();
  const reopenedPublicationResponse = await request.get(publicationListUrl, { headers: { Cookie: cookieHeader } });
  const reopenedPublications = await reopenedPublicationResponse.json() as { items: Array<{ sourceHash: string; review: { status: string; updatedAt: string | null } }> };
  const reopenedPublication = reopenedPublications.items.find((item) => item.sourceHash === "e2eSyntheticPublicationHash001");
  expect(reopenedPublication?.review.status).toBe("pending");
  const pendingReviewUpdatedAt = reopenedPublication!.review.updatedAt;
  const forgedCaseNote = await request.post(`${E2E_API_BASE_URL}/api/court-cases/${notedCase!.id}/notes`, {
    headers: { Cookie: cookieHeader }, data: { body: "Tentativa entre escritórios", tenantId: "tenant-forjado-e2e" },
  });
  expect(forgedCaseNote.status()).toBe(400);
  const deleteCaseNotes = await request.delete(`${E2E_API_BASE_URL}/api/court-cases/${notedCase!.id}/notes`, { headers: { Cookie: cookieHeader } });
  expect(deleteCaseNotes.status()).toBe(405);
  expect(deleteCaseNotes.headers()["allow"]).toBe("GET, POST, OPTIONS");
  const browserDeleteResult = await page.evaluate(async (url) => {
    const response = await fetch(url, { method: "DELETE", credentials: "include" });
    return response.status;
  }, `${E2E_API_BASE_URL}/api/court-cases/${notedCase!.id}/notes`);
  expect(browserDeleteResult).toBe(405);
  await page.getByRole("button", { name: "Voltar para processos" }).click();
  await page.getByLabel("Buscar processos cadastrados").fill("");
  await page.getByRole("button", { name: `Editar processo: ${caseLabel}` }).click();
  await page.getByLabel("Estado ou região do processo").fill("RS");
  await page.getByLabel("Identificação curta, opcional").fill(revisedCaseLabel);
  await page.getByRole("button", { name: "Salvar alterações do processo" }).click();
  await expect(page.getByText("Alterações do processo salvas.", { exact: true })).toBeVisible();
  const revisedCaseRow = page.getByRole("button", { name: `Abrir ficha do processo: ${revisedCaseLabel}` });
  await expect(revisedCaseRow).toContainText("TJPR");
  await expect(revisedCaseRow).toContainText("RS");
  await page.getByRole("button", { name: `Arquivar processo: ${revisedCaseLabel}` }).click();
  await expect(page.getByText("O processo ficará arquivado e continuará disponível no histórico. Confirma?")).toBeVisible();
  await page.getByRole("button", { name: "Cancelar arquivamento do processo" }).click();
  await page.getByRole("button", { name: `Arquivar processo: ${revisedCaseLabel}` }).click();
  await page.getByRole("button", { name: `Confirmar arquivamento do processo: ${revisedCaseLabel}` }).click();
  await expect(page.getByText(`Processo arquivado: ${revisedCaseLabel}.`)).toBeVisible();
  const archivedCaseNote = await request.post(`${E2E_API_BASE_URL}/api/court-cases/${notedCase!.id}/notes`, {
    headers: { Cookie: cookieHeader }, data: { body: `${fixture} — não deveria ser aceito em caso arquivado` },
  });
  expect(archivedCaseNote.status()).toBe(409);
  const archivedPublicationReview = await request.post(`${publicationListUrl}/e2eSyntheticPublicationHash001/review`, {
    headers: { Cookie: cookieHeader }, data: { status: "reviewed", expectedUpdatedAt: pendingReviewUpdatedAt },
  });
  expect(archivedPublicationReview.status()).toBe(409);
  await page.getByRole("button", { name: `Reativar processo: ${revisedCaseLabel}` }).click();
  await expect(page.getByText(`Processo reativado: ${revisedCaseLabel}.`)).toBeVisible();

  // A fixture in local E2E emulates a production-shaped DJEN response but is
  // loopback-only. Exercise the complete publication → human confirmation →
  // persisted D1 task → Agenda day path without consulting an external court.
  await page.getByLabel("Buscar processos cadastrados").fill(revisedCaseLabel);
  await page.getByRole("button", { name: `Abrir ficha do processo: ${revisedCaseLabel}` }).click();
  const deadlinePublication = page.getByRole("button", { name: "JUNTADA SINTÉTICA" });
  if (await deadlinePublication.getAttribute("aria-expanded") !== "true") await deadlinePublication.click();
  await expect(page.getByText("Início do prazo informado no texto: 05/01/2099.")).toBeVisible();
  await page.getByRole("button", { name: "Criar prazo", exact: true }).click();
  const deadlineDrawer = page.getByTestId("court-deadline-drawer");
  await expect(deadlineDrawer.getByLabel("Data base conferida")).toHaveValue("05/01/2099");
  await expect(deadlineDrawer.getByRole("button", { name: "Adicionar à Agenda" })).toBeDisabled();
  await deadlineDrawer.getByLabel("Quantidade de dias").fill("2");
  await deadlineDrawer.getByRole("button", { name: "Segunda a sexta" }).click();
  await expect(deadlineDrawer.getByText("Vencimento sugerido: 07/01/2099.")).toBeVisible();
  await deadlineDrawer.getByRole("button", { name: "Usar data sugerida" }).click();
  await deadlineDrawer.getByRole("checkbox", { name: "Conferi a data base e o vencimento na fonte oficial" }).click();
  await deadlineDrawer.getByRole("button", { name: "Adicionar à Agenda" }).click();
  await expect(page.getByText("Prazo registrado na Agenda para 07/01/2099.")).toBeVisible();

  const savedDeadlineTasksResponse = await request.get(`${E2E_API_BASE_URL}/api/tasks`, { headers: { Cookie: cookieHeader } });
  expect(savedDeadlineTasksResponse.status()).toBe(200);
  const savedDeadlineTasks = await savedDeadlineTasksResponse.json() as { items: Array<{ id: string; title: string; scheduledOn: string | null; deadlineSource?: { caseId: string; publicationHash: string; baseOn: string; confirmedByUserId: string } }> };
  const savedDeadlineTasksForPublication = savedDeadlineTasks.items.filter((item) =>
    item.deadlineSource?.publicationHash === pendingPublication!.sourceHash && item.deadlineSource.caseId === notedCase!.id);
  expect(savedDeadlineTasksForPublication).toHaveLength(1);
  expect(savedDeadlineTasksForPublication[0]).toMatchObject({ title: "Prazo · Comunicado sintético para teste", scheduledOn: "2099-01-07",
    deadlineSource: { caseId: notedCase!.id, publicationHash: pendingPublication!.sourceHash, baseOn: "2099-01-05" } });
  const savedDeadlinePublicationResponse = await request.get(`${publicationListUrl}?order=event`, { headers: { Cookie: cookieHeader } });
  expect(savedDeadlinePublicationResponse.status()).toBe(200);
  const savedDeadlinePublications = await savedDeadlinePublicationResponse.json() as { items: Array<{ sourceHash: string; agendaDeadline: { id: string; dueOn: string } | null }> };
  expect(savedDeadlinePublications.items.find((item) => item.sourceHash === pendingPublication!.sourceHash)?.agendaDeadline)
    .toMatchObject({ id: savedDeadlineTasksForPublication[0]!.id, dueOn: "2099-01-07" });
  await page.getByRole("button", { name: "Abrir Agenda", exact: true }).click();
  await expect(page).toHaveURL(/\/agenda\?day=2099-01-07/u);
  await expect(page.getByText("PRAZO CONFERIDO · DJEN", { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText("Prazo · Comunicado sintético para teste", { exact: true }).filter({ visible: true }).first()).toBeVisible();

  const deadlineId = savedDeadlineTasksForPublication[0]!.id;
  const originRead = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === new URL(publicationListUrl).pathname && url.searchParams.get("task") === deadlineId;
  });
  await page.getByTestId(`agenda-calendar-event-task-${deadlineId}`)
    .getByRole("button", { name: "Ver publicação de origem", exact: true }).click();
  const originResult = await originRead;
  expect(originResult.status()).toBe(200);
  expect((await originResult.json()).items).toEqual([expect.objectContaining({ sourceHash: pendingPublication!.sourceHash })]);
  await expect(page.getByRole("heading", { name: "Publicação de origem" })).toBeVisible();
  await page.getByRole("button", { name: "Ver histórico completo" }).click();
  await expect(page.getByRole("heading", { name: "Linha do tempo do processo" })).toBeVisible();

  const forgedTenant = await request.post(`${E2E_API_BASE_URL}/api/matters`, {
    headers: { Cookie: cookieHeader },
    data: { title: "Tentativa inválida de tenant", tenantId: "tenant-forjado-e2e" },
  });
  expect(forgedTenant.status()).toBe(400);

  await page.getByRole("button", { name: "Voltar para processos", exact: true }).click();
  await openTab(page, "Agenda");
  await expect(page.getByTestId("agenda-task-form")).toHaveCount(0);
  await expect(page.getByTestId("agenda-appointment-form")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Calendário mensal", exact: true }).filter({ visible: true }).first()).toBeVisible();
  await selectAgendaView(page, "tasks");
  await expect(page.getByRole("heading", { name: "Tarefas cadastradas", exact: true })).toBeVisible();
  await expect(page.getByTestId("agenda-task-form")).toHaveCount(0);
  await page.getByRole("button", { name: "Nova tarefa", exact: true }).click();
  await expect(page.getByTestId("agenda-task-form")).toBeVisible();
  await expect(page.getByLabel("Título da tarefa")).toBeFocused();
  await page.getByLabel("Título da tarefa").fill(taskTitle);
  await closeDrawer(page, "agenda-task-dialog");
  await expect(page.getByTestId("agenda-task-form")).toHaveCount(0);
  await page.getByRole("button", { name: "Continuar tarefa" }).click();
  await expect(page.getByLabel("Título da tarefa")).toHaveValue(taskTitle);
  await page.getByLabel("Data para organizar (opcional) · DD/MM/AAAA").fill("31/02/2026");
  const taskContextSearch = page.getByRole("textbox", { name: "Buscar vínculo da tarefa" });
  const taskContextChoices = page.getByRole("button", { name: /^Vincular tarefa a Assunto ·/u }).filter({ visible: true });
  await expect(taskContextSearch).toBeVisible();
  await expect(taskContextChoices).toHaveCount(0);
  await taskContextSearch.fill(renamedMatterTitle);
  const taskMatterChoice = taskContextChoices.filter({ hasText: renamedMatterTitle });
  await expect(taskMatterChoice).toHaveCount(1);
  await taskMatterChoice.click();
  await page.getByRole("button", { name: "Cadastrar tarefa" }).click();
  await expect(page.getByText("Informe uma data válida ou deixe o campo vazio.")).toBeVisible();
  await page.getByLabel("Data para organizar (opcional) · DD/MM/AAAA").fill(taskSchedule.input);
  await page.getByRole("button", { name: "Cadastrar tarefa" }).click();
  await expect(page.getByText(taskTitle).first()).toBeVisible();
  await expect(page.getByText(`Organizada para ${taskSchedule.input}`).first()).toBeVisible();
  await expect(page.getByText(`Assunto: ${renamedMatterTitle}`).filter({ visible: true }).first()).toBeVisible();
  await openTab(page, "Hoje");
  await page.getByRole("textbox", { name: "Buscar clientes, assuntos, processos, tarefas, compromissos ou lançamentos financeiros" }).fill(taskTitle);
  await page.getByRole("button", { name: `Abrir tarefa: ${taskTitle}` }).click();
  expectSearchTermNotInUrl(page, taskTitle);
  const agendaSearch = page.getByRole("textbox", { name: "Buscar na agenda" });
  await expect(agendaSearch).toHaveValue(taskTitle);
  await expect(page.getByText(taskTitle, { exact: true }).last()).toBeVisible();
  await page.getByRole("button", { name: "Limpar busca da agenda" }).click();
  await expect(page.getByText(`Assunto: ${renamedMatterTitle}`).filter({ visible: true }).last()).toBeVisible();
  await selectAgendaView(page, "calendar");
  const selectedDayLabel = await selectAgendaDay(page, taskSchedule.iso);
  const selectedMonthLabel = await agendaMonthTitle(page).innerText();
  await page.getByRole("button", { name: "Criar tarefa para este dia" }).click();
  await expect(page.getByLabel("Data para organizar (opcional) · DD/MM/AAAA")).toHaveValue(taskSchedule.input);
  await page.getByRole("button", { name: "Cancelar cadastro da tarefa" }).click();
  await page.getByRole("button", { name: "Descartar cadastro da tarefa" }).click();
  await expect(page.getByTestId("agenda-task-form")).toHaveCount(0);
  await selectAgendaView(page, "calendar");
  await expect(agendaMonthTitle(page)).toHaveText(selectedMonthLabel);
  const selectedAgendaDay = page.getByRole("button", { name: selectedDayLabel, exact: false });
  await expect(selectedAgendaDay).toBeVisible();
  await expect(selectedAgendaDay).toHaveAttribute("data-testid", "agenda-selected-day");
  await expect.poll(() => selectedAgendaDay.getAttribute("aria-label"))
    .toContain(selectedDayLabel);
  await page.getByRole("button", { name: "Criar compromisso para este dia" }).click();
  await expect(page.getByLabel("Data do compromisso · DD/MM/AAAA")).toHaveValue(taskSchedule.input);
  await page.getByRole("button", { name: "Cancelar cadastro do compromisso" }).click();
  await page.getByRole("button", { name: "Descartar cadastro do compromisso" }).click();
  await expect(page.getByTestId("agenda-appointment-form")).toHaveCount(0);
  await selectAgendaView(page, "calendar");
  await selectAgendaDay(page, taskSchedule.iso);
  await expect(await activeTabElement(page.getByText("TAREFA", { exact: true }))).toBeVisible();
  await expect(page.getByText(taskTitle, { exact: true }).first()).toBeVisible();
  await openTab(page, "Processos");
  await (await activeTabElement(page.getByTestId("process-collection-clients"))).click();
  const clientStatusTabs = page.getByRole("tablist", { name: "Status dos clientes" });
  await expect(clientStatusTabs.getByRole("tab", { name: "Ativos" })).toHaveAttribute("aria-selected", "true");
  await clientStatusTabs.getByRole("tab", { name: "Arquivados" }).click();
  await expect(clientStatusTabs.getByRole("tab", { name: "Arquivados" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: `Reativar cliente: ${revisedClientName}` })).toHaveCount(0);
  await clientStatusTabs.getByRole("tab", { name: "Ativos" }).click();
  await (await activeTabElement(page.getByRole("button", { name: `Arquivar cliente: ${revisedClientName}` }))).click();
  await expect(page.getByText("O cadastro ficará arquivado. Os vínculos existentes serão mantidos.")).toBeVisible();
  await page.getByRole("button", { name: "Cancelar arquivamento do cliente" }).click();
  await (await activeTabElement(page.getByRole("button", { name: `Arquivar cliente: ${revisedClientName}` }))).click();
  await (await activeTabElement(page.getByRole("button", { name: `Confirmar arquivamento do cliente: ${revisedClientName}` }))).click();
  await expect(page.getByText(`Cliente arquivado: ${revisedClientName}.`)).toBeVisible();
  await page.getByRole("button", { name: "Voltar para processos" }).click();
  await (await activeTabElement(page.getByTestId("process-collection-matters"))).click();
  await expect(page.getByText(`${revisedClientName} · cliente arquivado`, { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await (await activeTabElement(page.getByTestId("process-collection-clients"))).click();
  await (await activeTabElement(page.getByRole("button", { name: `Reativar cliente: ${revisedClientName}` }))).click();
  await expect(page.getByText(`Cliente reativado: ${revisedClientName}.`).filter({ visible: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Voltar para processos" }).click();
  await (await activeTabElement(page.getByTestId("process-collection-matters"))).click();
  await expect(page.getByText(revisedClientName, { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await openTab(page, "Agenda");
  const mattersResponse = await request.get(`${E2E_API_BASE_URL}/api/matters`, { headers: { Cookie: cookieHeader } });
  expect(mattersResponse.status()).toBe(200);
  const mattersList = await mattersResponse.json() as { items: Array<{ id: string; title: string; updatedAt: string; status: string; client: { id: string; displayName: string; status: string } | null }> };
  const linkedMatter = mattersList.items.find((matter) => matter.title === renamedMatterTitle);
  expect(linkedMatter).toBeDefined();
  expect(linkedMatter?.client?.id).toBe(linkedClient!.id);
  expect(linkedMatter?.client?.displayName).toBe(revisedClientName);
  const tasksAfterCreateResponse = await request.get(`${E2E_API_BASE_URL}/api/tasks`, { headers: { Cookie: cookieHeader } });
  expect(tasksAfterCreateResponse.status()).toBe(200);
  const tasksAfterCreate = await tasksAfterCreateResponse.json() as { items: Array<{ id: string; title: string; matterId: string | null; scheduledOn: string | null }> };
  expect(tasksAfterCreate.items.find((task) => task.title === taskTitle)).toMatchObject({ matterId: linkedMatter!.id, scheduledOn: taskSchedule.iso });
  await openTab(page, "Processos");
  await page.getByRole("button", { name: `Arquivar assunto: ${renamedMatterTitle}` }).click();
  await expect(page.getByText("O assunto ficará arquivado. O histórico e as tarefas vinculadas continuarão visíveis. Confirma?")).toBeVisible();
  await page.getByRole("button", { name: "Cancelar arquivamento do assunto" }).click();
  await page.getByRole("button", { name: `Arquivar assunto: ${renamedMatterTitle}` }).click();
  await page.getByRole("button", { name: `Confirmar arquivamento do assunto: ${renamedMatterTitle}` }).click();
  await expect(page.getByText(`Assunto arquivado: ${renamedMatterTitle}.`)).toBeVisible();
  const newTaskForArchivedMatter = await request.post(`${E2E_API_BASE_URL}/api/tasks`, {
    headers: { Cookie: cookieHeader }, data: { title: `${fixture} — Tarefa inválida`, matterId: linkedMatter!.id },
  });
  expect(newTaskForArchivedMatter.status()).toBe(404);
  const mattersAfterArchiveResponse = await request.get(`${E2E_API_BASE_URL}/api/matters`, { headers: { Cookie: cookieHeader } });
  expect(mattersAfterArchiveResponse.status()).toBe(200);
  const mattersAfterArchive = await mattersAfterArchiveResponse.json() as { items: Array<{ id: string; status: string }> };
  expect(mattersAfterArchive.items.find((matter) => matter.id === linkedMatter!.id)?.status).toBe("archived");
  await page.reload();
  await openTab(page, "Hoje");
  await expect(page.getByText(`Assunto arquivado: ${renamedMatterTitle}`).filter({ visible: true }).first()).toBeVisible();
  await openTab(page, "Agenda");
  await selectAgendaView(page, "tasks");
  await expect(page.getByText(/não prazo judicial/i).first()).toBeVisible();
  await page.getByRole("button", { name: `Editar tarefa: ${taskTitle}` }).click();
  await page.getByLabel("Título da tarefa").fill(renamedTaskTitle);
  await page.getByLabel("Data para organizar (opcional) · DD/MM/AAAA").fill(revisedTaskSchedule.input);
  await page.getByRole("button", { name: "Remover vínculo", exact: true }).click();
  await page.getByRole("button", { name: "Salvar alterações da tarefa" }).click();
  await expect(page.getByText("Alterações da tarefa salvas.")).toBeVisible();
  await expect(page.getByText(renamedTaskTitle).first()).toBeVisible();
  await expect(page.getByText(`Organizada para ${revisedTaskSchedule.input}`).first()).toBeVisible();
  await expect(page.getByTestId("agenda-task-row").filter({ hasText: renamedTaskTitle }).getByText("Escritório", { exact: true })).toBeVisible();
  await openTab(page, "Processos");
  const mattersCollection = page.getByTestId("process-collection-matters");
  await mattersCollection.click();
  await expect(mattersCollection).toHaveAttribute("aria-selected", "true");
  const archivedMattersTab = page.getByRole("tablist", { name: "Status dos assuntos" }).getByRole("tab", { name: "Arquivados" });
  await archivedMattersTab.click();
  await expect(archivedMattersTab).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: `Reativar assunto: ${renamedMatterTitle}` }).click();
  await expect(page.getByText(`Assunto reativado: ${renamedMatterTitle}.`)).toBeVisible();
  await openTab(page, "Agenda");
  const tasksAfterEditResponse = await request.get(`${E2E_API_BASE_URL}/api/tasks`, { headers: { Cookie: cookieHeader } });
  expect(tasksAfterEditResponse.status()).toBe(200);
  const tasksAfterEdit = await tasksAfterEditResponse.json() as { items: Array<{ id: string; title: string; matterId: string | null; scheduledOn: string | null; updatedAt: string }> };
  const editedTask = tasksAfterEdit.items.find((task) => task.title === renamedTaskTitle);
  expect(editedTask?.matterId).toBeNull();
  expect(editedTask?.scheduledOn).toBe(revisedTaskSchedule.iso);
  expect(editedTask).toBeDefined();
  const concurrentTaskStatus = await request.post(`${E2E_API_BASE_URL}/api/tasks/${editedTask!.id}/status`, {
    headers: { Cookie: cookieHeader }, data: { status: "done", expectedUpdatedAt: editedTask!.updatedAt },
  });
  expect(concurrentTaskStatus.status()).toBe(200);
  await page.getByRole("button", { name: `Concluir tarefa: ${renamedTaskTitle}` }).click();
  await expect(page.getByText("Esse registro mudou em outra tela. A lista correspondente foi atualizada; confira o estado antes de tentar novamente.")).toBeVisible();
  await expect(page.getByLabel(`Status da tarefa ${renamedTaskTitle}: Concluída`)).toBeVisible();

  await selectAgendaView(page, "calendar");
  await expect(page.getByTestId("agenda-appointment-form")).toHaveCount(0);
  await page.getByRole("button", { name: "Novo compromisso", exact: true }).click();
  await expect(page.getByLabel("Título do compromisso")).toBeFocused();
  await page.getByLabel("Título do compromisso").fill(appointmentTitle);
  await page.getByLabel("Data do compromisso · DD/MM/AAAA").fill(appointmentSchedule.input);
  await page.getByLabel("Horário de início (HH:MM)").fill("14:00");
  await page.getByLabel("Horário de término (HH:MM)").fill("15:00");
  const appointmentContextSearch = page.getByRole("textbox", { name: "Buscar vínculo do compromisso" });
  const appointmentContextChoices = page.getByRole("button", { name: /^Vincular compromisso a /u }).filter({ visible: true });
  await expect(appointmentContextSearch).toBeVisible();
  await expect(appointmentContextChoices).toHaveCount(0);
  await appointmentContextSearch.fill(revisedClientName);
  const appointmentClientChoice = page.getByRole("button", {
    name: `Vincular compromisso a Cliente · ${revisedClientName}`, exact: true,
  });
  await expect(appointmentClientChoice).toBeVisible();
  await appointmentClientChoice.click();
  await expect(page.getByText(`Cliente · ${revisedClientName}`, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cadastrar compromisso" }).click();
  await expect(page.getByText("Compromisso cadastrado no escritório.").first()).toBeVisible();
  const invalidTimezoneAppointment = await request.post(`${E2E_API_BASE_URL}/api/appointments`, {
    headers: { Cookie: cookieHeader },
    data: {
      title: `${fixture} — fuso inválido`,
      startsAt: "2030-01-01T10:00:00.000Z",
      endsAt: "2030-01-01T11:00:00.000Z",
      timezone: "Mars/Olympus",
    },
  });
  expect(invalidTimezoneAppointment.status()).toBe(400);
  await expect(page.getByText(appointmentTitle).first()).toBeVisible();
  await selectAgendaDay(page, appointmentSchedule.iso);
  await expect(page.getByText("COMPROMISSO", { exact: true })).toBeVisible();
  await expect(page.getByText(appointmentTitle, { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: `Editar compromisso: ${appointmentTitle}` }).click();
  await page.getByLabel("Título do compromisso").fill(revisedAppointmentTitle);
  await page.getByLabel("Horário de início (HH:MM)").fill("15:00");
  await page.getByLabel("Horário de término (HH:MM)").fill("16:00");
  await page.getByLabel("Local do compromisso (opcional)").fill("Local sintético 1");
  await page.getByRole("button", { name: "Salvar alterações do compromisso" }).click();
  await expect(page.getByText("Alterações do compromisso salvas.")).toBeVisible();
  await expect(page.getByText(revisedAppointmentTitle).first()).toBeVisible();
  await page.getByRole("button", { name: `Cancelar compromisso: ${revisedAppointmentTitle}` }).click();
  await expect(page.getByRole("button", { name: `Confirmar cancelamento: ${revisedAppointmentTitle}` })).toBeVisible();
  await page.getByRole("button", { name: `Manter compromisso: ${revisedAppointmentTitle}` }).click();
  await expect(page.getByLabel(`Status do compromisso ${revisedAppointmentTitle}: Agendado`)).toBeVisible();
  await page.getByRole("button", { name: `Cancelar compromisso: ${revisedAppointmentTitle}` }).click();
  await page.getByRole("button", { name: `Confirmar cancelamento: ${revisedAppointmentTitle}` }).click();
  await expect(page.getByText("Compromisso cancelado.")).toBeVisible();
  await expect(page.getByLabel(`Status do compromisso ${revisedAppointmentTitle}: Cancelado`)).toBeVisible();

  if (browserName === "chromium") {
    const timezoneContext = await browser.newContext({
      baseURL: `${E2E_WEB_BASE_URL}`,
      timezoneId: "America/New_York",
      viewport: { width: 1280, height: 900 },
    });
    try {
      const ownerCookies = await page.context().cookies(`${E2E_API_BASE_URL}`);
      await timezoneContext.addCookies(ownerCookies);
      const timezonePage = await timezoneContext.newPage();
      await timezonePage.goto("/");
      await expect(timezonePage.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
      await openTab(timezonePage, "Agenda");
      await timezonePage.getByRole("button", { name: "Novo compromisso", exact: true }).click();
      await expect(timezonePage.getByText("Fuso horário · America/New_York", { exact: true })).toBeVisible();
      await timezonePage.getByLabel("Título do compromisso").fill(`${fixture} — horário inexistente DST`);
      await timezonePage.getByLabel("Data do compromisso · DD/MM/AAAA").fill("14/03/2027");
      await timezonePage.getByLabel("Horário de início (HH:MM)").fill("02:30");
      await timezonePage.getByLabel("Horário de término (HH:MM)").fill("03:30");
      await timezonePage.getByRole("button", { name: "Cadastrar compromisso" }).click();
      await expect(timezonePage.getByText(/Esse horário não existe no fuso escolhido/)).toBeVisible();

      await timezonePage.getByLabel("Título do compromisso").fill(`${fixture} — horário ambíguo DST`);
      await timezonePage.getByLabel("Data do compromisso · DD/MM/AAAA").fill("07/11/2027");
      await timezonePage.getByLabel("Horário de início (HH:MM)").fill("01:30");
      await timezonePage.getByLabel("Horário de término (HH:MM)").fill("02:30");
      await timezonePage.getByRole("button", { name: "Cadastrar compromisso" }).click();
      await expect(timezonePage.getByText(/Esse horário ocorre duas vezes no fuso escolhido/)).toBeVisible();
    } finally {
      await timezoneContext.close();
    }
  }

  await openTab(page, "Pesquisa");
  const researchGuide = page.getByTestId("research-source-guidance");
  await expect(researchGuide).toContainText("Comece pela pesquisa livre");
  await page.getByRole("radio", { name: "TJSC — Justiça estadual de Santa Catarina" }).click();
  await expect(researchGuide).toContainText("combine ideias com E, OU ou NÃO.");
  await page.getByRole("button", { name: "Mais orientações do TJSC" }).click();
  await expect(page.getByRole("button", { name: "Ler guia oficial do TJSC" })).toBeVisible();
  await page.getByRole("radio", { name: "TRF4 — Justiça Federal da 4ª Região" }).click();
  await expect(researchGuide).toContainText("Escolha a origem da decisão");
  if (browserName !== "webkit") await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByLabel("Questão jurídica para pesquisar").fill(researchQuery);
  await page.getByRole("radio", { name: "TRF4 — Justiça Federal da 4ª Região" }).click();
  await page.getByRole("button", { name: "Copiar termos da busca" }).click();
  await expect(page.getByText(/Consulta copiada/i)).toBeVisible();
  if (browserName !== "webkit") {
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(researchQuery);
  }
  const researchPortalUrl = "https://eproc-jur.trf4.jus.br/eproc2trf4/externo_controlador.php?acao=jurisprudencia@jurisprudencia/pesquisar";
  await page.context().route("https://eproc-jur.trf4.jus.br/**", (route) => route.fulfill({
    status: 200,
    contentType: "text/html; charset=utf-8",
    body: "<!doctype html><meta charset=\"utf-8\"><title>Portal oficial E2E fixture</title>",
  }));
  const sourcePagePromise = page.context().waitForEvent("page");
  await page.getByRole("button", { name: "Abrir pesquisa oficial TRF4" }).click();
  const sourcePage = await sourcePagePromise;
  await expect.poll(() => sourcePage.url()).toBe(researchPortalUrl);
  await expect(sourcePage).toHaveTitle("Portal oficial E2E fixture");
  await sourcePage.close();
  await page.context().unroute("https://eproc-jur.trf4.jus.br/**");
  await page.getByRole("button", { name: "Salvar busca no escritório" }).click();
  await expect(page.getByText("Busca salva no escritório. Os resultados precisam ser conferidos na fonte oficial.")).toBeVisible();
  await expect(page.getByText(researchQuery).first()).toBeVisible();
  const researchesResponse = await request.get(`${E2E_API_BASE_URL}/api/legal-researches`, { headers: { Cookie: cookieHeader } });
  expect(researchesResponse.status()).toBe(200);
  const researches = await researchesResponse.json() as { items: Array<{ id: string; query: string; courtId: string; sourceUrl: string; createdAt: string; updatedAt: string; archivedAt: string | null }> };
  const savedResearch = researches.items.find((item) => item.query === researchQuery);
  expect(savedResearch).toBeDefined();
  expect(savedResearch).toMatchObject({ courtId: "TRF4", archivedAt: null });
  expect(savedResearch?.updatedAt).toBe(savedResearch?.createdAt);
  const repeatedSavedResearch = await request.post(`${E2E_API_BASE_URL}/api/legal-researches`, {
    headers: { Cookie: cookieHeader }, data: { query: researchQuery, courtId: "TRF4" },
  });
  expect(repeatedSavedResearch.status()).toBe(200);
  expect((await repeatedSavedResearch.json() as { item: { id: string } }).item.id).toBe(savedResearch!.id);
  const concurrentResearchQuery = `${fixture} — busca salva sob retry concorrente`;
  const concurrentResearchRetries = await Promise.all([0, 1].map(() => request.post(`${E2E_API_BASE_URL}/api/legal-researches`, {
    headers: { Cookie: cookieHeader }, data: { query: concurrentResearchQuery, courtId: "TRF4" },
  })));
  expect(concurrentResearchRetries.map((response) => response.status()).sort()).toEqual([200, 201]);
  const concurrentResearchItems = await Promise.all(concurrentResearchRetries.map(async (response) => (await response.json() as { item: { id: string } }).item));
  expect(concurrentResearchItems[0]!.id).toBe(concurrentResearchItems[1]!.id);
  await page.getByRole("button", { name: `Editar consulta salva: ${researchQuery}` }).click();
  await page.getByLabel("Editar termos da consulta salva").fill(revisedResearchQuery);
  await page.getByRole("radio", { name: "Tribunal da consulta salva TJPR" }).click();
  await page.getByRole("button", { name: "Salvar alterações da consulta" }).click();
  await expect(page.getByText("Alterações da consulta salvas.")).toBeVisible();
  await expect(page.getByText(revisedResearchQuery, { exact: true })).toBeVisible();
  const editedResearchesResponse = await request.get(`${E2E_API_BASE_URL}/api/legal-researches`, { headers: { Cookie: cookieHeader } });
  const editedResearches = await editedResearchesResponse.json() as { items: Array<{ id: string; query: string; courtId: string; sourceUrl: string; updatedAt: string; archivedAt: string | null }> };
  const editedResearch = editedResearches.items.find((item) => item.id === savedResearch!.id);
  expect(editedResearch).toMatchObject({ query: revisedResearchQuery, courtId: "TJPR", archivedAt: null });
  expect(editedResearch?.sourceUrl).toContain("tjpr.jus.br");
  expect(editedResearch?.updatedAt).not.toBe(savedResearch?.updatedAt);
  const staleResearchEdit = await request.patch(`${E2E_API_BASE_URL}/api/legal-researches/${savedResearch!.id}`, {
    headers: { Cookie: cookieHeader }, data: { query: researchQuery, courtId: "TRF4", expectedUpdatedAt: savedResearch!.updatedAt },
  });
  expect(staleResearchEdit.status()).toBe(409);
  const forgedResearchEdit = await request.patch(`${E2E_API_BASE_URL}/api/legal-researches/${savedResearch!.id}`, {
    headers: { Cookie: cookieHeader }, data: { query: researchQuery, courtId: "TRF4", expectedUpdatedAt: editedResearch!.updatedAt, tenantId: "tenant-forjado-e2e" },
  });
  expect(forgedResearchEdit.status()).toBe(400);
  const hardDeleteResearch = await request.delete(`${E2E_API_BASE_URL}/api/legal-researches/${savedResearch!.id}`, { headers: { Cookie: cookieHeader } });
  expect(hardDeleteResearch.status()).toBe(405);
  await page.getByRole("button", { name: `Arquivar consulta salva: ${revisedResearchQuery}` }).click();
  await page.getByRole("button", { name: `Confirmar arquivamento da consulta: ${revisedResearchQuery}` }).click();
  await expect(page.getByText("Consulta arquivada. Você pode restaurá-la em Consultas arquivadas.")).toBeVisible();
  await expect(page.getByText(revisedResearchQuery, { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Ver consultas arquivadas" }).click();
  await expect(page.getByText(revisedResearchQuery, { exact: true })).toBeVisible();
  await expect(page.getByText("Arquivada · pode ser restaurada").first()).toBeVisible();
  await page.getByRole("button", { name: `Restaurar consulta salva: ${revisedResearchQuery}` }).click();
  await expect(page.getByText("Consulta restaurada nas buscas recentes.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Buscas recentes" })).toBeVisible();
  await expect(page.getByText("Arquivada · pode ser restaurada")).toHaveCount(0);
  await expect(page.getByText(revisedResearchQuery, { exact: true })).toBeVisible();
  const restoredResearchesResponse = await request.get(`${E2E_API_BASE_URL}/api/legal-researches?includeArchived=true`, { headers: { Cookie: cookieHeader } });
  const restoredResearches = await restoredResearchesResponse.json() as { items: Array<{ id: string; archivedAt: string | null }> };
  expect(restoredResearches.items.find((item) => item.id === savedResearch!.id)?.archivedAt).toBeNull();

  const paginationFixtureQueries = Array.from({ length: 105 }, (_, index) => `${fixture} — busca paginada ${String(index + 1).padStart(3, "0")}`);
  for (let offset = 0; offset < paginationFixtureQueries.length; offset += 10) {
    const chunk = paginationFixtureQueries.slice(offset, offset + 10);
    const responses = await Promise.all(chunk.map((query) => request.post(`${E2E_API_BASE_URL}/api/legal-researches`, {
      headers: { Cookie: cookieHeader }, data: { query, courtId: "TRF4" },
    })));
    for (const response of responses) expect(response.status()).toBe(201);
  }

  const allResearchesByCursor: Array<{ id: string; query: string; createdAt: string; updatedAt: string }> = [];
  const firstResearchPageResponse = await request.get(`${E2E_API_BASE_URL}/api/legal-researches?status=active`, { headers: { Cookie: cookieHeader } });
  expect(firstResearchPageResponse.status()).toBe(200);
  const firstResearchPage = await firstResearchPageResponse.json() as { items: typeof allResearchesByCursor; nextCursor: string | null };
  expect(firstResearchPage.items).toHaveLength(50);
  expect(firstResearchPage.nextCursor).toBeTruthy();
  allResearchesByCursor.push(...firstResearchPage.items);
  let cursor = firstResearchPage.nextCursor;
  let researchBeyondFirstPage: string | null = null;
  while (cursor) {
    const nextPageResponse = await request.get(`${E2E_API_BASE_URL}/api/legal-researches?status=active&cursor=${encodeURIComponent(cursor)}`, { headers: { Cookie: cookieHeader } });
    expect(nextPageResponse.status()).toBe(200);
    const nextPage = await nextPageResponse.json() as { items: typeof allResearchesByCursor; nextCursor: string | null };
    expect(nextPage.items.length).toBeGreaterThan(0);
    if (!researchBeyondFirstPage) researchBeyondFirstPage = nextPage.items.find((item) => paginationFixtureQueries.includes(item.query))?.query ?? null;
    allResearchesByCursor.push(...nextPage.items);
    cursor = nextPage.nextCursor;
  }
  expect(researchBeyondFirstPage).not.toBeNull();
  expect(new Set(allResearchesByCursor.map((item) => item.id)).size).toBe(allResearchesByCursor.length);
  expect(allResearchesByCursor.filter((item) => paginationFixtureQueries.includes(item.query))).toHaveLength(105);
  for (let index = 1; index < allResearchesByCursor.length; index += 1) {
    const previous = allResearchesByCursor[index - 1]!;
    const current = allResearchesByCursor[index]!;
    expect(previous.createdAt > current.createdAt || (previous.createdAt === current.createdAt && previous.id > current.id)).toBe(true);
  }
  const malformedResearchCursor = await request.get(`${E2E_API_BASE_URL}/api/legal-researches?status=active&cursor=not-a-cursor`, { headers: { Cookie: cookieHeader } });
  expect(malformedResearchCursor.status()).toBe(400);
  const wrongModeCursor = await request.get(`${E2E_API_BASE_URL}/api/legal-researches?status=archived&cursor=${encodeURIComponent(firstResearchPage.nextCursor!)}`, { headers: { Cookie: cookieHeader } });
  expect(wrongModeCursor.status()).toBe(400);

  await page.reload();
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
  await openTab(page, "Pesquisa");
  await expect(page.getByText(paginationFixtureQueries.at(-1)!, { exact: true })).toBeVisible();
  await expect(page.getByText(researchBeyondFirstPage!, { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Carregar mais buscas" }).click();
  await expect(page.getByText(researchBeyondFirstPage!, { exact: true })).toBeVisible();

  const paginationEntries = allResearchesByCursor.filter((item) => paginationFixtureQueries.includes(item.query));
  for (let offset = 0; offset < paginationEntries.length; offset += 10) {
    const chunk = paginationEntries.slice(offset, offset + 10);
    const responses = await Promise.all(chunk.map((item) => request.post(`${E2E_API_BASE_URL}/api/legal-researches/${item.id}/status`, {
      headers: { Cookie: cookieHeader }, data: { status: "archived", expectedUpdatedAt: item.updatedAt },
    })));
    for (const response of responses) expect(response.status()).toBe(200);
  }
  const archivedPages: Array<{ id: string; query: string }> = [];
  const firstArchivedResponse = await request.get(`${E2E_API_BASE_URL}/api/legal-researches?status=archived`, { headers: { Cookie: cookieHeader } });
  expect(firstArchivedResponse.status()).toBe(200);
  const firstArchivedPage = await firstArchivedResponse.json() as { items: typeof archivedPages; nextCursor: string | null };
  expect(firstArchivedPage.items).toHaveLength(50);
  expect(firstArchivedPage.items.every((item) => paginationFixtureQueries.includes(item.query))).toBe(true);
  archivedPages.push(...firstArchivedPage.items);
  let archivedCursor = firstArchivedPage.nextCursor;
  let archivedBeyondFirstPage: string | null = null;
  while (archivedCursor) {
    const response = await request.get(`${E2E_API_BASE_URL}/api/legal-researches?status=archived&cursor=${encodeURIComponent(archivedCursor)}`, { headers: { Cookie: cookieHeader } });
    expect(response.status()).toBe(200);
    const nextPage = await response.json() as { items: typeof archivedPages; nextCursor: string | null };
    if (!archivedBeyondFirstPage) archivedBeyondFirstPage = nextPage.items.find((item) => paginationFixtureQueries.includes(item.query))?.query ?? null;
    archivedPages.push(...nextPage.items);
    archivedCursor = nextPage.nextCursor;
  }
  expect(archivedPages.filter((item) => paginationFixtureQueries.includes(item.query))).toHaveLength(105);
  expect(new Set(archivedPages.map((item) => item.id)).size).toBe(archivedPages.length);
  expect(archivedBeyondFirstPage).not.toBeNull();
  await page.reload();
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
  await openTab(page, "Pesquisa");
  await expect(page.getByText(revisedResearchQuery, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ver consultas arquivadas" }).click();
  await expect(page.getByText(firstArchivedPage.items[0]!.query, { exact: true })).toBeVisible();
  await expect(page.getByText(archivedBeyondFirstPage!, { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Carregar mais consultas arquivadas" }).click();
  await expect(page.getByText(archivedBeyondFirstPage!, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Voltar às buscas recentes" }).click();

  await openTab(page, "Hoje");
  await page.getByRole("button", { name: "Criar rascunho para redes sociais" }).click();
  await expect(page.getByRole("heading", { name: "Conteúdo para compartilhar" })).toBeVisible();
  await page.getByRole("radio", { name: "TikTok" }).click();
  await page.getByLabel("Tema informativo").fill(socialDraftTopic);
  await page.getByLabel("Texto do rascunho").fill(socialDraftContent);
  await page.getByRole("button", { name: "Salvar rascunho" }).click();
  await expect(page.getByText("Rascunho salvo no escritório. Nenhuma rede social foi acessada.")).toBeVisible();
  const socialDraftsResponse = await request.get(`${E2E_API_BASE_URL}/api/social-drafts`, { headers: { Cookie: cookieHeader } });
  expect(socialDraftsResponse.status()).toBe(200);
  const socialDrafts = await socialDraftsResponse.json() as { items: Array<{ id: string; platform: string; topic: string; content: string; updatedAt: string }> };
  const savedSocialDraft = socialDrafts.items.find((draft) => draft.topic === socialDraftTopic);
  expect(savedSocialDraft).toMatchObject({ platform: "tiktok", content: socialDraftContent });
  const concurrentSocialDraftUpdate = await request.patch(`${E2E_API_BASE_URL}/api/social-drafts/${savedSocialDraft!.id}`, {
    headers: { Cookie: cookieHeader },
    data: { platform: "tiktok", topic: socialDraftTopic, content: concurrentSocialDraftContent, expectedUpdatedAt: savedSocialDraft!.updatedAt },
  });
  expect(concurrentSocialDraftUpdate.status()).toBe(200);
  await page.getByLabel("Texto do rascunho").fill(revisedSocialDraftContent);
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Esse registro mudou em outra tela. A lista correspondente foi atualizada; confira o estado antes de tentar novamente.")).toBeVisible();
  const conflictSocialDraftsResponse = await request.get(`${E2E_API_BASE_URL}/api/social-drafts`, { headers: { Cookie: cookieHeader } });
  const conflictSocialDrafts = await conflictSocialDraftsResponse.json() as { items: Array<{ id: string; content: string }> };
  expect(conflictSocialDrafts.items.find((draft) => draft.id === savedSocialDraft!.id)?.content).toBe(concurrentSocialDraftContent);
  await page.getByRole("button", { name: `Abrir rascunho: ${socialDraftTopic}` }).click();
  await expect(page.getByText("Descartar as alterações ainda não salvas e continuar?")).toBeVisible();
  await page.getByRole("button", { name: "Descartar alterações e continuar" }).click();
  await expect(page.getByLabel("Texto do rascunho")).toHaveValue(concurrentSocialDraftContent);
  await page.getByLabel("Texto do rascunho").fill(revisedSocialDraftContent);
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Rascunho atualizado no escritório.")).toBeVisible();
  const revisedSocialDraftsResponse = await request.get(`${E2E_API_BASE_URL}/api/social-drafts`, { headers: { Cookie: cookieHeader } });
  const revisedSocialDrafts = await revisedSocialDraftsResponse.json() as { items: Array<{ id: string; platform: string; topic: string; content: string }> };
  expect(revisedSocialDrafts.items.find((draft) => draft.id === savedSocialDraft!.id)?.content).toBe(revisedSocialDraftContent);
  if (browserName !== "webkit") await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copiar texto para compartilhar" }).click();
  if (browserName !== "webkit") {
    await expect(page.getByText("Texto copiado. Abra a rede escolhida, confira o formato e cole manualmente.")).toBeVisible();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(`${socialDraftTopic}\n\n${revisedSocialDraftContent}`);
  }

  await page.getByRole("button", { name: "Voltar ao escritório" }).click();
  await openTab(page, "Arquivos");
  await expect(page.getByTestId("documents-source-form")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Arquivos do escritório" })).toBeVisible();
  await page.getByRole("button", { name: "Adicionar documento", exact: true }).click();
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Escolher PDF do dispositivo" }).click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles({ name: "fixture-sintetico.pdf", mimeType: "application/pdf", buffer: documentBytes });
  await page.getByLabel("Nome do documento").fill(documentDisplayName);
  await page.getByTestId("documents-source-form-close-button").click();
  await expect(page.getByTestId("documents-source-form")).toHaveCount(0);
  await page.getByRole("button", { name: "Continuar adição de documento" }).click();
  await expect(page.getByLabel("Nome do documento")).toHaveValue(documentDisplayName);
  const documentCaseSearch = page.getByLabel("Buscar vínculo do documento");
  const documentCaseChoices = page.getByRole("button", { name: /^Vincular documento a Processo ·/u }).filter({ visible: true });
  await expect(documentCaseSearch).toHaveCount(1);
  await expect(documentCaseChoices).toHaveCount(0);
  await documentCaseSearch.fill(revisedCaseLabel);
  const documentCaseChoice = documentCaseChoices.filter({ hasText: revisedCaseLabel });
  await expect(documentCaseChoice).toHaveCount(1);
  await documentCaseChoice.click();
  await page.getByRole("button", { name: "Guardar documento" }).click();
  const documentFileName = `${documentDisplayName}.pdf`;
  await expect(page.getByText("PDF enviado e protegido no cofre do escritório.")).toBeVisible();
  await expect(page.getByText(documentFileName).first()).toBeVisible();
  await expect(page.getByTestId("documents-source-form")).toHaveCount(0);

  const documentsResponse = await request.get(`${E2E_API_BASE_URL}/api/documents`, { headers: { Cookie: cookieHeader } });
  expect(documentsResponse.status()).toBe(200);
  const documents = await documentsResponse.json() as { items: Array<{ id: string; tenantId: string; fileName: string; caseId: string | null; byteSize: number; status: string; updatedAt: string }> };
  const savedDocument = documents.items.find((item) => item.fileName === documentFileName);
  expect(savedDocument).toMatchObject({ fileName: documentFileName, caseId: notedCase!.id, byteSize: documentBytes.byteLength, status: "ready" });

  const invalidPdfUpload = await request.post(`${E2E_API_BASE_URL}/api/documents`, {
    headers: { Cookie: cookieHeader },
    multipart: { file: { name: "pdf-invalido.pdf", mimeType: "application/pdf", buffer: Buffer.from("isto nao e um PDF", "utf8") } },
  });
  expect(invalidPdfUpload.status()).toBe(415);
  if (testInfo.project.name === "desktop-chromium") {
    const tooLargePdf = Buffer.alloc(10 * 1024 * 1024 + 1);
    tooLargePdf.write("%PDF-");
    const oversizedPdfUpload = await request.post(`${E2E_API_BASE_URL}/api/documents`, {
      headers: { Cookie: cookieHeader },
      multipart: { file: { name: "pdf-acima-do-limite.pdf", mimeType: "application/pdf", buffer: tooLargePdf } },
    });
    expect(oversizedPdfUpload.status()).toBe(413);
  }

  const downloadedDocumentResponse = await request.get(`${E2E_API_BASE_URL}/api/documents/${savedDocument!.id}/download`, {
    headers: { Cookie: cookieHeader },
  });
  expect(downloadedDocumentResponse.status()).toBe(200);
  expect(downloadedDocumentResponse.headers()["content-type"]).toContain("application/pdf");
  expect(downloadedDocumentResponse.headers()["content-disposition"]).toContain("attachment");
  expect(downloadedDocumentResponse.headers()["content-security-policy"]).toBe("default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  expect(downloadedDocumentResponse.headers()["x-frame-options"]).toBe("DENY");
  expect(Buffer.from(await downloadedDocumentResponse.body()).equals(documentBytes)).toBe(true);
  if (testInfo.project.name === "desktop-chromium") {
    await verifyDocumentDownloadFailsClosed(savedDocument!.id, await apiCookieHeader(page));
  }

  const backupCopies = queryE2eD1(`SELECT backup_copy_id, backup_target, backup_object_key, ciphertext_sha256,
      ciphertext_byte_size, encryption_key_version
    FROM document_backup_copy_events
    WHERE tenant_id = '${savedDocument!.tenantId}' AND document_id = '${savedDocument!.id}'`);
  expect(backupCopies).toHaveLength(1);
  const backupCopy = backupCopies[0] as {
    backup_copy_id: string; backup_target: string; backup_object_key: string; ciphertext_sha256: string;
    ciphertext_byte_size: number; encryption_key_version: number;
  };
  expect(backupCopy).toMatchObject({ backup_target: "r2-documents-v1", encryption_key_version: 1 });
  expect(backupCopy.backup_object_key).toBe(`copies/${savedDocument!.tenantId}/${savedDocument!.id}/${backupCopy.backup_copy_id}.enc`);
  const backupCiphertext = readE2eR2Object("marcia-private-documents-backup-local", backupCopy.backup_object_key);
  expect(backupCiphertext.byteLength).toBe(backupCopy.ciphertext_byte_size);
  expect(createHash("sha256").update(backupCiphertext).digest("hex")).toBe(backupCopy.ciphertext_sha256);

  const primaryObjects = queryE2eD1(`SELECT object_key FROM documents
    WHERE tenant_id = '${savedDocument!.tenantId}' AND document_id = '${savedDocument!.id}'`);
  expect(primaryObjects).toHaveLength(1);
  const primaryObjectKey = String(primaryObjects[0]!.object_key);
  deleteE2eR2Object("marcia-private-documents-local", primaryObjectKey);
  const recoveredDocumentResponse = await request.get(`${E2E_API_BASE_URL}/api/documents/${savedDocument!.id}/download`, {
    headers: { Cookie: cookieHeader },
  });
  expect(recoveredDocumentResponse.status()).toBe(200);
  expect(Buffer.from(await recoveredDocumentResponse.body()).equals(documentBytes)).toBe(true);
  const recoveryEvents = queryE2eD1(`SELECT primary_failure, primary_repaired, backup_copy_id
    FROM document_backup_recovery_events
    WHERE tenant_id = '${savedDocument!.tenantId}' AND document_id = '${savedDocument!.id}'`);
  expect(recoveryEvents).toEqual([{
    primary_failure: "primary_missing",
    primary_repaired: 1,
    backup_copy_id: backupCopy.backup_copy_id,
  }]);
  const repairedPrimary = readE2eR2Object("marcia-private-documents-local", primaryObjectKey);
  expect(createHash("sha256").update(repairedPrimary).digest("hex")).toBe(backupCopy.ciphertext_sha256);

  await replaceE2eR2Object("marcia-private-documents-local", primaryObjectKey, Buffer.from("ciphertext-sintetico-adulterado", "utf8"));
  const recoveredCorruptedDocument = await request.get(`${E2E_API_BASE_URL}/api/documents/${savedDocument!.id}/download`, {
    headers: { Cookie: cookieHeader },
  });
  expect(recoveredCorruptedDocument.status()).toBe(200);
  expect(Buffer.from(await recoveredCorruptedDocument.body()).equals(documentBytes)).toBe(true);
  const corruptedRecovery = queryE2eD1(`SELECT primary_failure, primary_repaired
    FROM document_backup_recovery_events
    WHERE tenant_id = '${savedDocument!.tenantId}' AND document_id = '${savedDocument!.id}'
      AND primary_failure = 'primary_metadata_mismatch'`);
  expect(corruptedRecovery).toEqual([{ primary_failure: "primary_metadata_mismatch", primary_repaired: 1 }]);

  await page.getByRole("button", { name: `Assinar eletronicamente: ${documentFileName}` }).click();
  await expect(page.getByRole("heading", { name: "Assinatura eletrônica simples" })).toBeVisible();
  const missingConsent = await request.post(`${E2E_API_BASE_URL}/api/documents/${savedDocument!.id}/signatures`, {
    headers: { Cookie: cookieHeader },
    data: { consentAccepted: false, consentVersion: "v2", confirmName: E2E_USER.name },
  });
  expect(missingConsent.status()).toBe(400);
  const wrongSignerName = await request.post(`${E2E_API_BASE_URL}/api/documents/${savedDocument!.id}/signatures`, {
    headers: { Cookie: cookieHeader },
    data: { consentAccepted: true, consentVersion: "v2", confirmName: "Pessoa diferente" },
  });
  expect(wrongSignerName.status()).toBe(422);
  const legacyConsent = await request.post(`${E2E_API_BASE_URL}/api/documents/${savedDocument!.id}/signatures`, {
    headers: { Cookie: cookieHeader },
    data: { consentAccepted: true, consentVersion: "v1", confirmName: E2E_USER.name },
  });
  expect(legacyConsent.status()).toBe(400);
  await page.getByLabel("Digite seu nome como aparece na conta do escritório").fill(E2E_USER.name);
  await page.getByRole("checkbox", { name: /Li a declaração e quero assinar esta versão do PDF eletronicamente/ }).click();
  await page.getByRole("button", { name: "Confirmar assinatura" }).click();
  await expect(page.getByText("Assinatura eletrônica registrada. O comprovante está vinculado ao hash do PDF.")).toBeVisible();
  const signingRecordsResponse = await request.get(`${E2E_API_BASE_URL}/api/documents/${savedDocument!.id}/signatures`, {
    headers: { Cookie: cookieHeader },
  });
  expect(signingRecordsResponse.status()).toBe(200);
  const signingRecords = await signingRecordsResponse.json() as { items: Array<{ documentSha256: string; confirmedName: string; consentVersion: string; consentText: string; canonicalPayload: string; receiptSha256: string }> };
  expect(signingRecords.items).toHaveLength(1);
  const signingReceipt = signingRecords.items[0]!;
  expect(signingReceipt.confirmedName).toBe(E2E_USER.name);
  expect(signingReceipt.consentVersion).toBe("v2");
  expect(signingReceipt.consentText).toContain("assinatura eletrônica simples");
  expect(signingReceipt.documentSha256).toBe(createHash("sha256").update(documentBytes).digest("hex"));
  expect(signingReceipt.receiptSha256).toBe(createHash("sha256").update(signingReceipt.canonicalPayload, "utf8").digest("hex"));
  const downloadedDocumentAfterSigning = await request.get(`${E2E_API_BASE_URL}/api/documents/${savedDocument!.id}/download`, {
    headers: { Cookie: cookieHeader },
  });
  expect(downloadedDocumentAfterSigning.status()).toBe(200);
  expect(Buffer.from(await downloadedDocumentAfterSigning.body()).equals(documentBytes)).toBe(true);
  const duplicateSigning = await request.post(`${E2E_API_BASE_URL}/api/documents/${savedDocument!.id}/signatures`, {
    headers: { Cookie: cookieHeader },
    data: { consentAccepted: true, consentVersion: "v2", confirmName: E2E_USER.name },
  });
  expect(duplicateSigning.status()).toBe(409);
  expect((await request.patch(`${E2E_API_BASE_URL}/api/documents/${savedDocument!.id}/signatures`, {
    headers: { Cookie: cookieHeader }, data: { confirmedName: "Tentativa de edição" },
  })).status()).toBe(405);
  expect((await request.delete(`${E2E_API_BASE_URL}/api/documents/${savedDocument!.id}/signatures`, {
    headers: { Cookie: cookieHeader },
  })).status()).toBe(405);
  const receiptDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: `Baixar / compartilhar comprovante: ${documentFileName}` }).click();
  const receiptDownload = await receiptDownloadPromise;
  const receiptFilePath = await receiptDownload.path();
  expect(receiptFilePath).not.toBeNull();
  const downloadedReceipt = JSON.parse(await readFile(receiptFilePath!, "utf8")) as { receipt: { canonicalPayload: string; receiptSha256: string } };
  expect(downloadedReceipt.receipt).toMatchObject({
    canonicalPayload: signingReceipt.canonicalPayload,
    receiptSha256: signingReceipt.receiptSha256,
  });

  const archiveDocumentResponsePromise = page.waitForResponse((response) =>
    response.url().endsWith(`/api/documents/${savedDocument!.id}/status`) && response.request().method() === "POST");
  await page.getByRole("button", { name: `Arquivar documento: ${documentFileName}` }).click();
  await page.getByRole("button", { name: "Confirmar arquivamento" }).click();
  const archiveDocumentResponse = await archiveDocumentResponsePromise;
  expect(archiveDocumentResponse.status()).toBe(200);
  expect(await archiveDocumentResponse.json()).toMatchObject({ status: "archived" });
  await expect(page.getByText("Documento arquivado. O histórico permanece acessível.")).toBeVisible();
  expect((await request.post(`${E2E_API_BASE_URL}/api/documents/${savedDocument!.id}/signatures`, {
    headers: { Cookie: cookieHeader },
    data: { consentAccepted: true, consentVersion: "v2", confirmName: E2E_USER.name },
  })).status()).toBe(409);
  const archivedSigningRecords = await request.get(`${E2E_API_BASE_URL}/api/documents/${savedDocument!.id}/signatures`, {
    headers: { Cookie: cookieHeader },
  });
  expect(archivedSigningRecords.status()).toBe(200);
  expect((await archivedSigningRecords.json() as { items: unknown[] }).items).toHaveLength(1);
  await page.getByRole("button", { name: "Mostrar documentos arquivados" }).click();
  await expect(page.getByText(documentFileName).first()).toBeVisible();
  const restoreDocumentResponsePromise = page.waitForResponse((response) =>
    response.url().endsWith(`/api/documents/${savedDocument!.id}/status`) && response.request().method() === "POST");
  await page.getByRole("button", { name: `Restaurar documento: ${documentFileName}` }).click();
  const restoreDocumentResponse = await restoreDocumentResponsePromise;
  expect(restoreDocumentResponse.status()).toBe(200);
  expect(await restoreDocumentResponse.json()).toMatchObject({ status: "ready" });
  await expect(page.getByText("Documento restaurado para a lista ativa.")).toBeVisible();

  await openTab(page, "Financeiro");
  await expect(page.getByTestId("finance-entry-form")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Visão geral" })).toBeVisible();
  await expect(page.getByLabel("Diferença prevista dos lançamentos em aberto")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Lançamentos" })).toBeVisible();
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await expect(page.getByTestId("finance-entry-form")).toBeVisible();
  await expect(page.getByLabel("Descrição do lançamento")).toBeFocused();
  await page.getByLabel("Descrição do lançamento").fill("Rascunho financeiro fictício");
  await closeDrawer(page, "finance-entry-dialog");
  await expect(page.getByTestId("finance-entry-form")).toHaveCount(0);
  await page.getByRole("button", { name: "Continuar lançamento" }).click();
  await expect(page.getByLabel("Descrição do lançamento")).toHaveValue("Rascunho financeiro fictício");
  await page.getByLabel("Descrição do lançamento").fill("");
  const readTotalCents = async (label: string) => Number((await page.getByLabel(label).innerText()).replace(/\D/g, ""));
  const initialIncomeCents = await readTotalCents("Total de receitas previstas");
  const initialExpenseCents = await readTotalCents("Total de despesas previstas");
  await page.getByRole("button", { name: "Despesa", exact: true }).click();
  await page.getByLabel("Descrição do lançamento").fill(expenseTitle);
  await page.getByLabel("Valor em reais e centavos").fill("125,50");
  await page.getByLabel("Categoria opcional do lançamento").fill(expenseCategory);
  const dueDates = await page.evaluate(() => {
    const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
    const offset = (days: number) => {
      const value = new Date();
      value.setDate(value.getDate() + days);
      return key(value);
    };
    const yesterday = offset(-1);
    const today = offset(0);
    const future = offset(14);
    return { yesterday: br(yesterday), today: br(today), future: br(future) };
  });
  await page.getByLabel("Data de vencimento (opcional) · DD/MM/AAAA").fill(dueDates.yesterday);
  await page.getByRole("button", { name: "Cadastrar lançamento" }).click();
  await expect(page.getByText("Lançamento salvo.", { exact: true })).toBeVisible();
  const initialExpenseRow = page.getByTestId("financial-entry-row").filter({ hasText: expenseTitle });
  await expect(initialExpenseRow.getByText("Despesa", { exact: true })).toBeVisible();
  await expect(initialExpenseRow.getByText(/^R\$\s*125,50$/)).toBeVisible();
  await expect(page.getByText(/^Vencida em /).first()).toBeVisible();
  await expect.poll(() => readTotalCents("Total de despesas previstas")).toBe(initialExpenseCents + 12_550);

  await page.getByRole("button", { name: `Editar lançamento: ${expenseTitle}` }).click();
  await expect(page.getByLabel("Data de vencimento (opcional) · DD/MM/AAAA")).toHaveValue(dueDates.yesterday);
  await page.getByLabel("Descrição do lançamento").fill(revisedExpenseTitle);
  await page.getByLabel("Valor em reais e centavos").fill("130,00");
  await page.getByLabel("Categoria opcional do lançamento").fill(revisedExpenseCategory);
  await saveEditedFinancialEntry(page);
  await expect(page.getByText("Alterações salvas.")).toBeVisible();
  await expect(page.getByText(revisedExpenseTitle).first()).toBeVisible();
  await expect(page.getByText(`Categoria: ${revisedExpenseCategory}`).first()).toBeVisible();
  await expect.poll(() => readTotalCents("Total de despesas previstas")).toBe(initialExpenseCents + 13_000);

  await page.getByRole("button", { name: `Editar lançamento: ${revisedExpenseTitle}` }).click();
  await page.getByLabel("Descrição do lançamento").fill(`${fixture} — edição local desatualizada`);
  const financialListResponse = await request.get(`${E2E_API_BASE_URL}/api/financial-entries`, { headers: { Cookie: cookieHeader } });
  expect(financialListResponse.status()).toBe(200);
  const financialList = await financialListResponse.json() as { items: Array<{ id: string; description: string; category: string | null; updatedAt: string }> };
  const currentExpense = financialList.items.find((item) => item.description === revisedExpenseTitle);
  expect(currentExpense).toBeDefined();
  expect(currentExpense?.category).toBe(revisedExpenseCategory);
  const concurrentUpdate = await request.patch(`${E2E_API_BASE_URL}/api/financial-entries/${currentExpense!.id}`, {
    headers: { Cookie: cookieHeader },
    data: { description: serverUpdatedExpenseTitle, amountCents: 14_000, expectedUpdatedAt: currentExpense!.updatedAt },
  });
  expect(concurrentUpdate.status()).toBe(200);
  await saveEditedFinancialEntry(page);
  await expect(page.getByText("Esse registro mudou em outra tela. A lista correspondente foi atualizada; confira o estado antes de tentar novamente.")).toBeVisible();
  await expect(page.getByText(serverUpdatedExpenseTitle).first()).toBeVisible();
  await expect(page.getByText(`${fixture} — edição local desatualizada`)).toHaveCount(0);
  await saveEditedFinancialEntry(page);
  await expect(page.getByText("Esse registro mudou em outra tela. A lista correspondente foi atualizada; confira o estado antes de tentar novamente.")).toBeVisible();
  const afterStaleRetryResponse = await request.get(`${E2E_API_BASE_URL}/api/financial-entries`, { headers: { Cookie: cookieHeader } });
  expect(afterStaleRetryResponse.status()).toBe(200);
  const afterStaleRetry = await afterStaleRetryResponse.json() as { items: Array<{ description: string; amountCents: number }> };
  expect(afterStaleRetry.items.find((item) => item.description === serverUpdatedExpenseTitle)?.amountCents).toBe(14_000);
  await page.getByRole("button", { name: "Cancelar edição" }).click();
  await page.getByRole("button", { name: "Descartar rascunho do lançamento" }).click();
  await expect(page.getByTestId("finance-entry-form")).toHaveCount(0);
  await expect.poll(() => readTotalCents("Total de despesas previstas")).toBe(initialExpenseCents + 14_000);

  const incomeTitle = `${fixture} — Honorários com vencimento hoje`;
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await expect(page.getByRole("button", { name: "Receita selecionada", exact: true })).toBeVisible();
  await page.getByLabel("Descrição do lançamento").fill(incomeTitle);
  await page.getByLabel("Valor em reais e centavos").fill("300,00");
  await page.getByLabel("Data de vencimento (opcional) · DD/MM/AAAA").fill("31/02/2026");
  await page.getByRole("button", { name: "Cadastrar lançamento" }).click();
  await expect(page.getByText("Informe uma data válida ou deixe o vencimento em branco.")).toBeVisible();
  await page.getByLabel("Data de vencimento (opcional) · DD/MM/AAAA").fill(dueDates.today);
  await page.getByRole("button", { name: "Cadastrar lançamento" }).click();
  await expect(page.getByText("Lançamento salvo.", { exact: true })).toBeVisible();
  await expect(page.getByText("Vence hoje").first()).toBeVisible();
  await expect.poll(() => readTotalCents("Total de receitas previstas")).toBe(initialIncomeCents + 30_000);

  const maxAmountTitle = `${fixture} — valor máximo exato`;
  const maxAmountCategory = `${fixture} — categoria ajustada`;
  const maxAmountRow = page.getByTestId("financial-entry-row").filter({ hasText: maxAmountTitle });
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await page.getByLabel("Descrição do lançamento").fill(maxAmountTitle);
  await page.getByLabel("Valor em reais e centavos").fill("90071992547409,91");
  await page.getByRole("button", { name: "Cadastrar lançamento" }).click();
  await expect(page.getByText("Lançamento salvo.", { exact: true })).toBeVisible();
  await expect(maxAmountRow.getByText("Receita", { exact: true })).toBeVisible();
  await expect(maxAmountRow.getByText(/^R\$\s*90\.071\.992\.547\.409,91$/)).toBeVisible();
  const maxFinancialListResponse = await request.get(`${E2E_API_BASE_URL}/api/financial-entries`, { headers: { Cookie: cookieHeader } });
  expect(maxFinancialListResponse.status()).toBe(200);
  const maxFinancialList = await maxFinancialListResponse.json() as { items: Array<{ id: string; description: string; amountCents: number; category: string | null; updatedAt: string }> };
  const maxFinancialEntry = maxFinancialList.items.find((item) => item.description === maxAmountTitle);
  expect(maxFinancialEntry?.amountCents).toBe(Number.MAX_SAFE_INTEGER);
  expect(maxFinancialEntry?.category).toBeNull();
  // The API exposes aggregate cents as a safe integer. This entry is valid by itself,
  // but adding earlier income makes the aggregate exceed that contract, so show the
  // explicit unavailable state instead of a rounded total.
  await expect.poll(() => page.getByLabel("Total de receitas previstas").innerText())
    .toBe("—");
  await expect(page.getByText("Não foi possível acessar o escritório agora. Tente novamente.", { exact: true })).toBeVisible();

  const rejectedAmounts = [0, 1.5, Number.MAX_SAFE_INTEGER + 1];
  for (const invalidAmountCents of rejectedAmounts) {
    const invalidAmountResponse = await request.post(`${E2E_API_BASE_URL}/api/financial-entries`, {
      headers: { Cookie: cookieHeader },
      data: { kind: "income", description: `${fixture} — valor rejeitado`, amountCents: invalidAmountCents },
    });
    expect(invalidAmountResponse.status()).toBe(400);
  }

  await page.getByRole("button", { name: `Editar lançamento: ${maxAmountTitle}` }).click();
  await expect(page.getByLabel("Valor em reais e centavos")).toHaveValue("90071992547409,91");
  await page.getByLabel("Categoria opcional do lançamento").fill(maxAmountCategory);
  const maxAmountUpdateResponse = page.waitForResponse((response) =>
    new URL(response.url()).pathname === `/api/financial-entries/${maxFinancialEntry!.id}` && response.request().method() === "PATCH");
  await saveEditedFinancialEntry(page);
  expect((await maxAmountUpdateResponse).status()).toBe(200);
  await expect(page.getByText("Alterações salvas.")).toBeVisible();
  const financialEntryBeforeAuditFailureResponse = await request.get(`${E2E_API_BASE_URL}/api/financial-entries`, { headers: { Cookie: cookieHeader } });
  expect(financialEntryBeforeAuditFailureResponse.status()).toBe(200);
  const financialEntriesBeforeAuditFailure = await financialEntryBeforeAuditFailureResponse.json() as {
    items: Array<{ id: string; description: string; category: string | null; status: string; updatedAt: string }>;
  };
  const entryBeforeAuditFailure = financialEntriesBeforeAuditFailure.items.find((item) => item.description === maxAmountTitle);
  expect(entryBeforeAuditFailure?.status).toBe("planned");
  expect(entryBeforeAuditFailure?.category).toBe(maxAmountCategory);
  expect(entryBeforeAuditFailure).toBeDefined();
  setFinancialAuditFailureTrigger(true);
  try {
    const failedAuditedTransition = await request.post(`${E2E_API_BASE_URL}/api/financial-entries/${entryBeforeAuditFailure!.id}/status`, {
      headers: { Cookie: cookieHeader },
      data: { status: "paid", expectedUpdatedAt: entryBeforeAuditFailure!.updatedAt },
    });
    expect(failedAuditedTransition.status()).toBe(500);
    const financialEntryAfterAuditFailureResponse = await request.get(`${E2E_API_BASE_URL}/api/financial-entries`, { headers: { Cookie: cookieHeader } });
    expect(financialEntryAfterAuditFailureResponse.status()).toBe(200);
    const financialEntriesAfterAuditFailure = await financialEntryAfterAuditFailureResponse.json() as {
      items: Array<{ id: string; status: string; updatedAt: string }>;
    };
    expect(financialEntriesAfterAuditFailure.items.find((item) => item.id === entryBeforeAuditFailure!.id))
      .toMatchObject({ status: "planned", updatedAt: entryBeforeAuditFailure!.updatedAt });
  } finally {
    setFinancialAuditFailureTrigger(false);
  }
  await page.getByRole("button", { name: `Cancelar lançamento: ${maxAmountTitle}` }).click();
  await expect(page.getByText("Cancelar este lançamento previsto? Ele permanecerá no histórico.")).toBeVisible();
  await page.getByRole("button", { name: `Manter lançamento: ${maxAmountTitle}` }).click();
  await expect(page.getByRole("button", { name: `Cancelar lançamento: ${maxAmountTitle}` })).toBeVisible();
  await page.getByRole("button", { name: `Cancelar lançamento: ${maxAmountTitle}` }).click();
  await page.getByRole("button", { name: `Confirmar cancelamento: ${maxAmountTitle}` }).click();
  await expect(maxAmountRow.getByText("Lançamento cancelado.", { exact: true })).toBeVisible();
  await expect.poll(() => readTotalCents("Total de receitas previstas")).toBe(initialIncomeCents + 30_000);

  const futureExpenseTitle = `${fixture} — Despesa futura`;
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await page.getByRole("button", { name: "Despesa", exact: true }).click();
  await page.getByLabel("Descrição do lançamento").fill(futureExpenseTitle);
  await page.getByLabel("Valor em reais e centavos").fill("50,00");
  await page.getByLabel("Data de vencimento (opcional) · DD/MM/AAAA").fill(dueDates.future);
  await page.getByRole("button", { name: "Cadastrar lançamento" }).click();
  await expect(page.getByText("Lançamento salvo.", { exact: true })).toBeVisible();
  await expect(page.getByText(/^Vence em /).first()).toBeVisible();
  await expect.poll(() => readTotalCents("Total de despesas previstas")).toBe(initialExpenseCents + 19_000);

  const paymentResponse = page.waitForResponse((response) => new URL(response.url()).pathname.startsWith("/api/financial-entries/")
    && new URL(response.url()).pathname.endsWith("/status"));
  await page.getByRole("button", { name: `Marcar como pago: ${serverUpdatedExpenseTitle}` }).click();
  await page.getByRole("button", { name: "Confirmar pagamento integral", exact: true }).click();
  const paymentResult = await paymentResponse;
  expect(paymentResult.status(), `Resposta de atualização em ${paymentResult.url()}`).toBe(200);
  const serverUpdatedExpenseRow = page.getByTestId("financial-entry-row").filter({ hasText: serverUpdatedExpenseTitle });
  await expect(serverUpdatedExpenseRow.getByText("Lançamento atualizado.", { exact: true })).toBeVisible();
  await expect(page.getByText("Pago").first()).toBeVisible();
  await expect.poll(() => readTotalCents("Total de despesas previstas")).toBe(initialExpenseCents + 5_000);
  await page.getByRole("button", { name: `Cancelar lançamento: ${futureExpenseTitle}` }).click();
  await page.getByRole("button", { name: `Confirmar cancelamento: ${futureExpenseTitle}` }).click();
  const futureExpenseRow = page.getByTestId("financial-entry-row").filter({ hasText: futureExpenseTitle });
  await expect(futureExpenseRow.getByText("Lançamento cancelado.", { exact: true })).toBeVisible();
  await expect(page.getByText(futureExpenseTitle).first()).toBeVisible();
  await expect(page.getByLabel(`Status do lançamento ${futureExpenseTitle}: Cancelado`)).toBeVisible();
  await expect.poll(() => readTotalCents("Total de despesas previstas")).toBe(initialExpenseCents);
  await expect.poll(() => readTotalCents("Total de receitas previstas")).toBe(initialIncomeCents + 30_000);

  await page.reload();
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
  await openTab(page, "Financeiro");
  await expect(page.getByText(serverUpdatedExpenseTitle).first()).toBeVisible();
  await expect(page.getByText(incomeTitle).first()).toBeVisible();
  await expect(page.getByText(futureExpenseTitle).first()).toBeVisible();
  await expect(page.getByLabel(`Status do lançamento ${futureExpenseTitle}: Cancelado`)).toBeVisible();
  await openTab(page, "Processos");
  await expect(page.getByText(revisedCaseLabel).first()).toBeVisible();
  await expect(revisedCaseRow).toContainText("TJPR");
  await expect(revisedCaseRow).toContainText("RS");
  await openTab(page, "Agenda");
  await expect(page.getByText(revisedAppointmentTitle).first()).toBeVisible();
  await expect(page.getByLabel(`Status do compromisso ${revisedAppointmentTitle}: Cancelado`)).toBeVisible();
  await selectAgendaView(page, "tasks");
  await expect(page.getByText(renamedTaskTitle).first()).toBeVisible();
  await selectAgendaView(page, "calendar");
  await selectAgendaDay(page, revisedTaskSchedule.iso);
  await expect(page.getByText(renamedTaskTitle, { exact: true }).first()).toBeVisible();
  await openTab(page, "Pesquisa");
  await expect(page.getByText(revisedResearchQuery, { exact: true }).first()).toBeVisible();
  await openTab(page, "Agenda");
  await selectAgendaDay(page, revisedTaskSchedule.iso);
  await expect(page.getByText(renamedTaskTitle, { exact: true }).first()).toBeVisible();
  await openTab(page, "Hoje");
  await page.getByRole("textbox", { name: "Buscar clientes, assuntos, processos, tarefas, compromissos ou lançamentos financeiros" }).fill(serverUpdatedExpenseTitle);
  await page.getByRole("button", { name: `Abrir despesa: ${serverUpdatedExpenseTitle}` }).click();
  expectSearchTermNotInUrl(page, serverUpdatedExpenseTitle);
  await expect(page.getByText("Lançamento selecionado em Hoje", { exact: true })).toBeVisible();
  await expect(page.getByText(serverUpdatedExpenseTitle, { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Limpar busca do financeiro" }).click();
  await expect(page.getByText(serverUpdatedExpenseTitle).first()).toBeVisible();

  for (const { tab, id, primaryAnchor } of [
    { tab: "Hoje", id: "today", primaryAnchor: null },
    { tab: "Processos", id: "cases", primaryAnchor: "cases.new-process" },
    { tab: "Agenda", id: "agenda", primaryAnchor: "agenda.new-entry" },
    { tab: "Financeiro", id: "finance", primaryAnchor: "finance.new-entry" },
    { tab: "Pesquisa", id: "research", primaryAnchor: "research.open-source" },
    { tab: "Arquivos", id: "files", primaryAnchor: "files.add-document" },
  ]) {
    await openTab(page, tab);
    await expectSelectedNavigation(page, tab);
    if (tab === "Processos") {
      await page.getByTestId("process-collection-courtCases").click();
      await expect(page.getByTestId("process-collection-courtCases")).toHaveAttribute("aria-selected", "true");
    }
    if (tab === "Arquivos") {
      const closeDocumentForm = page.getByTestId("documents-source-form-close-button");
      if (await closeDocumentForm.isVisible().catch(() => false)) await closeDocumentForm.click();
    }
    if (primaryAnchor) {
      const button = page.getByTestId(`tour-anchor-${primaryAnchor}`).getByRole("button");
      const officialSourceAction = primaryAnchor === "research.open-source";
      await expect(button).toBeVisible();
      await expect(button).toHaveCSS("background-color", officialSourceAction ? "rgb(217, 151, 38)" : "rgb(111, 42, 56)");
      await expect(button).toHaveCSS("border-color", officialSourceAction ? "rgb(113, 73, 31)" : "rgb(111, 42, 56)");
    }
    const primaryAction = primaryAnchor ? page.getByTestId(`tour-anchor-${primaryAnchor}`).getByRole("button") : undefined;
    await captureAtViewport(page, testInfo, `workspace-${id}-desktop`, 1440, 900, primaryAction);
    await captureAtViewport(page, testInfo, `workspace-${id}-mobile`, 375, 812, primaryAction);
    if (tab === "Processos") {
      const caseDetails = page.getByRole("button", { name: `Abrir ficha do processo: ${revisedCaseLabel}` });
      const caseHeading = page.getByRole("heading", { name: revisedCaseLabel, exact: true });
      const caseHeadingBounds = await caseHeading.boundingBox();
      expect(caseHeadingBounds).not.toBeNull();
      expect(caseHeadingBounds!.height).toBeLessThanOrEqual(58);
      const caseDetailsBounds = await caseDetails.boundingBox();
      const caseActions = caseDetails.locator("xpath=..");
      const editActionBounds = await caseActions.getByRole("button", { name: `Editar processo: ${revisedCaseLabel}` }).boundingBox();
      expect(caseDetailsBounds).not.toBeNull();
      expect(editActionBounds).not.toBeNull();
      expect(editActionBounds!.y).toBeGreaterThanOrEqual(caseDetailsBounds!.y + caseDetailsBounds!.height - 1);
    }
  }

  await openTab(page, "Processos");
  for (const collection of [
    { id: "matters" as const, action: "Novo assunto" },
    { id: "clients" as const, action: "Novo cliente" },
  ]) {
    await page.getByTestId(`process-collection-${collection.id}`).click();
    await expect(page.getByTestId(`process-collection-${collection.id}`)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { name: "Processos, assuntos e clientes", exact: true })).toBeVisible();
    const action = page.getByRole("button", { name: collection.action, exact: true });
    await expect(action).toBeVisible();
    await expect(action).toHaveCSS("background-color", "rgb(111, 42, 56)");
    await expect(action).toHaveCSS("border-color", "rgb(111, 42, 56)");
    await captureAtViewport(page, testInfo, `workspace-${collection.id}-desktop`, 1440, 900, action);
    await captureAtViewport(page, testInfo, `workspace-${collection.id}-mobile`, 375, 812, action);
  }
  await page.getByTestId("process-collection-courtCases").click();

  await page.setViewportSize({ width: 1440, height: 900 });
  await openTab(page, "Conta");
  await expect(page.getByRole("heading", { name: "Segurança da conta" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Exportar dados do escritório" })).toBeVisible();
  const exportSessionResponse = await request.get(`${E2E_API_BASE_URL}/api/session`, { headers: { Cookie: cookieHeader } });
  expect(exportSessionResponse.status()).toBe(200);
  const exportSession = await exportSessionResponse.json() as { user: { id: string }; tenant: { id: string } };
  seedRateLimitBucket(exportSession.tenant.id, exportSession.user.id, "data-export", 3, 60 * 60);
  try {
    const blockedExport = await request.post(`${E2E_API_BASE_URL}/api/data-export`, {
      headers: { Cookie: cookieHeader },
      data: { acknowledgeSensitiveData: true, formatVersion: 1 },
    });
    expect(blockedExport.status()).toBe(429);
    expect(Number(blockedExport.headers()["retry-after"])).toBeGreaterThan(0);
  } finally {
    clearRateLimitBucket(exportSession.tenant.id, exportSession.user.id, "data-export");
  }
  await page.getByRole("button", { name: "Preparar exportação" }).click();
  const exportResponsePromise = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/data-export");
  const exportDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar arquivo JSON" }).click();
  const [exportResponse, exportDownload] = await Promise.all([exportResponsePromise, exportDownloadPromise]);
  expect(exportResponse.status()).toBe(200);
  expect(exportResponse.headers()).toMatchObject({
    "cache-control": "no-store",
    "content-security-policy": "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    "content-disposition": 'attachment; filename="marcia-office-export-v1.json"',
    "content-type": "application/json; charset=utf-8",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
  });
  expect(exportDownload.suggestedFilename()).toMatch(/^marcia-escritorio-dados-\d{4}-\d{2}-\d{2}\.json$/);
  const exportPath = await exportDownload.path();
  expect(exportPath).not.toBeNull();
  const exportJson = await readFile(exportPath!, "utf8");
  const exported = JSON.parse(exportJson) as {
    format: string;
    formatVersion: number;
    counts: { totalRows: number };
    collections: {
      clients: Array<{ display_name: string }>;
      documents: Array<Record<string, unknown>>;
      documentBackupRecoveryEvents: Array<Record<string, unknown>>;
      financialEntries: Array<{ description: string }>;
    };
    restore: string;
  };
  expect(exported).toMatchObject({ format: "marcia.office-data-export", formatVersion: 1 });
  expect(exportJson).not.toContain("fake-google-client-secret-e2e-only");
  expect(exportJson).not.toContain("fake-picker-key-e2e-only");
  expect(exported.counts.totalRows).toBeGreaterThan(0);
  expect(exported.collections.clients.some((client) => client.display_name === revisedClientName)).toBe(true);
  expect(exported.collections.documents.some((item) => item.file_name === documentFileName)).toBe(true);
  expect(exported.collections.documents[0]).not.toHaveProperty("object_key");
  expect(exported.collections.documents[0]).not.toHaveProperty("encryption_iv");
  expect(exported.collections.documentBackupRecoveryEvents.length).toBeGreaterThan(0);
  expect(exported.collections.documentBackupRecoveryEvents[0]).not.toHaveProperty("backup_object_key");
  expect(exported.collections.documentBackupRecoveryEvents[0]).not.toHaveProperty("ciphertext_sha256");
  expect(exported.collections.financialEntries.some((entry) => entry.description === serverUpdatedExpenseTitle)).toBe(true);
  expect(exported.restore).toContain("ainda não há rotina para restaurá-lo");
  await expect(page.getByText(/Arquivo exportado\./)).toBeVisible();
  await page.getByRole("button", { name: "Voltar ao escritório" }).click();

  seedSyntheticOversizedExportNotes(exportSession.tenant.id, notedCase!.id, exportSession.user.id, 600);
  try {
    const oversizedExport = await request.post(`${E2E_API_BASE_URL}/api/data-export`, {
      headers: { Cookie: cookieHeader },
      data: { acknowledgeSensitiveData: true, formatVersion: 1 },
    });
    expect(oversizedExport.status()).toBe(413);
    expect(await oversizedExport.json()).toMatchObject({ error: "export_too_large" });
  } finally {
    clearSyntheticOversizedExportNotes(exportSession.tenant.id);
  }
  setSyntheticUserSessionAge(exportSession.user.id, "2000-01-01T00:00:00.000Z");
  const staleSessionExport = await request.post(`${E2E_API_BASE_URL}/api/data-export`, {
    headers: { Cookie: cookieHeader },
    data: { acknowledgeSensitiveData: true, formatVersion: 1 },
  });
  expect(staleSessionExport.status()).toBe(403);
  expect(await staleSessionExport.json()).toMatchObject({ error: "recent_login_required" });
  await signOutFromActiveTab(page);
  await expect(page.getByRole("heading", { name: "Acesse o escritório" })).toBeVisible();
  await signIn(page);
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
  cookieHeader = await apiCookieHeader(page);

  deleteE2eR2Object("marcia-private-documents-local", primaryObjectKey);
  await replaceE2eR2Object(
    "marcia-private-documents-backup-local",
    backupCopy.backup_object_key,
    Buffer.from("copia-de-backup-sintetica-adulterada", "utf8"),
  );
  const corruptBackupDownload = await request.get(`${E2E_API_BASE_URL}/api/documents/${savedDocument!.id}/download`, {
    headers: { Cookie: cookieHeader },
  });
  expect(corruptBackupDownload.status()).toBe(503);
  const corruptBackupError = await corruptBackupDownload.json() as { error: string };
  expect(corruptBackupError).toEqual({ error: "document_object_unavailable" });
  const corruptBackupAttempt = queryE2eD1(`SELECT primary_failure, backup_outcome, primary_repaired
    FROM document_backup_recovery_events
    WHERE tenant_id = '${savedDocument!.tenantId}' AND document_id = '${savedDocument!.id}'
      AND backup_outcome = 'backup_metadata_mismatch'`);
  expect(corruptBackupAttempt).toEqual([{
    primary_failure: "primary_missing",
    backup_outcome: "backup_metadata_mismatch",
    primary_repaired: 0,
  }]);

  deleteE2eR2Object("marcia-private-documents-backup-local", backupCopy.backup_object_key);
  const missingBackupDownload = await request.get(`${E2E_API_BASE_URL}/api/documents/${savedDocument!.id}/download`, {
    headers: { Cookie: cookieHeader },
  });
  expect(missingBackupDownload.status()).toBe(503);
  expect(await missingBackupDownload.json()).toEqual({ error: "document_object_unavailable" });
  const missingBackupAttempt = queryE2eD1(`SELECT primary_failure, backup_outcome, primary_repaired
    FROM document_backup_recovery_events
    WHERE tenant_id = '${savedDocument!.tenantId}' AND document_id = '${savedDocument!.id}'
      AND backup_outcome = 'backup_object_missing'`);
  expect(missingBackupAttempt).toEqual([{
    primary_failure: "primary_missing",
    backup_outcome: "backup_object_missing",
    primary_repaired: 0,
  }]);

  const additionalCourtLookups = [
    {
      courtName: "Tribunal de Justiça de Santa Catarina", jurisdiction: "SC", label: `${fixture} — TJSC lookup`,
      links: [
        { label: "Abrir consulta pública TJSC · 1º grau", url: "https://eprocwebcon.tjsc.jus.br/consulta1g/externo_controlador.php?acao=processo_consulta_publica" },
        { label: "Abrir consulta pública TJSC · 2º grau", url: "https://eprocwebcon.tjsc.jus.br/consulta2g/externo_controlador.php?acao=processo_consulta_publica" },
      ],
    },
    {
      courtName: "Tribunal de Justiça do Rio Grande do Sul", jurisdiction: "RS", label: `${fixture} — TJRS lookup`,
      links: [{ label: "Abrir consulta pública TJRS", url: "https://www.tjrs.jus.br/novo/processos-e-servicos/consultas-processuais/acompanhamento-processual/" }],
    },
    {
      courtName: "Tribunal Regional Federal da 4ª Região", jurisdiction: "TRF4", label: `${fixture} — TRF4 lookup`,
      links: [{ label: "Abrir consulta pública TRF4/JF4", url: "https://www.trf4.jus.br/trf4/controlador.php?acao=principal" }],
    },
  ];
  for (const courtCase of additionalCourtLookups) {
    const created = await request.post(`${E2E_API_BASE_URL}/api/court-cases`, {
      headers: { Cookie: cookieHeader },
      data: { matterId: null, courtName: courtCase.courtName, jurisdiction: courtCase.jurisdiction, caseNumber: null, label: courtCase.label },
    });
    expect(created.status()).toBe(201);
  }
  await page.reload();
  await expect(page.getByTestId("workspace-session-bar").first()).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
  await openTab(page, "Processos");
  const lookupScopePicker = page.getByTestId("court-case-scope-picker-trigger").filter({ visible: true }).last();
  await lookupScopePicker.click();
  const lookupAllOfficeOption = page.getByTestId("court-case-scope-picker-option-3");
  await expect(lookupAllOfficeOption).toHaveAccessibleName("Todos do escritório");
  const allOfficeLookupsResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/court-cases" && url.searchParams.get("scope") === "all";
  });
  await lookupAllOfficeOption.click();
  expect((await allOfficeLookupsResponse).status()).toBe(200);
  const officialPortalIntercepts = [
    "https://eprocwebcon.tjsc.jus.br/**",
    "https://eproc1g.tjsc.jus.br/**",
    "https://eproc2g.tjsc.jus.br/**",
    "https://www.tjrs.jus.br/**",
    "https://www.trf4.jus.br/**",
    "https://www.cnj.jus.br/**",
  ];
  for (const pattern of officialPortalIntercepts) {
    await page.context().route(pattern, (route) => route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><meta charset=\"utf-8\"><title>Portal oficial E2E fixture</title>",
    }));
  }
  try {
    for (const courtCase of additionalCourtLookups) {
      await page.getByRole("button", { name: `Abrir ficha do processo: ${courtCase.label}` }).click();
      await expect(page.getByRole("heading", { name: courtCase.label })).toBeVisible();
      for (const link of courtCase.links) {
        const lookupButton = page.getByRole("button", { name: `${link.label}: ${courtCase.label}` });
        await expect(lookupButton).toBeVisible();
        // React Native Web opens external URLs with window.open(..., "noopener").
        // Listen at the context level because no-opener pages are not page popups.
        // Tribunal traffic is intercepted above, so this verifies the destination
        // without contacting production portals.
        const portalPagePromise = page.context().waitForEvent("page");
        await lookupButton.click();
        const portalPage = await portalPagePromise;
        await expect.poll(() => portalPage.url()).toBe(link.url);
        await expect(portalPage).toHaveTitle("Portal oficial E2E fixture");
        await portalPage.close();
        await expect(page.getByRole("heading", { name: courtCase.label })).toBeVisible();
      }
      await page.getByRole("button", { name: "Voltar para processos" }).click();
    }
    const tjrsLabel = additionalCourtLookups[1]!.label;
    await page.getByRole("button", { name: `Abrir ficha do processo: ${tjrsLabel}` }).click();
    await page.getByRole("button", { name: `Como receber alertas deste tribunal: ${tjrsLabel}` }).click();
    const tjrsAlertGuide = page.getByTestId("official-alerts-guide");
    await expect(tjrsAlertGuide.getByText(/TJRS Push é gratuito e envia por e-mail movimentações do dia anterior/)).toBeVisible();
    for (const tjrsLink of [
      { label: "Abrir TJRS Push (serviço de e-mail)", url: "https://www.tjrs.jus.br/proc/sistema_push/" },
      { label: "Ler FAQ oficial do TJRS Push", url: "https://www.tjrs.jus.br/proc/sistema_push/faq.php" },
    ]) {
      const officialGuidePagePromise = page.context().waitForEvent("page");
      await tjrsAlertGuide.getByRole("button", { name: tjrsLink.label }).click();
      const officialGuidePage = await officialGuidePagePromise;
      await expect.poll(() => officialGuidePage.url()).toBe(tjrsLink.url);
      await expect(officialGuidePage).toHaveTitle("Portal oficial E2E fixture");
      await officialGuidePage.close();
      await expect(tjrsAlertGuide).toBeVisible();
    }
    await page.getByRole("button", { name: `Fechar instruções de alertas oficiais: ${tjrsLabel}` }).click();
    await page.getByRole("button", { name: "Voltar para processos" }).click();
  } finally {
    for (const pattern of officialPortalIntercepts) await page.context().unroute(pattern);
  }

  await verifyTenantIsolation(page, request);
  await signOutFromActiveTab(page);
  await expect(page.getByRole("heading", { name: "Acesse o escritório" })).toBeVisible();
});

async function verifyTenantIsolation(page: Page, request: APIRequestContext) {
  const apiBase = `${E2E_API_BASE_URL}`;
  const ownerCookies = await page.context().cookies(apiBase);
  const ownerCookie = ownerCookies.map(({ name, value }) => `${name}=${value}`).join("; ");
  const ownerSessionResponse = await request.get(`${apiBase}/api/session`, { headers: { Cookie: ownerCookie } });
  expect(ownerSessionResponse.status()).toBe(200);
  const ownerSession = await ownerSessionResponse.json() as { user: { id: string }; tenant: { id: string } };
  const ownerScreenResponse = await request.get(`${apiBase}/api/onboarding/office-screens-v1`, { headers: { Cookie: ownerCookie } });
  expect(ownerScreenResponse.status()).toBe(200);
  const ownerScreenProgress = await ownerScreenResponse.json() as { seenScreenIds: string[] };

  const collectionPaths = [
    "/api/clients", "/api/matters", "/api/court-cases", "/api/tasks", "/api/appointments",
    "/api/financial-entries", "/api/legal-researches", "/api/social-drafts", "/api/documents",
  ];
  const ownerItems = new Map<string, Array<Record<string, unknown>>>();
  for (const path of collectionPaths) {
    const response = await request.get(`${apiBase}${path}`, { headers: { Cookie: ownerCookie } });
    expect(response.status(), `Escritório principal deveria ler ${path}`).toBe(200);
    const payload = await response.json() as { items: Array<Record<string, unknown>> };
    expect(payload.items.length, `Fixture do escritório principal para ${path}`).toBeGreaterThan(0);
    ownerItems.set(path, payload.items);
  }

  const ownerClient = ownerItems.get("/api/clients")![0]! as { id: string; updatedAt: string };
  const ownerMatter = ownerItems.get("/api/matters")![0]! as { id: string; title: string; updatedAt: string };
  const ownerCase = ownerItems.get("/api/court-cases")![0]! as { id: string; updatedAt: string };
  const ownerTask = ownerItems.get("/api/tasks")![0]! as { id: string; updatedAt: string };
  const ownerAppointment = ownerItems.get("/api/appointments")![0]! as { id: string; updatedAt: string };
  const ownerFinancialEntry = ownerItems.get("/api/financial-entries")![0]! as { id: string; updatedAt: string };
  const ownerResearch = ownerItems.get("/api/legal-researches")![0]! as { id: string; query: string; courtId: "TJPR" | "TJSC" | "TJRS" | "TRF4" | "STJ" | "STF"; updatedAt: string };
  const ownerSocialDraft = ownerItems.get("/api/social-drafts")![0]! as { id: string; platform: "instagram" | "facebook" | "tiktok"; topic: string; content: string; updatedAt: string };
  const ownerDocument = ownerItems.get("/api/documents")![0]! as { id: string };

  const importPdf = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n", "utf8");
  const ownerDocumentsBeforeLimit = ownerItems.get("/api/documents")!;
  seedRateLimitBucket(ownerSession.tenant.id, ownerSession.user.id, "document-import", 19, 60 * 60);
  const importAttempts = await Promise.all(["a", "b"].map((suffix) => request.post(`${apiBase}/api/documents`, {
    headers: { Cookie: ownerCookie },
    multipart: { file: { name: `recibo-cota-${suffix}.pdf`, mimeType: "application/pdf", buffer: importPdf } },
  })));
  expect(importAttempts.map((response) => response.status()).sort()).toEqual([201, 429]);
  const rateLimitedOwnerUpload = importAttempts.find((response) => response.status() === 429)!;
  expect(Number(rateLimitedOwnerUpload.headers()["retry-after"])).toBeGreaterThan(0);
  expect(await rateLimitedOwnerUpload.json()).toMatchObject({ error: "rate_limited" });
  const successfulOwnerUpload = importAttempts.find((response) => response.status() === 201)!;
  const createdOwnerDocument = (await successfulOwnerUpload.json() as { item: { id: string; updatedAt: string } }).item;
  const archiveOwnerUpload = await request.post(`${apiBase}/api/documents/${createdOwnerDocument.id}/status`, {
    headers: { Cookie: ownerCookie }, data: { status: "archived", expectedUpdatedAt: createdOwnerDocument.updatedAt },
  });
  expect(archiveOwnerUpload.status()).toBe(200);
  const ownerDocumentsAfterLimit = await request.get(`${apiBase}/api/documents`, { headers: { Cookie: ownerCookie } });
  expect(ownerDocumentsAfterLimit.status()).toBe(200);
  expect((await ownerDocumentsAfterLimit.json() as { items: unknown[] }).items).toHaveLength(ownerDocumentsBeforeLimit.length);
  clearRateLimitBucket(ownerSession.tenant.id, ownerSession.user.id, "document-import");

  await openTab(page, "Hoje");
  const ownerSearch = page.getByRole("textbox", { name: "Buscar clientes, assuntos, processos, tarefas, compromissos ou lançamentos financeiros" });
  await ownerSearch.fill(ownerMatter.title);
  await signOutFromActiveTab(page);
  await expect(page.getByRole("heading", { name: "Acesse o escritório" })).toBeVisible();
  await signIn(page, isolationUser.email, isolationUser.password);
  await expect.poll(async () => {
    const currentCookies = await page.context().cookies(apiBase);
    const currentCookie = currentCookies.map(({ name, value }) => `${name}=${value}`).join("; ");
    return (await request.get(`${apiBase}/api/session`, { headers: { Cookie: currentCookie } })).status();
  }, { timeout: 15_000 }).toBe(200);
  await expect(page.getByRole("heading", { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible();
  await openTab(page, "Hoje");
  await expect(page.getByRole("textbox", { name: "Buscar clientes, assuntos, processos, tarefas, compromissos ou lançamentos financeiros" })).toHaveValue("");

  const isolationCookies = await page.context().cookies(apiBase);
  const isolationCookie = isolationCookies.map(({ name, value }) => `${name}=${value}`).join("; ");
  const isolationSessionResponse = await request.get(`${apiBase}/api/session`, { headers: { Cookie: isolationCookie } });
  expect(isolationSessionResponse.status()).toBe(200);
  const isolationSession = await isolationSessionResponse.json() as { user: { id: string }; tenant: { id: string } };
  expect(isolationSession.tenant.id).not.toBe(ownerSession.tenant.id);
  setSyntheticTenantMembershipRole(isolationSession.tenant.id, isolationSession.user.id, "member");
  try {
    const memberExport = await request.post(`${apiBase}/api/data-export`, {
      headers: { Cookie: isolationCookie },
      data: { acknowledgeSensitiveData: true, formatVersion: 1 },
    });
    expect(memberExport.status()).toBe(403);
    expect(await memberExport.json()).toMatchObject({ error: "owner_required" });
  } finally {
    setSyntheticTenantMembershipRole(isolationSession.tenant.id, isolationSession.user.id, "owner");
    clearRateLimitBucket(isolationSession.tenant.id, isolationSession.user.id, "data-export");
  }
  try {
    const isolatedOfficeExport = await request.post(`${apiBase}/api/data-export`, {
      headers: { Cookie: isolationCookie },
      data: { acknowledgeSensitiveData: true, formatVersion: 1 },
    });
    expect(isolatedOfficeExport.status()).toBe(200);
    const isolatedPayload = await isolatedOfficeExport.json() as {
      collections: { clients: Array<{ display_name: string }>; matters: Array<{ title: string }> };
    };
    expect(isolatedPayload.collections.clients).toHaveLength(0);
    expect(isolatedPayload.collections.matters).toHaveLength(0);
    expect(JSON.stringify(isolatedPayload)).not.toContain("Cliente fictício");
  } finally {
    clearRateLimitBucket(isolationSession.tenant.id, isolationSession.user.id, "data-export");
  }
  let isolationProgress = await readGuidedTourProgress(page, request);
  if (isolationProgress.status === "not_started") {
    await expect.poll(async () => (await readGuidedTourProgress(page, request)).status, { timeout: 15_000 }).toBe("in_progress");
    isolationProgress = await readGuidedTourProgress(page, request);
  } else if (isolationProgress.status === "skipped" || isolationProgress.status === "completed") {
    await openTab(page, "Hoje");
    await reopenTourFromHelp(page);
    await expect(page.getByTestId("guided-tour-card").getByText("ETAPA 1 DE 6", { exact: true })).toBeVisible();
    isolationProgress = await readGuidedTourProgress(page, request);
  }
  expect(isolationProgress).toMatchObject({ tourId: "office_basics_v1", status: "in_progress", stepIndex: 0 });
  await expect(page.getByTestId("guided-tour-card").getByText("ETAPA 1 DE 6", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pular tour" }).click();
  await expect(page.getByTestId("guided-tour-card")).toHaveCount(0);

  const isolationScreensBeforeCases = await readGuidedTourScreens(page, request);
  await openTab(page, "Processos");
  if (isolationScreensBeforeCases.seenScreenIds.includes("cases")) {
    await expect(page.getByTestId("guided-screen-card")).toHaveCount(0);
  } else {
    await expect(page.getByTestId("guided-screen-card")).toBeVisible();
    await expect(page.getByTestId("guided-screen-card").getByRole("heading", { name: "Processos" })).toBeVisible();
    await page.getByRole("button", { name: "Fechar guia", exact: true }).click();
  }
  const isolatedMattersTab = page.getByTestId("process-collection-matters");
  await isolatedMattersTab.click();
  await expect(isolatedMattersTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Sem assuntos" })).toBeVisible();
  const isolatedCasesTab = page.getByTestId("process-collection-courtCases");
  await isolatedCasesTab.click();
  await expect(isolatedCasesTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Sem processos" })).toBeVisible();
  let isolationScreenProgress = await readGuidedTourScreens(page, request);
  await expect.poll(async () => {
    isolationScreenProgress = await readGuidedTourScreens(page, request);
    return isolationScreenProgress.seenScreenIds;
  }).toEqual(expect.arrayContaining(["cases", "today"]));
  expect(isolationScreenProgress.seenScreenIds).toEqual(expect.arrayContaining(["cases", "today"]));
  expect(ownerScreenProgress.seenScreenIds).toContain("finance");
  if (!isolationScreensBeforeCases.seenScreenIds.includes("finance")) {
    expect(isolationScreenProgress.seenScreenIds).not.toContain("finance");
  }

  for (const path of collectionPaths) {
    const response = await request.get(`${apiBase}${path}`, { headers: { Cookie: isolationCookie } });
    expect(response.status(), `Segundo escritório deveria ler ${path}`).toBe(200);
    const payload = await response.json() as { items: Array<Record<string, unknown>> };
    expect(payload.items, `Dados de ${path} não podem atravessar tenants`).toHaveLength(0);
  }

  const foreignReads = [
    request.get(`${apiBase}/api/court-cases/${ownerCase.id}/notes`, { headers: { Cookie: isolationCookie } }),
    request.get(`${apiBase}/api/court-cases/${ownerCase.id}/publications`, { headers: { Cookie: isolationCookie } }),
    request.get(`${apiBase}/api/documents/${ownerDocument.id}/download`, { headers: { Cookie: isolationCookie } }),
    request.get(`${apiBase}/api/documents/${ownerDocument.id}/signatures`, { headers: { Cookie: isolationCookie } }),
  ];
  for (const foreignRead of await Promise.all(foreignReads)) expect(foreignRead.status()).toBe(404);

  const foreignWrites = [
    request.patch(`${apiBase}/api/clients/${ownerClient.id}`, {
      headers: { Cookie: isolationCookie }, data: { displayName: "Edição cruzada bloqueada", expectedUpdatedAt: ownerClient.updatedAt },
    }),
    request.patch(`${apiBase}/api/matters/${ownerMatter.id}`, {
      headers: { Cookie: isolationCookie }, data: { title: "Edição cruzada bloqueada", expectedUpdatedAt: ownerMatter.updatedAt },
    }),
    request.patch(`${apiBase}/api/court-cases/${ownerCase.id}`, {
      headers: { Cookie: isolationCookie }, data: { label: "Edição cruzada bloqueada", expectedUpdatedAt: ownerCase.updatedAt },
    }),
    request.patch(`${apiBase}/api/tasks/${ownerTask.id}`, {
      headers: { Cookie: isolationCookie }, data: { title: "Edição cruzada bloqueada", expectedUpdatedAt: ownerTask.updatedAt },
    }),
    request.patch(`${apiBase}/api/appointments/${ownerAppointment.id}`, {
      headers: { Cookie: isolationCookie }, data: { title: "Edição cruzada bloqueada", expectedUpdatedAt: ownerAppointment.updatedAt },
    }),
    request.patch(`${apiBase}/api/financial-entries/${ownerFinancialEntry.id}`, {
      headers: { Cookie: isolationCookie }, data: { description: "Edição cruzada bloqueada", expectedUpdatedAt: ownerFinancialEntry.updatedAt },
    }),
    request.patch(`${apiBase}/api/legal-researches/${ownerResearch.id}`, {
      headers: { Cookie: isolationCookie }, data: { query: ownerResearch.query, courtId: ownerResearch.courtId, expectedUpdatedAt: ownerResearch.updatedAt },
    }),
    request.post(`${apiBase}/api/legal-researches/${ownerResearch.id}/status`, {
      headers: { Cookie: isolationCookie }, data: { status: "archived", expectedUpdatedAt: ownerResearch.updatedAt },
    }),
    request.patch(`${apiBase}/api/social-drafts/${ownerSocialDraft.id}`, {
      headers: { Cookie: isolationCookie }, data: { platform: ownerSocialDraft.platform, topic: ownerSocialDraft.topic, content: ownerSocialDraft.content, expectedUpdatedAt: ownerSocialDraft.updatedAt },
    }),
    request.post(`${apiBase}/api/clients/${ownerClient.id}/status`, {
      headers: { Cookie: isolationCookie }, data: { status: "archived", expectedUpdatedAt: ownerClient.updatedAt },
    }),
    request.post(`${apiBase}/api/matters/${ownerMatter.id}/archive`, {
      headers: { Cookie: isolationCookie }, data: { expectedUpdatedAt: ownerMatter.updatedAt },
    }),
    request.post(`${apiBase}/api/court-cases/${ownerCase.id}/archive`, {
      headers: { Cookie: isolationCookie }, data: { expectedUpdatedAt: ownerCase.updatedAt },
    }),
    request.post(`${apiBase}/api/tasks/${ownerTask.id}/status`, {
      headers: { Cookie: isolationCookie }, data: { status: "done", expectedUpdatedAt: ownerTask.updatedAt },
    }),
    request.post(`${apiBase}/api/appointments/${ownerAppointment.id}/cancel`, {
      headers: { Cookie: isolationCookie }, data: { expectedUpdatedAt: ownerAppointment.updatedAt },
    }),
    request.post(`${apiBase}/api/financial-entries/${ownerFinancialEntry.id}/cancel`, {
      headers: { Cookie: isolationCookie }, data: { expectedUpdatedAt: ownerFinancialEntry.updatedAt },
    }),
    request.post(`${apiBase}/api/tasks`, {
      headers: { Cookie: isolationCookie }, data: { title: "Vínculo entre escritórios bloqueado", matterId: ownerMatter.id },
    }),
    request.post(`${apiBase}/api/court-cases/${ownerCase.id}/notes`, {
      headers: { Cookie: isolationCookie }, data: { body: "Nota cruzada bloqueada." },
    }),
  ];
  for (const foreignWrite of await Promise.all(foreignWrites)) expect(foreignWrite.status()).toBe(404);

  const forgedTenantResearch = await request.post(`${apiBase}/api/legal-researches`, {
    headers: { Cookie: isolationCookie }, data: { query: "Tentativa de consulta no tenant alheio", courtId: "TRF4", tenantId: ownerSession.tenant.id },
  });
  expect(forgedTenantResearch.status()).toBe(400);

  const isolationUpload = await request.post(`${apiBase}/api/documents`, {
    headers: { Cookie: isolationCookie },
    multipart: { file: { name: "importacao-outro-escritorio.pdf", mimeType: "application/pdf", buffer: importPdf } },
  });
  expect(isolationUpload.status(), "a cota de importação do tenant owner não deve bloquear outro escritório").toBe(201);
  const isolationDocument = (await isolationUpload.json() as { item: { id: string; updatedAt: string } }).item;
  const archiveIsolationUpload = await request.post(`${apiBase}/api/documents/${isolationDocument.id}/status`, {
    headers: { Cookie: isolationCookie }, data: { status: "archived", expectedUpdatedAt: isolationDocument.updatedAt },
  });
  expect(archiveIsolationUpload.status()).toBe(200);
  const isolationDocumentsAfterArchive = await request.get(`${apiBase}/api/documents`, { headers: { Cookie: isolationCookie } });
  expect(isolationDocumentsAfterArchive.status()).toBe(200);
  expect((await isolationDocumentsAfterArchive.json() as { items: unknown[] }).items).toHaveLength(0);
}
