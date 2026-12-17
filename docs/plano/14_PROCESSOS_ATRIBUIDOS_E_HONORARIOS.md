# 14 — Processos em que trabalho e honorários vinculados

**Estado em 12/12/2026:** candidato integrado validado localmente pelas duas frentes e na atribuição durante a triagem OAB. O run amplo anterior de `workspace.spec.ts` passou 7/11; o diagnóstico das quatro falhas do tour foi que o E2E congelava `Animated` com `page.clock.setFixedTime(new Date())`, deixando o painel fora da viewport. A fixação foi removida das duas jornadas; agora o tour e a geometria de `cases.tribunal` passam no fluxo integrado desktop/mobile. O cabeçalho de Processos empilha as ações abaixo de 480 px; o E2E focal mobile passou 1/1 e checou limites do viewport e ausência de rolagem horizontal. A suíte ampla inteira ainda não foi repetida. A jornada de reload teve a asserção ajustada ao H1 atual e passou 2/2 em desktop/mobile. Permanece a falha funcional de foco da despesa rápida ao reabrir o formulário. As migrações `0043`–`0045` são locais e não foram aplicadas a qualquer D1 remoto. Falta o aceite da Márcia para linguagem, responsabilidades, cores e permissão financeira da equipe; Android/iOS nativos também não foram exercitados.

## Resultado esperado

A Márcia consegue responder em poucos toques **quais processos conduzo, em quais colaboro e quanto falta receber de cada cliente ou processo**. A tela de Processos mostra o papel dela, e o Financeiro mostra os valores e as parcelas. A ficha do processo oferece um resumo pequeno e um atalho para o Financeiro filtrado.

### Implementação local verificada em 07/12/2026

- **Frente A:** as três visões, atribuição principal e colaboração por membro, painel de equipe na ficha, atribuição sugerida manualmente na criação e na triagem, e resumo financeiro/atalhos na ficha e no cliente foram integrados. A migration `0043` não faz backfill das atribuições antigas. A listagem restringe papéis à sessão; alterações de equipe são owner-only e versionadas.
- **Frente B:** lançamentos avulsos e planos se vinculam a cliente e processo; a escolha de processos percorre todas as páginas de `scope=all` sem alterar a visão de Processos. Planos de 1 a 36 parcelas preservam os centavos, mostram prévia e pedem confirmação. A baixa manual registra data, permite reversão confirmada, correção do vencimento aberto e cancelamento confirmado. A migration `0044` preserva vínculos antigos de assunto/processo e deixa o cliente histórico sem confirmação como nulo.
- A API calcula resumos sem depender da página visível. O financeiro vinculado e os planos de honorários ficam owner-only; colaborar em um processo não libera valores financeiros. Os cursores de lançamentos usam páginas de 50 e vinculam tenant, papel e filtros.
- **Verificações estáticas e locais:** typechecks de contratos, API, mobile e E2E; lint mobile; testes da API (37/37); projeção mobile (6/6); paridade de marca; contraste; export Web (25 rotas); dry-run do Worker; `git diff --check`; ensaio SQLite descartável das migrations `0001–0044`, preservando lançamento legado e sem violações em `foreign_key_check`.
- **E2E Playwright:** Frente A passou 3/3 (desktop, viewport móvel e site público), e o teste sintético de destinatários DJEN passou 2/2. Frente B passou 3/3 (desktop, viewport móvel e site público), incluindo projeção, retry idempotente, parcelas, baixas/reversão, filtros e paginação. `e2e/oab-assignment.spec.ts` passou desktop e viewport móvel: confirmou que o nome do destinatário não preenche o cliente, que a pessoa da sessão é sugerida como responsável principal e que a atribuição persiste ao concluir a triagem. O harness aceita setup previamente concluído (409), espera `Retry-After` e usa OAB sintética distinta por projeto, porque os viewports compartilham a D1 local. No run amplo anterior, `workspace.spec.ts` passou 7/11; as quatro falhas desktop/mobile aconteciam no `completeFirstUseTour`. O relógio fixo dos dois testes congelava `Animated` enquanto o `FormDrawer` abria e deixava a transformação inicial fora da viewport; removi `page.clock.setFixedTime(new Date())` desses cenários. O `FormDrawer` agora notifica o registro de âncoras ao término da animação. O fluxo integrado passou as checagens de geometria do tour e do painel em desktop/celular. Foi adicionado um E2E focal, “ações do cabeçalho de processos cabem no viewport mobile depois do tour”, aprovado 1/1 em Chromium móvel; as duas ações ficaram dentro dos limites e o documento não ganhou rolagem horizontal. O fluxo integrado falha depois, ao esperar foco no formulário de despesa rápida reaberto; a asserção da jornada de reload foi atualizada para o H1 atual e passou 2/2 em desktop/mobile. A falha de foco financeiro não foi corrigida nesta fatia e a suíte ampla não foi repetida por completo. `pnpm --filter @marcia/mobile lint`, `pnpm --filter @marcia/mobile typecheck`, `pnpm run typecheck:e2e` e `git diff --check` passaram. Wrangler usou apenas D1 local descartável com dados sintéticos; a validação focal pediu permissão de loopback local. Sem tribunal, serviço Cloudflare remoto, migração remota ou deploy. A asserção de conflito para reuso da chave idempotente com vencimento diferente foi typechecked, mas não exercitada no navegador.
- Referência visual Clearpath `06-processos-lista`, `25-financeiro` e `27-financeiro-novo-lancamento`, comparadas nas dimensões 1440×900 e 390×844. As capturas e manifestos locais ficam em `.local/visual-review/processos-honorarios/`; o diretório está ignorado pelo Git. Nenhum CPF, cliente real ou resposta do tribunal foi usado.
- A validação é local: sem deploy, sem migração remota, sem gravação em serviço externo e sem consulta ao tribunal. A aceitação do produto pela Márcia continua pendente.

### Ponto de partida verificado em 06/12/2026

- O [protótipo de Processos](../../apps/mobile/src/components/ProcessScopeDemo.tsx) já demonstra as duas visões com atribuições fictícias. O [contrato atual de processo](../../packages/contracts/src/index.ts) expõe o cliente e o assunto, enquanto a atribuição de trabalho ainda precisa de um vínculo próprio.
- O [modelo de domínio atual](05_MODELO_DOMINIO_MVP.md) prevê um cliente principal direto por processo ou herdado do assunto. O campo de autoria é parte da auditoria. O vínculo de trabalho terá origem em uma escolha do escritório.
- A [tela Financeiro](<../../apps/mobile/app/(tabs)/financeiro.tsx>) mostra receitas e despesas previstas, saldo, vencimentos e baixas do escritório. A [API de lançamentos](../../apps/api/src/index.ts) já aceita vínculos opcionais de processo e assunto na criação. O formulário atual deixa esses campos de fora. O lançamento também precisa de um vínculo direto para pagamentos do cliente que abrangem mais de um caso.
- Usar o [plano visual 12](12_REESTRUTURACAO_VISUAL_LOVABLE.md) e a [identidade institucional](11_IDENTIDADE_E_FLUXOS_CLEARPATH.md). Referências locais de comparação em 1440 × 900 e 390 × 844, capturas `06-processos-lista`, `11-processo-novo`, `25-financeiro` e `27-financeiro-novo-lancamento`. O [plano de segurança e testes](04_SEGURANCA_CI_TESTES_OPERACAO.md) rege sessão, tenant, dados sintéticos e release.

## Frente A — Luna xhigh · Atribuições e visões de processos

### Experiência

1. Na coleção **Processos**, exibir o seletor **Meus processos** e **Processos em que trabalho**. Começar em **Todos do escritório** e oferecer o atalho **Ver meus processos**. Usar o filtro **Ativos / Arquivados** e a busca existentes dentro da visão selecionada. Preservar o escopo permitido pela sessão. Assim, casos antigos e sem atribuição continuam encontráveis.
2. **Meus processos** mostra casos em que a pessoa é responsável principal. **Processos em que trabalho** mostra a união dos casos em que ela é responsável ou colaboradora, com uma linha por processo. Um rótulo curto na linha explica o papel. A ficha mostra responsável principal e colaboradores.
3. No cadastro e na ficha, usar o controle **Responsável e colaboradores**. A conta responsável do escritório pode atribuir ou remover vínculos de pessoas que pertencem ao escritório. Propor a pessoa que está cadastrando como responsável inicial quando ela puder ser selecionada, com o valor visível no formulário e alterável antes de salvar. Registros anteriores sem atribuição aparecem como **Sem responsável** no acervo. A triagem do DJEN passa pela mesma escolha humana.
4. Ao trocar de visão, manter a busca e o filtro de status, reiniciar a paginação e anunciar o novo resultado. Usar uma mensagem breve para vazio real e a distinção já praticada na lista entre dados carregados e cobertura incompleta. Uma falha de salvamento mantém a edição e permite tentar novamente.
5. A ficha recebe um resumo financeiro compacto fornecido pela Frente B. A Frente A encaixa o componente na ficha, após as informações de identificação. A cronologia judicial mantém seu lugar e seu comportamento.

### API, persistência e permissões

- Representar a responsabilidade principal e a colaboração como atribuições por processo e pessoa. Proposta de tabela `court_case_assignments` com chaves `tenant_id`, `case_id` e `user_id`, papel `lead` ou `collaborator`, ator e timestamps. Usar FKs compostas com processo e membership, chave única por pessoa e processo e índice único parcial para até um responsável principal por processo. Preservar os registros arquivados e o histórico de alterações por auditoria. Para trocar responsável, confirmar o destino e fazer a mudança de forma atômica. Se a pessoa anterior deva continuar colaborando, tornar essa escolha explícita.
- Derivar o filtro da identidade da sessão. Aplicar o escopo no servidor antes da paginação, com cursor associado ao escopo e ao status. Usar versão de concorrência na edição de atribuições e recarregar apenas o caso e a coleção que mudou. Preservar chamadas existentes sem o novo filtro e a busca global. Se a busca continuar restrita às páginas já carregadas, manter o aviso atual na interface.
- Atribuição organiza a carteira e a rotina. As permissões existentes continuam determinando o acesso aos processos. A listagem de pessoas selecionáveis retorna somente os campos necessários e respeita o tenant. A proteção do financeiro é independente. Verificar a ausência de acesso cruzado e de inferência a partir de DJEN, OAB, autoria do registro ou categoria financeira.
- Fazer as migrações de forma aditiva, sem atribuição em massa. Preparar fixtures com responsável, colaboração, caso sem responsável, caso arquivado e duas pessoas de escritórios diferentes.

### Aceite da Frente A

- A responsável vê o mesmo caso nas duas visões. A colaboradora vê o caso só em **Processos em que trabalho**. Casos sem atribuição continuam no acervo e aparecem na busca permitida.
- Uma troca de responsável preserva o caso e atualiza as duas pessoas corretamente. Atribuições duplicadas ou de outro escritório são recusadas. Alterações concorrentes retornam conflito e preservam o rascunho.
- Validar criação manual, triagem DJEN, paginação além da primeira página, alternância de status, reabertura de ficha e regressão do fluxo de destinatários do DJEN já publicado.
- Capturar as duas visões, no desktop e no celular, com pelo menos uma colaboração visível sem rolagem em 390 × 844.

## Frente B — Luna xhigh · Financeiro por cliente e processo

### Experiência

1. Manter **Novo lançamento** como ação principal no Financeiro. No formulário, incluir **Vincular a** com seleção de cliente e processo conforme o contexto. Partindo da ficha, abrir com o processo e seu cliente principal preenchidos para conferência. Partindo do cliente, abrir com o cliente preenchido e processo opcional. Lançamentos gerais continuam possíveis.
2. Incluir o modo **Parcelar honorários** para receitas. O formulário pede cliente, processo opcional, descrição, valor total, quantidade de parcelas e primeiro vencimento. Em seguida mostra **Prévia das parcelas** com número, vencimento e valor. Salvar exige confirmação depois de ver a prévia. Fechar preserva o rascunho e voltar da prévia permite ajustar os campos.
3. Na ficha do processo, resumir **A receber**, **Recebido** e o próximo vencimento, com **Ver financeiro** para abrir a lista filtrada. Na coleção Clientes, incluir **Ver financeiro** nas ações do cliente, reutilizando a mesma tela filtrada. Exibir o filtro aplicado e como removê-lo. O painel geral continua exibindo todo o escritório quando não há filtro. O painel filtrado mostra somente o recorte e dá nome a ele.
4. Mostrar um cartão por plano no resumo de honorários. Exemplo fictício de leitura inicial:

   > **Honorários do processo de exemplo**  
   > 2 de 6 parcelas pagas · 4 faltam · 1 vencida  
   > Recebido R$ 1.000,00 · A receber R$ 2.000,00  
   > Próxima a vencer · 15/02/2027

   Usar uma faixa segmentada simples, com **verde para pagas**, **vermelho para vencidas** e **neutro para futuras**. Uma legenda textual, ícones e os contadores permitem entender o estado sem depender da cor. Para planos longos, usar uma faixa agregada com os mesmos contadores. Ao expandir **Ver parcelas**, listar **Parcela 3 de 6 · Vencida · R$ 500,00** e as demais com vencimento, estado e ação disponível.
5. A baixa é manual por parcela, com confirmação do valor e da data de recebimento. Mostrar **Desfazer recebimento** como ação secundária com confirmação, para correção de erro. Parcela futura mostra **A vencer**, a que vence hoje mostra **Vence hoje**, a vencida mostra **Vencida**, e a liquidada mostra **Paga**. Exibir as canceladas à parte com estado textual.

### Regras de lançamento e projeção

| Decisão proposta | Comportamento verificável |
|---|---|
| Plano mensal em BRL | Aceitar de 1 a 36 parcelas como limite inicial revisável. Todas têm valor positivo. Honorários à vista podem ser uma única parcela. Os demais lançamentos avulsos preservam o formulário previsto atual. |
| Centavos exatos | Reutilizar o parser e o formatador existentes. Dividir em centavos inteiros, deixar o resto na última parcela e validar a soma no servidor. R$ 100,00 em três vira R$ 33,33, R$ 33,33 e R$ 33,34. A prévia e a gravação usam a mesma regra. A projeção é recalculada com os parâmetros validados ao confirmar. |
| Calendário mensal | Usar o dia do primeiro vencimento como âncora, ajustando ao último dia do mês curto. 31/01/2027 → 28/02/2027 → 31/03/2027. O estado de vencimento usa a data civil em `America/Sao_Paulo`. Horário de verão, fim de semana e feriado não deslocam a data projetada. |
| Cliente e processo | O cliente é obrigatório para honorários. Honorários podem ser só do cliente ou de um processo desse cliente. Para um processo com cliente principal, sugerir o vínculo resolvido e validar a consistência no servidor. Para honorários de um processo sem cliente, pedir o vínculo pelo fluxo existente de Processos antes de criar o plano. Lançamentos avulsos podem ficar vinculados só ao processo se o processo ainda não tiver cliente. |
| Histórico | Fixar o cliente pagador e o processo no lançamento/contrato quando o vínculo é confirmado. Uma troca posterior de cliente no processo preserva os valores no histórico do pagador original. Se houver dúvida sobre um lançamento antigo, exibir **Sem vínculo confirmado** e permitir revisão individual de lançamentos previstos. Arquivar cliente ou processo mantém o financeiro histórico consultável. |
| Pagas, faltam e vencidas | **Faltam** soma parcelas abertas futuras e vencidas. **Vencidas** é subconjunto de faltantes. Mostrar canceladas separadamente. O denominador visual mantém a quantidade original. Valores recebidos vêm das pagas e valores a receber vêm das abertas, cada parcela somada uma vez. |
| Correções depois de salvar | Permitir corrigir vencimento de uma parcela aberta e cancelar parcelas ainda em aberto com confirmação. Preservar valores e datas já liquidados. A baixa reversível gera auditoria e retorna a parcela ao estado calculado pelo vencimento. Nesta fatia, renegociação de valores, juros, antecipação em lote, pagamentos parciais, Pix, conciliação e cobranças externas ficam fora do fluxo. |

### API, persistência e permissões

- Usar um registro de plano com cliente pagador, processo opcional, descrição, total acordado e parâmetros da projeção. Materializar cada parcela como uma receita em `financial_entries`, com referência ao plano, número e vínculo explícito de cliente. Registrar data de recebimento para as novas baixas e manter compatibilidade com registros baixados antigos sem data. A chave única `(tenant_id, plan_id, installment_no)` evita parcelas duplicadas. O valor do cabeçalho do plano serve ao contrato e à apresentação. Os totais financeiros somam as linhas de lançamento.
- Acrescentar vínculo opcional a cliente nos lançamentos avulsos e reutilizar `caseId` e `matterId` existentes. Validar tenant, relacionamento entre seleções e situação do cadastro no servidor. Preservar registros preexistentes, inclusive vínculos de assunto e processo. Valores históricos sem pagador confirmado ficam identificados separadamente quando exibidos por cliente. O filtro por processo pode incluir os lançamentos históricos já ligados a ele, sem transferir valores ao cliente atual.
- Criar plano, parcelas e auditoria no mesmo batch transacional D1. Usar chave de idempotência por tenant e operação para reenvio do mesmo plano. Em baixas, cancelamentos, mudança de vencimento e reversões, usar a versão esperada e transição condicional de estado. Repetição após timeout ou concorrência preserva a integridade. Auditar ator, IDs, ação e data, evitando dados pessoais e valores no metadata do log.
- Entregar uma consulta paginada e um resumo agregados por escopo de escritório, cliente ou processo. As somas devem cobrir todo o escopo retornado, sem depender da primeira página carregada. Reutilizar o formatador monetário atual e usar precisão inteira nos agregados. Os dados da ficha serão carregados sob demanda, com cache de tela e invalidação apenas do plano e dos resumos afetados. Evitar uma requisição financeira por linha de processo ou cliente.
- **Permissão proposta para o primeiro release:** honorários, valores vinculados e seus resumos ficam disponíveis à conta responsável do escritório. Colaborar em um processo não concede acesso financeiro. Conferir os caminhos genéricos de leitura, edição, baixa, exportação, busca e os totais do Hoje/Financeiro para impedir que as novas parcelas ou vínculos apareçam por outra rota. Preservar a autorização existente dos lançamentos legados. Validar essa distinção com a Márcia antes de ampliar acesso à equipe.

### Aceite da Frente B

- Criar R$ 3.000,00 em seis parcelas, confirmar duas, manter uma parcela vencida e verificar **2 pagas · 4 faltam · 1 vencida**, R$ 1.000,00 recebido e R$ 2.000,00 a receber em cada visão aplicável. O mesmo saldo conta uma vez no escritório.
- Testar projeção de R$ 100,00 em três, dia 31 com fevereiro comum e bissexto, mudança de mês/ano, vencimento hoje, reenvio da criação, concorrência na baixa e baixa desfeita.
- Verificar vínculo avulso por cliente, vínculo de plano por cliente e processo, cliente divergente, lançamento legado, cancelamento, filtro limpo, e continuidade do histórico ao trocar o cliente principal ou arquivar o processo.
- Cobrir autorização por tenant e papel em listagem, detalhe, agregados, exportação e mutações, com dados fictícios. Testar leitura dos contadores sem cores, contraste AA, alvos de toque de pelo menos 48 pt e texto escalado.
- Capturar prévia, cartão com os três estados e lista expandida em 1440 × 900 e 390 × 844. Conferir também 360 × 740 e o estado de rolagem no formulário.

## Divisão de arquivos e integração

| Responsável | Escreve | Entrega à integração |
|---|---|---|
| **Luna A · Processos** | `apps/mobile/app/(tabs)/processos.tsx`, novos componentes exclusivos de atribuição, módulo da API de atribuições e sua migração. E2E focado de Processos em arquivo próprio. | Visões e persistência, ponto da ficha e ação de cliente. Recebe da Frente B o componente de resumo e a interface do atalho. |
| **Luna B · Financeiro** | `apps/mobile/app/(tabs)/financeiro.tsx`, componentes e módulo de domínio financeiro, migração de honorários e vínculos. E2E financeiro em arquivo próprio. | Resumo reutilizável por processo, atalho filtrado por cliente ou processo, contratos de projeção, baixa e consulta. |
| **Responsável pela integração** | Arquivos compartilhados `apps/api/src/index.ts`, `packages/contracts/src/index.ts`, `apps/mobile/src/work-api.tsx`, navegação compartilhada e tokens comuns quando necessários. | Conecta os módulos, verifica comandos e integra os dois resultados. Reserva números distintos de migração após checar o HEAD e mantém a ordem pretendida. |

1. **Antes do paralelo:** identificar a base comum e preservar as mudanças locais do DJEN e o protótipo. Reservar branches ou worktrees e os números de migração após conferir a árvore. Fixar com as duas Lunas o contrato de atribuição, a resolução do cliente principal, a entrada do resumo (`caseId` ou `clientId`) e os caminhos da API. Encaminhar mudanças necessárias em arquivos compartilhados ao responsável pela integração.
2. **Em paralelo:** a Frente A constrói atribuição e filtros. A Frente B constrói projeção, vínculos, recebimentos e o resumo consumível pela Frente A. Cada frente entrega diff, comandos executados, resultados, capturas e lacunas. O responsável pela integração roda os dois conjuntos de migrações em D1 descartável e revisa os pontos compartilhados.
3. **Jornada integrada para a Márcia:** atribuir um processo a ela e outro a uma colega com a Márcia como colaboradora. Alternar as duas visões. Abrir o segundo caso, projetar honorários para seu cliente, registrar duas baixas e conferir contagens e saldos na ficha, no filtro do cliente e no painel geral. Demonstrar com exemplos fictícios e observar se os rótulos e o uso das cores fazem sentido.
4. **Critério de saída:** passam typechecks de contratos/API/mobile/E2E, lint mobile, testes da API, suite de Web focada em desktop/celular e `git diff --check`. Ensaiar primeiro migração forward-only em cópia descartável com lançamentos legados, export Expo e dry run Worker. Registrar o que não foi executado em Android/iOS. A validação local prepara um candidato de release. Qualquer publicação depende do aceite e da verificação de compatibilidade das novas migrações com o rollback do código.

## Decisões para validar na demonstração

- **Sobreposição:** “Processos em que trabalho” inclui os meus. Validar se os rótulos são entendidos de primeira no celular.
- **Atribuição:** confirmar se faz sentido sugerir quem está cadastrando como responsável e quem deve poder trocar os vínculos.
- **Cor:** guardar o vermelho para atraso. Uma parcela futura também conta como faltante, com estado neutro e texto.
- **Financeiro da equipe:** a primeira proposta restringe os novos dados financeiros à conta responsável. Confirmar quem mais, se houver, precisa consultar valores ou registrar baixas.

### Ajuste no cadastro e na lista

Referência Clearpath: 06-processos-lista e 11-processos-cadastro. A lista abre em Todos do escritório e oferece atalho para a visão pessoal. O cadastro apresenta a responsabilidade junto ao número do processo. A prévia do MCP indica o responsável e sugere a conta conectada quando ela é responsável pelo escritório e a atribuição foi omitida. Uma atribuição explicitamente vazia permanece vazia. Comparação renderizada desktop e celular pendente.
