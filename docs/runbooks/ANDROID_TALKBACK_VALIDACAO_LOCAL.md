# Validação local Android e TalkBack

**Versão:** 1 · **Atualizado:** 25/11/2026
**Responsável pela execução:** Frente A / Luna
**Escopo:** build local Android, navegação com TalkBack e dados fictícios em Worker/D1 descartáveis. Não cobre iOS, publicação, tribunais, drives, serviço externo ou CI.

## Resultado desta sessão

O AVD `MarciaE2E` iniciou em Android 16 (API 36.1, `google_apis_playstore/x86_64`) com KVM e renderer `swiftshader_indirect`. O renderer `auto` encerrou com `bad color buffer handle 419`; repetir com `-gpu auto` no mesmo host não é a contingência indicada. A tela Hoje de demonstração e o menu Mais abriram; UIAutomator listou Arquivos, Pesquisa e Conteúdo. TalkBack iniciou e o serviço confirmou `FEEDBACK_SPOKEN`; os logs TTS mostram síntese, mas não foram transcritos como prova audível. Voltar fechou Mais, porém o foco TalkBack ficou no logo MB, sem retorno confirmado ao gatilho.

O AVD consultou `/health` e `/api/auth/get-session` (200). No login conectado, o app mostrou erro genérico e o Worker não recebeu o POST; um POST de controle pelo host ao mesmo Worker respondeu 200. Assim, a jornada autenticada e os drawers conectados continuam pendentes no nativo. Não havia dispositivo físico. Maestro não estava instalado; a execução manual usou ADB, TalkBack e UIAutomator. As capturas ficam em `.local/visual-review/execucao-lovable/fechamento-validacao/native-android/`.

## Pré-condições

- Linux com Node e pnpm do lockfile, JDK 17, Android SDK com `platform-tools`, `emulator` e imagem Android 36, além de ADB autorizado.
- Usar aparelho de teste autorizado ou AVD existente. Não habilitar depuração USB em aparelho de outra pessoa.
- No AVD, aceleração KVM utilizável. Renderer SwiftShader é fallback gráfico; não substitui aceleração de CPU.
- Um diretório de sessão novo e D1 descartável. Usar somente nome, e-mail e senha inventados; nunca dados do escritório.
- Para este código, o APK debug é `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`; o identificador provisório é `com.example.marciaescritorio.demo`. O APK debug não é distribuível.

## 1. Preflight e inicialização

Na raiz do repositório:

```sh
node --version
java -version
adb version
emulator -version
adb devices -l
emulator -list-avds
test -r /dev/kvm && ls -l /dev/kvm
emulator -accel-check
```

Se houver um aparelho físico autorizado em `adb devices -l`, use-o e anote modelo, Android/API e densidade. Caso contrário, confirme que `MarciaE2E` consta em `emulator -list-avds` e que `emulator -accel-check` declara KVM utilizável. Sem aparelho nem KVM acelerado, pare antes do boot e registre essa condição; não repita a tentativa antiga sem aceleração.

Com KVM disponível, inicie o AVD em um terminal e deixe-o aberto:

```sh
emulator -avd MarciaE2E -no-snapshot -no-boot-anim -gpu swiftshader_indirect
```

Em outro terminal, espere o sistema e a janela terminarem o boot:

```sh
adb wait-for-device
for attempt in $(seq 1 120); do
  booted="$(adb shell getprop sys.boot_completed | tr -d '\r')"
  if [ "$booted" = "1" ]; then break; fi
  sleep 1
done
test "$(adb shell getprop sys.boot_completed | tr -d '\r')" = "1"
adb shell dumpsys window | rg -m 1 'mCurrentFocus|mFocusedApp'
adb shell getprop ro.build.version.release
adb shell getprop ro.build.version.sdk
adb shell wm size
adb shell wm density
```

Se a tela de boot não aparecer ou o serviço de janela não existir, encerre o AVD, guarde o erro e pare. Não tente novamente com o renderer `auto` nesta máquina; use aparelho físico autorizado ou outra máquina com KVM e GPU estáveis.

## 2. Worker local, D1 e conta sintética

Em um terminal separado, crie uma sessão descartável. O script gera configuração e chaves locais, aplica migrations e inicia Worker/D1 e export Web. `Ctrl+C` encerra os serviços e preserva evidência/estado para inspeção.

```sh
pnpm usability:session -- android-talkback-20261125-01
```

Use um novo sufixo por execução (`-02`, `-03`, …) para garantir D1 limpo; uma sessão existente é preservada pelo script.

Confirme no terminal `http://127.0.0.1:8788/health` e, se necessário, no host:

```sh
curl --fail --silent http://127.0.0.1:8788/health
```

O AVD alcança o host pelo alias `10.0.2.2`. Em aparelho físico ligado por USB, configure `adb reverse tcp:8788 tcp:8788` e use a URL `http://127.0.0.1:8788`. Aponte o bundle de desenvolvimento para a API local e instale/abra o app:

```sh
EXPO_PUBLIC_API_URL=http://10.0.2.2:8788 pnpm --filter @marcia/mobile android
```

Esse comando recompila/instala o development build. Registre a versão da árvore, o hash SHA-256 do APK gerado e `adb shell dumpsys package com.example.marciaescritorio.demo | rg 'versionName|versionCode'` em cada rodada.

Para aparelho físico por USB, use:

```sh
adb reverse tcp:8788 tcp:8788
EXPO_PUBLIC_API_URL=http://127.0.0.1:8788 pnpm --filter @marcia/mobile android
```

Na tela inicial, faça a primeira configuração com nome/e-mail inventados e senha temporária com pelo menos 12 caracteres. O código de uso único é gerado em `.local/usability-sessions/android-talkback-20261125-01/.setup-token`; leia-o apenas no terminal local e insira no formulário sem incluí-lo em capturas, console ou relatório. Depois, teste login com a conta recém-criada. Se usar outro ID de sessão, ajuste também o caminho do arquivo.

## 3. Roteiro de navegação e leitor de tela

Habilite TalkBack pelas configurações de Acessibilidade do Android. Se o serviço estiver instalado mas desligado, esta sessão de AVD usou:

```sh
adb shell settings put secure enabled_accessibility_services com.google.android.marvin.talkback/.TalkBackService
adb shell settings put secure accessibility_enabled 1
adb shell dumpsys accessibility | rg -i 'talkback|feedback|bound'
```

Confirme que o TalkBack fala audivelmente e está configurado para português antes de registrar anúncios. Um log de síntese ou XML de UIAutomator comprova atividade/estrutura, não comprova o que foi ouvido.

Percorra em ordem e registre fala realmente ouvida, foco destacado e ação usada:

1. Abra o app sem sessão e ouça a abertura MB; confirme que o estado permanece utilizável durante a consulta inicial e apresenta recuperação se a API falhar.
2. Faça login sintético e confirme que Hoje anuncia título e ações antes da navegação. Abra Mais, percorra Arquivos, Pesquisa, Conteúdo e Conta, e feche com Voltar do sistema.
3. Após fechar Mais, confirme visualmente/auditivamente que o foco retorna ao gatilho “Mais áreas”; reabra e navegue a Pesquisa. Anote se o foco muda para o título do menu e segue os itens na ordem visual.
4. Em Processos, abra Novo cliente, use o teclado, percorra os rótulos, cancele um rascunho e crie outro registro fictício. Confirme que o rodapé permanece alcançável acima do teclado e da safe area.
5. Se houver ficha sintética, percorra linha do tempo e origem do prazo; só adicione à Agenda após conferir que é teste fictício. Verifique estados de espera, vazio e erro recuperável.
6. Repita Mais com “Remover animações”/movimento reduzido habilitado e confirme que fechar não espera a animação antes de restaurar o foco.

Para rede lenta, no AVD pode-se simular condição de rede pelo console do emulador; faça isso somente em tela conectada e restaure o perfil ao final:

```sh
adb emu network delay gprs
adb emu network speed gsm
# Ao terminar:
adb emu network delay none
adb emu network speed full
```

Não use a demo como evidência de skeletons ou persistência: a demo é em memória. Registre skeleton apenas numa primeira carga conectada e com D1 limpo; ao atualizar, confirme que dados existentes continuam visíveis.

## 4. Evidência e critérios de aceite

Use apenas a pasta local ignorada por Git e não inclua dados sensíveis:

```sh
mkdir -p .local/visual-review/execucao-lovable/fechamento-validacao/native-android
adb shell uiautomator dump /sdcard/window.xml
adb pull /sdcard/window.xml .local/visual-review/execucao-lovable/fechamento-validacao/native-android/talkback-window.xml
adb exec-out screencap -p > .local/visual-review/execucao-lovable/fechamento-validacao/native-android/acceptance.png
```

Registre no manifesto: modelo/AVD, API Android, tamanho/densidade, versão/hash do APK, renderer/aceleração, URL local usada sem token, sequência executada, anúncios realmente ouvidos, ordem/foco, status HTTP por método e rota sem corpo/cookies, falhas e nomes das capturas. O check de TalkBack só passa se os anúncios foram ouvidos e anotados; árvore de acessibilidade permanece uma evidência separada.

Critérios: sem RedBox; acesso MB e recuperação compreensíveis; sessão de teste e rota autenticada alcançáveis; menu Mais abre/fecha e mantém foco; navegação por toque/leitor segue a ordem; teclado não cobre os controles do drawer; erro/espera são anunciados; skeleton aparece apenas na primeira carga vazia e refresh preserva dados; linha do tempo e prazo mantêm origem explícita. Foco não retornado, login sem POST ou qualquer fala ausente fica aberto no relatório, não aprovado por inferência.

## Contingência, diagnóstico e rollback

- Se o Worker não responder no host, não tente login. Confirme as portas, processo `pnpm usability:session` e arquivo de sessão; use um novo ID, nunca aponte para API remota.
- Se `/health`/sessão responderem, mas o login do app falhar, anote método, rota e status vistos pelo Worker e o erro de rede do cliente. Não grave o corpo do POST, senha, cabeçalhos, cookies ou SecureStore. Se o Worker não receber o POST, pare a jornada autenticada; não trate sucesso de `curl` no host como prova do app nativo.
- Para uma repetição única, limpe o buffer antes de abrir o app e consulte apenas o tag do runtime React Native; inspecione localmente e transcreva somente tipo/mensagem sanitizados, nunca o log bruto:

  ```sh
  adb logcat -c
  # Reproduza uma vez no app.
  adb logcat -d -v time -s ReactNativeJS:V ReactNative:V
  ```

- Se KVM/serviço de janela não estiver utilizável, pare no preflight e mantenha o Web local como evidência independente. Não acione Actions.
- Para sair do ambiente, encerre Metro/Worker com `Ctrl+C`; desative TalkBack por Configurações ou `adb shell settings put secure accessibility_enabled 0`; o app pode ser removido com `adb uninstall com.example.marciaescritorio.demo`. Preserve o diretório de sessão até registrar o resultado. Não apague bases locais sem conferir que são da sessão `android-talkback-*` e que a evidência já foi salva.

O [roteiro curto de aceite da Márcia](../../.local/visual-review/execucao-lovable/fechamento-validacao/roteiro-aceite-marcia.md) permanece a etapa humana final. Ele usa somente demonstração e fixtures fictícias e não é substituído por este procedimento.
