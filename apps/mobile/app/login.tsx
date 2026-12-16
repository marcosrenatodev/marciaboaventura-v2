import { useEffect, useRef, useState } from "react";
import { Redirect, useLocalSearchParams } from "expo-router";
import { Platform } from "react-native";
import { AuthButton, AuthFrame, AuthLink, AuthOpening, Field, StatusMessage } from "@/AuthUi";
import { useAuth } from "@/auth";
import { apiBaseUrl } from "@/auth-client";

function safeAuthorizationContinuation(value: string | string[] | undefined): string | null {
  if (typeof value !== "string" || !value || value.length > 4096 || !apiBaseUrl) return null;

  try {
    const target = new URL(value);
    const api = new URL(apiBaseUrl);
    if (
      (target.protocol !== "https:" && target.protocol !== "http:")
      || target.origin !== api.origin
      || target.pathname !== "/authorize"
      || target.username
      || target.password
      || target.hash
    ) return null;
    return target.toString();
  } catch {
    return null;
  }
}

function safeMcpApprovalContinuation(value: string | string[] | undefined): string | null {
  // Keep this as one exact in-app route; never turn `returnTo` into an open redirect.
  return value === "/configuracoes?section=mcp-actions" ? value : null;
}

export default function LoginScreen() {
  const params = useLocalSearchParams<{ passwordReset?: string | string[]; continueTo?: string | string[]; returnTo?: string | string[] }>();
  const { apiConfigured, checkingSession, connectionIssue, serviceMaintenance, session, signIn, verifySecondFactor } = useAuth();
  const authorizationContinuation = Platform.OS === "web" ? safeAuthorizationContinuation(params.continueTo) : null;
  const mcpApprovalContinuation = Platform.OS === "web" ? safeMcpApprovalContinuation(params.returnTo) : null;
  const continuation = authorizationContinuation ?? mcpApprovalContinuation;
  const continuationStarted = useRef(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [twoFactorRequired, setTwoFactorRequired] = useState(false);
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "web" || checkingSession || !session || !continuation || continuationStarted.current) return;
    if (typeof window === "undefined") return;
    continuationStarted.current = true;
    window.location.replace(continuation);
  }, [checkingSession, continuation, session]);

  async function submit() {
    setMessage("");
    setBusy(true);
    try {
      if (twoFactorRequired) {
        const error = await verifySecondFactor(code, useBackupCode ? "backup" : "totp");
        if (error) setMessage(error);
        else setCode("");
        return;
      }

      const result = await signIn(email, password);
      if (result.error) setMessage(result.error);
      else if (result.twoFactorRequired) {
        setPassword("");
        setTwoFactorRequired(true);
        setMessage("Esta conta tem proteção em duas etapas. Digite o código do autenticador para continuar.");
      } else {
        setPassword("");
      }
    } catch {
      setMessage(twoFactorRequired
        ? "Não foi possível confirmar o código. Verifique a conexão e tente novamente."
        : "Não foi possível acessar o escritório. Verifique a conexão e tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  if (checkingSession) return <AuthOpening />;
  if (session) {
    if (Platform.OS === "web" && continuation) return <AuthOpening />;
    return <Redirect href="/(tabs)" />;
  }

  return (
    <AuthFrame title={twoFactorRequired ? "Confirmar acesso" : "Entrar"} subtitle={twoFactorRequired ? "Use o app autenticador ou um código de recuperação salvo anteriormente." : "Use o e-mail e a senha da sua conta do escritório."}>
      {!apiConfigured && <StatusMessage>A conexão com o escritório está indisponível. Fale com quem administra o app.</StatusMessage>}
      {connectionIssue ? <StatusMessage>Não foi possível verificar sua sessão. Confira a conexão e tente entrar novamente.</StatusMessage> : null}
      {serviceMaintenance ? <StatusMessage>O sistema está em manutenção. Tente novamente depois que a tela inicial indicar que voltou.</StatusMessage> : null}
      {params.passwordReset === "success" ? <StatusMessage>Sua senha foi alterada e as sessões anteriores foram encerradas. Entre com a senha nova.</StatusMessage> : null}
      {twoFactorRequired ? <Field
        label={useBackupCode ? "Código de recuperação" : "Código do autenticador"}
        value={code}
        onChangeText={setCode}
        keyboardType={useBackupCode ? "default" : "number-pad"}
        autoCapitalize={useBackupCode ? "characters" : "none"}
        hint={useBackupCode ? "Cada código de recuperação pode ser usado uma única vez" : "Digite o código atual de seis números"}
      /> : <>
        <Field label="E-mail" value={email} onChangeText={setEmail} keyboardType="email-address" hint="Digite o e-mail da conta" />
        <Field label="Senha" value={password} onChangeText={setPassword} secureTextEntry hint="Digite sua senha" />
      </>}
      {message ? <StatusMessage>{message}</StatusMessage> : null}
      <AuthButton
        testID="auth-login-submit"
        label={busy ? "Aguarde…" : twoFactorRequired ? "Confirmar código" : "Entrar"}
        onPress={submit}
        disabled={busy || !apiConfigured || serviceMaintenance || (twoFactorRequired ? !code.trim() : !email.trim() || !password)}
      />
      {twoFactorRequired ? <>
        <AuthButton label={useBackupCode ? "Usar código do autenticador" : "Usar código de recuperação"} secondary onPress={() => { setUseBackupCode(!useBackupCode); setCode(""); setMessage(""); }} disabled={busy} />
        <AuthButton label="Voltar ao login" secondary onPress={() => { setTwoFactorRequired(false); setUseBackupCode(false); setCode(""); setMessage(""); }} disabled={busy} />
      </> : <AuthLink href="/forgot-password">Esqueci minha senha</AuthLink>}
      <AuthLink href="/">Voltar</AuthLink>
    </AuthFrame>
  );
}
