import { expect, test, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  E2E_API_BASE_URL,
  E2E_SETUP_TOKEN,
  E2E_USER,
  E2E_WEB_BASE_URL,
} from "./constants";

type CapturedAuthRequest = {
  path: "/api/auth/get-session" | "/api/auth/sign-in/email";
  method: string;
  stage: string;
  startedAtMs: number;
  initiator: {
    type: string;
    frames: Array<{ functionName: string; source: string; lineNumber: number; columnNumber: number }>;
  };
  status?: number;
  failed?: { errorText: string; canceled: boolean; blockedReason?: string };
};

type SessionDiagnosticPageError = {
  stage: string;
  pathname: string;
  message: string;
  stack: string;
  sessionRequests: Array<{ stage: string; method: string; status?: number; canceled: boolean }>;
  preHydrationTree?: unknown;
  clientTree?: unknown;
};

declare global {
  interface Window { __marciaAuthPreHydrationTree?: unknown; }
}

function safeSource(rawUrl: string) {
  try {
    return new URL(rawUrl).pathname;
  } catch {
    return rawUrl ? "inline-script" : "unknown";
  }
}

function deferred() {
  let release = () => {};
  const promise = new Promise<void>((resolvePromise) => { release = resolvePromise; });
  return { promise, release };
}

async function ensureSyntheticOwner(request: APIRequestContext) {
  const setup = await request.post(E2E_API_BASE_URL + "/api/setup/owner", {
    headers: {
      Origin: E2E_WEB_BASE_URL,
      "Sec-Fetch-Site": "same-origin",
      "CF-Connecting-IP": "203.0.113.46",
    },
    data: {
      name: E2E_USER.name,
      email: E2E_USER.email,
      password: E2E_USER.password,
      setupToken: E2E_SETUP_TOKEN,
    },
  });
  expect([200, 409]).toContain(setup.status());
}

async function startAuthCapture(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  const startedAt = Date.now();
  let stage = "direct-login-no-session";
  const requests: CapturedAuthRequest[] = [];
  const byRequestId = new Map<string, CapturedAuthRequest>();

  cdp.on("Network.requestWillBeSent", (event) => {
    const url = new URL(event.request.url);
    if (url.origin !== E2E_API_BASE_URL
      || (url.pathname !== "/api/auth/get-session" && url.pathname !== "/api/auth/sign-in/email")) return;
    const callFrames = event.initiator.stack?.callFrames ?? [];
    const captured: CapturedAuthRequest = {
      path: url.pathname as CapturedAuthRequest["path"],
      method: event.request.method,
      stage,
      startedAtMs: Math.max(0, Date.now() - startedAt),
      initiator: {
        type: event.initiator.type,
        frames: callFrames.slice(0, 5).map((frame) => ({
          functionName: frame.functionName || "(anonymous)",
          source: safeSource(frame.url),
          lineNumber: frame.lineNumber,
          columnNumber: frame.columnNumber,
        })),
      },
    };
    requests.push(captured);
    byRequestId.set(event.requestId, captured);
  });
  cdp.on("Network.responseReceived", (event) => {
    const captured = byRequestId.get(event.requestId);
    if (captured) captured.status = event.response.status;
  });
  cdp.on("Network.loadingFailed", (event) => {
    const captured = byRequestId.get(event.requestId);
    if (captured) {
      captured.failed = {
        errorText: event.errorText,
        canceled: event.canceled ?? false,
        ...(event.blockedReason ? { blockedReason: event.blockedReason } : {}),
      };
    }
  });

  return {
    requests,
    setStage: (nextStage: string) => { stage = nextStage; },
    detach: () => cdp.detach(),
  };
}

test("Frente B: sessão confirmada sem refetch duplicado em login lento e acesso direto", async ({ page, request }, testInfo) => {
  test.setTimeout(90_000);
  await ensureSyntheticOwner(request);
  const authCapture = await startAuthCapture(page);
  const pageErrors: SessionDiagnosticPageError[] = [];
  const pageErrorDetailsPending: Promise<void>[] = [];
  const workspaceSessionReads: string[] = [];
  const stageReadCounts: Record<string, number> = {};
  let stage = "direct-login-no-session";
  await page.addInitScript(() => {
    const shape = (root: Node | null): unknown => {
      if (!root) return null;
      const visit = (node: Node, depth: number): unknown => {
        if (depth > 12) return { truncated: true };
        if (node.nodeType === Node.TEXT_NODE) {
          const text = node.textContent?.trim() ?? "";
          return text ? { text: true, length: text.length } : null;
        }
        if (!(node instanceof Element)) return null;
        return {
          tag: node.tagName.toLowerCase(),
          role: node.getAttribute("role"),
          testId: node.getAttribute("data-testid"),
          children: Array.from(node.childNodes, (child) => visit(child, depth + 1)).filter(Boolean),
        };
      };
      return visit(root, 0);
    };
    document.addEventListener("DOMContentLoaded", () => {
      window.__marciaAuthPreHydrationTree = shape(document.body);
    }, { once: true });
  });
  page.on("pageerror", (error) => {
    const entry: SessionDiagnosticPageError = {
      stage,
      pathname: new URL(page.url()).pathname,
      message: error.message,
      stack: error.stack ?? "",
      sessionRequests: authCapture.requests
        .filter((item) => item.path === "/api/auth/get-session")
        .map((item) => ({ stage: item.stage, method: item.method, status: item.status, canceled: item.failed?.canceled ?? false })),
    };
    pageErrors.push(entry);
    pageErrorDetailsPending.push(Promise.all([
      page.evaluate(() => window.__marciaAuthPreHydrationTree),
      page.evaluate(() => {
      const visit = (node: Node, depth: number): unknown => {
        if (depth > 12) return { truncated: true };
        if (node.nodeType === Node.TEXT_NODE) {
          const text = node.textContent?.trim() ?? "";
          return text ? { text: true, length: text.length } : null;
        }
        if (!(node instanceof Element)) return null;
        return {
          tag: node.tagName.toLowerCase(),
          role: node.getAttribute("role"),
          testId: node.getAttribute("data-testid"),
          children: Array.from(node.childNodes, (child) => visit(child, depth + 1)).filter(Boolean),
        };
      };
      return visit(document.body, 0);
      }),
    ]).then(([preHydrationTree, clientTree]) => {
      entry.preHydrationTree = preHydrationTree;
      entry.clientTree = clientTree;
    }).catch(() => {}));
  });
  page.on("request", (networkRequest) => {
    const url = new URL(networkRequest.url());
    if (url.origin === E2E_API_BASE_URL && url.pathname === "/api/session") {
      workspaceSessionReads.push(networkRequest.method());
    }
  });

  const unauthenticatedGate = deferred();
  const unauthenticatedReadStarted = deferred();
  const loginGate = deferred();
  const loginReadStarted = deferred();
  const failedLoginReadStarted = deferred();
  const activeSessionGate = deferred();
  const activeSessionReadStarted = deferred();

  await page.route(`${E2E_API_BASE_URL}/api/auth/get-session*`, async (route) => {
    const requestStage = stage;
    stageReadCounts[requestStage] = (stageReadCounts[requestStage] ?? 0) + 1;
    const response = await route.fetch();
    if (requestStage === "direct-login-no-session") {
      unauthenticatedReadStarted.release();
      await unauthenticatedGate.promise;
    } else if (requestStage === "credential-login-session-failure") {
      failedLoginReadStarted.release();
      await route.fulfill({
        status: 503,
        headers: {
          "Access-Control-Allow-Origin": E2E_WEB_BASE_URL,
          "Access-Control-Allow-Credentials": "true",
          "Vary": "Origin",
        },
        contentType: "application/json",
        body: JSON.stringify({ error: "synthetic_session_check_failure" }),
      });
      return;
    } else if (requestStage === "credential-login") {
      loginReadStarted.release();
      await loginGate.promise;
    } else if (requestStage === "direct-login-active-session") {
      activeSessionReadStarted.release();
      await activeSessionGate.promise;
    }
    await route.fulfill({ response });
  });

  await page.goto("/login");
  await unauthenticatedReadStarted.promise;
  await expect(page.getByTestId("auth-opening-shell")).toBeVisible();
  await expect(page.getByTestId("auth-opening-status")).toBeVisible({ timeout: 2_500 });
  await expect(page.getByRole("heading", { name: "Entrar", exact: true })).toHaveCount(0);
  await expect(page.getByTestId("workspace-session-bar")).toHaveCount(0);
  unauthenticatedGate.release();
  await expect(page.getByRole("heading", { name: "Entrar", exact: true })).toBeVisible();
  await page.waitForTimeout(250);
  expect(stageReadCounts["direct-login-no-session"]).toBe(1);
  expect(authCapture.requests.filter((item) => item.path === "/api/auth/get-session" && item.stage === "direct-login-no-session")).toHaveLength(1);
  expect(workspaceSessionReads).toHaveLength(0);

  authCapture.setStage("invalid-credentials");
  stage = "invalid-credentials";
  await page.getByRole("textbox", { name: "E-mail" }).fill(E2E_USER.email);
  await page.getByLabel("Senha", { exact: true }).fill("senha-incorreta-sintetica");
  const invalidSignIn = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/sign-in/email");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  expect((await invalidSignIn).status()).toBe(401);
  await expect(page.getByText("Não foi possível entrar. Confira o e-mail e a senha e tente novamente.", { exact: true })).toBeVisible();
  await page.waitForTimeout(250);
  expect(stageReadCounts["invalid-credentials"] ?? 0).toBe(0);
  expect(workspaceSessionReads).toHaveLength(0);

  authCapture.setStage("credential-login-session-failure");
  stage = "credential-login-session-failure";
  await page.getByLabel("Senha", { exact: true }).fill(E2E_USER.password);
  const failedConfirmationSignIn = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/sign-in/email");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  expect((await failedConfirmationSignIn).status()).toBe(200);
  await failedLoginReadStarted.promise;
  await expect(page.getByRole("heading", { name: "Entrar", exact: true })).toBeVisible();
  await expect(page.getByText("Não foi possível verificar sua sessão. Confira a conexão e tente entrar novamente.", { exact: true })).toBeVisible();
  await expect(page.getByText("O acesso foi aceito, mas a sessão não foi confirmada. Confira se o endereço do app e o da API usam o mesmo host e tente novamente.", { exact: true })).toBeVisible();
  await expect(page.getByTestId("workspace-session-bar")).toHaveCount(0);
  expect(stageReadCounts["credential-login-session-failure"]).toBe(1);
  expect(workspaceSessionReads).toHaveLength(0);

  // A failed automatic confirmation stays on the login form and remains
  // recoverable without allowing a private transition.
  await expect(page.getByRole("heading", { name: "Entrar", exact: true })).toBeVisible();

  authCapture.setStage("credential-login");
  stage = "credential-login";
  await page.getByRole("textbox", { name: "E-mail" }).fill(E2E_USER.email);
  await page.getByLabel("Senha", { exact: true }).fill(E2E_USER.password);
  const signInResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/sign-in/email");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  expect((await signInResponse).status()).toBe(200);
  await loginReadStarted.promise;
  expect(stageReadCounts["credential-login"]).toBeGreaterThan(0);
  await expect(page.getByTestId("auth-opening-shell")).toBeVisible();
  await expect(page.getByTestId("workspace-session-bar")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Entrar", exact: true })).toHaveCount(0);
  expect(workspaceSessionReads).toHaveLength(0);
  loginGate.release();
  await expect(page.getByTestId("workspace-session-bar")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(300);
  expect(stageReadCounts["credential-login"]).toBe(1);
  expect(authCapture.requests.filter((item) => item.path === "/api/auth/get-session" && item.stage === "credential-login")).toHaveLength(1);
  expect(workspaceSessionReads.filter((method) => method === "GET")).toHaveLength(1);

  authCapture.setStage("direct-login-active-session");
  stage = "direct-login-active-session";
  const pathBeforeActiveDirect = new URL(page.url()).pathname;
  expect(pathBeforeActiveDirect).not.toBe("/login");
  await page.goto("/login");
  await activeSessionReadStarted.promise;
  await expect(page.getByTestId("auth-opening-shell")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Entrar", exact: true })).toHaveCount(0);
  await expect(page.getByTestId("workspace-session-bar")).toHaveCount(0);
  activeSessionGate.release();
  await expect(page.getByTestId("workspace-session-bar")).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => new URL(page.url()).pathname).not.toBe("/login");
  await page.waitForTimeout(250);
  expect(stageReadCounts["direct-login-active-session"]).toBe(1);
  expect(authCapture.requests.filter((item) => item.path === "/api/auth/get-session" && item.stage === "direct-login-active-session")).toHaveLength(1);
  expect(authCapture.requests.filter((item) => item.path === "/api/auth/get-session" && item.failed?.canceled)).toHaveLength(0);
  expect(authCapture.requests.filter((item) => item.path === "/api/auth/get-session" && item.status !== 200 && item.stage !== "credential-login-session-failure")).toHaveLength(0);
  expect(authCapture.requests.filter((item) => item.path === "/api/auth/get-session" && item.stage === "credential-login-session-failure")).toHaveLength(1);
  expect(authCapture.requests.filter((item) => item.path === "/api/auth/get-session" && item.stage === "credential-login-session-failure")[0]?.status).toBe(503);
  await Promise.all(pageErrorDetailsPending);
  await authCapture.detach();

  const evidence = {
    project: testInfo.project.name,
    scenario: "login-direto-sem-sessao-lento-invalid-credentials-login-confirmation-503-retry-e-login-direto-com-sessao-lento",
    source: "export Web local + API Worker + D1 descartável; três leituras GET retidas por gate de teste, sem alterar sessão do servidor",
    apiOrigin: new URL(E2E_API_BASE_URL).origin,
    stageReadCounts,
    workspaceSessionReads,
    pageErrors,
    requests: authCapture.requests,
  };
  const directory = resolve(".local/visual-review/execucao-lovable/fechamento-rede");
  await mkdir(directory, { recursive: true });
  await writeFile(resolve(directory, `auth-get-session-${testInfo.project.name}.json`), JSON.stringify(evidence, null, 2));
  console.info("FRENTE_B_AUTH_GET_SESSION_DIAGNOSTIC " + JSON.stringify(evidence));
  expect(pageErrors).toEqual([]);
});
