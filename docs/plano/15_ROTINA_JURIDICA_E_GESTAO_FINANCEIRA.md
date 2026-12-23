# 15 — Rotina jurídica e gestão financeira do escritório

**Entrada de honorários publicada em 23/12/2026:** a entrada opcional pode ficar em aberto ou ser recebida com data informada, e as parcelas cobrem o saldo restante. Os totais incluem a entrada uma vez; a integração MCP mantém leitura `finance:read` e bloqueia alteração direta da linha vinculada. Migration 0053 e versão de produção estão registradas em [Processos e honorários](14_PROCESSOS_ATRIBUIDOS_E_HONORARIOS.md#entrada-opcional--publicada-em-23122026).

**13/12/2026.** Plano 15 em execução local. A partir do cliente, do assunto ou do processo, a Agenda recebe o vínculo. Hoje resume o dia além da primeira página e destaca publicações do DJEN salvas para conferir. O calendário e a lista permitem abrir a publicação de origem. A triagem permite avançar depois de salvar. Há vínculo do PDF com cliente ou assunto e confirmação de quitação integral. O teste financeiro passou em navegadores desktop e móvel. As evidências e pendências por frente estão no plano 15 e em `.local/visual-review/plano-15/`. Sem deploy, consulta judicial, migração remota ou mudança no institucional.

[Exemplo de uso](#um-dia-no-escritório) · [Diagnóstico](#o-que-já-existe) · [Ordem das entregas](#ordem-das-entregas) · [Regras de interação](#regras-que-valem-em-todas-as-telas) · [Execução](#execução-por-entrega) · [Testes](#roteiro-de-aceite) · [Retomada](#como-retomar)

## Um dia no escritório

Todos os nomes e valores desta jornada são de demonstração. Este é o comportamento desejado.

1. **Às 8h, Márcia abre Hoje.** Vê a próxima reunião, um prazo que ela já conferiu e duas publicações para revisar. O último acesso a uma fonte falhou. A tela informa até quando estão atualizados os dados e permite tentar novamente. Ninguém precisa interpretar um código técnico.
2. **Chega uma ligação.** Ela digita “Ipê”, escolhe “Cliente Ipê · demonstração” e vê dois processos. O telefonema é sobre uma nova consulta. Toca em **Adicionar → Compromisso**, informa “Conversar sobre contrato”, dia e horário. O cliente já está escolhido. Salva e volta ao mesmo ponto. Nenhum processo, assunto ou lançamento é criado por consequência.
3. **Durante a reunião**, anota “Aguardando minuta” no cliente, guarda um PDF e cria a tarefa “Pedir versão assinada” para quinta. Se precisar organizar várias providências juntas, cria o assunto “Revisão de contrato”. Quando surgir um processo, poderá ligá-lo a esse assunto. A cronologia original é preservada.
4. **Na triagem**, abre uma comunicação do DJEN, lê o movimento citado, consulta a certidão, volta ao mesmo evento e registra a providência. Se houver um prazo, confere a fonte, escolhe a data final e confirma. Ao abrir a Agenda, o item permite voltar à publicação exata.
5. **No processo**, registra R$ 1.200 de honorários em três parcelas de R$ 400. O cliente pagador aparece para conferência. Recebe R$ 250 da primeira parcela e registra o valor no dia em que entrou. A tela diz “Faltam R$ 150 desta parcela. Restam R$ 950 do contrato”.
6. **No fim do dia**, registra R$ 80 de despesa do escritório, vê entradas de R$ 250, saídas de R$ 80 e diferença de R$ 170. Se começou o dia com R$ 500 numa conta devidamente configurada, o saldo registrado é R$ 670. Sem valor de abertura, a diferença continua disponível e o saldo aparece como “Informe o saldo inicial”.
7. **No dia seguinte**, encontra a tarefa, o PDF, o prazo e o histórico sem lembrar a tela onde foram cadastrados. Um colega sem acesso financeiro consegue trabalhar no processo sem ver valores protegidos, inclusive nos resultados de busca.

**Critério principal.** Depois de encontrar a pessoa ou o processo, Márcia deve conseguir registrar a próxima ação e voltar ao que fazia sem digitar novamente o nome, o número ou o assunto. A prova será ela completar o roteiro sem instruções do desenvolvedor.

## O que já existe

O levantamento considera a árvore de trabalho local de 13/12/2026, incluindo arquivos ainda sem commit. Não presume que a produção esteja nesta versão. O [plano 12](12_REESTRUTURACAO_VISUAL_LOVABLE.md) registra as evidências locais e o [plano 14](14_PROCESSOS_ATRIBUIDOS_E_HONORARIOS.md) detalha atribuições e honorários. O [registro de pesquisa](02_PESQUISA_EVIDENCIAS.md#12-rotina-jurídica-e-gestão-do-escritório) contém fontes diretas, datas e limites.

| Questão levantada | Base observada no repositório | O que falta demonstrar ou construir |
| --- | --- | --- |
| 1. Compromisso na ficha | `processos.tsx` inicia tarefa; Agenda cria compromissos vinculados e a migração 0046 está local. Atalhos de compromisso nos contextos cliente, assunto e ficha do processo agora estão implementados localmente. | Confirmar persistência e vínculo, sucesso/erro, retorno ao ponto anterior e renderização desktop/celular. P02 e P04. |
| 2. Seleção de vínculo | `TaskContext.tsx` sugere quatro itens ao digitar. `RelationPicker.tsx` muda com a quantidade de opções. `FinanceLinkFields.tsx` usa dois campos. | Comportamento previsível, vínculo explícito, busca além da página e regras de cada contexto. P01 a P03. |
| 3. Busca incompleta | `(tabs)/index.tsx` filtra dados em memória, limita por tipo e corta o conjunto em 12. A navegação passa o termo e filtros. | Encontrar exatamente o item escolhido em qualquer página autorizada, incluindo PDF por metadados. P03. |
| 4. Financeiro repetitivo | Existem atalhos **Ver financeiro**, associação de cliente e processo, planos, resumo e reversão por parcela. A migração 0044 materializa parcelas como receitas. | Criar direto da origem, preservar pagador histórico, diferenciar previsão, recebimento e caixa. P02 e P07 a P10. |
| 5. Arquivos | `0013_private_documents.sql` já tem `matter_id` e `case_id`. O envio em `documents.ts` recebe processo e grava assunto vazio. O app busca processo e abre a nuvem sob demanda. | Habilitar assunto e cliente em envio local, importação, alteração de vínculo, leitura, busca, exportação e recuperação. P06. |
| 6. Formulários | Há `FormDrawer`, entradas acessíveis, mensagens e rascunhos locais. Os tratamentos variam por tela. | Unificar confirmação, falha de rede, conflito, cancelamento e retomada. Reproduzir a falha anterior de foco na despesa. P00 e P01. |
| 7. Listas e números | Tarefas e compromissos são lidos por criação com limite de 100 em `apps/api/src/index.ts`. Hoje usa os vetores recebidos. Financeiro tem resumo próprio e lista filtrável. | Agenda por período, totais sobre todo o escopo, paginação estável e clique em indicador explicável. P03, P04 e P08. |
| 8. Configurações | Menu sob Conta e acesso próprio para integrações e automações já existem. Há diferenças entre perfis e estados de falha. | Auditar textos, acesso direto, latência, chamadas e estados de recuperação em todas as rotas. P01 e P11. |

**Riscos adicionais deduzidos do código, a reproduzir em P00.** Um compromisso criado há meses pode ficar fora da primeira centena mesmo acontecendo hoje. Um cliente com nome repetido pode levar a uma lista filtrada sem indicar qual linha foi escolhida. A soma de receitas exibidas em Hoje pode divergir da soma do escritório ao retornar de uma lista financeira filtrada. Uma resposta lenta de uma sessão anterior pode tentar preencher uma tela já trocada. São hipóteses de teste, sem atribuição de incidente em produção.

**Referência de produto.** Do Astrea, aproveitar a possibilidade de agir na ficha, acompanhar o atendimento antes do processo e transformar uma publicação em trabalho rastreável. Da Conta Azul, aproveitar a separação entre o que vence e o que foi efetivamente recebido, o pagamento parcial, a repetição de despesas e a conferência do extrato. A composição vem do Clearpath/Lovable e a marca do site institucional. Não depender dos fornecedores para executar esses fluxos.

## Ordem das entregas

As linhas são unidades de entrega demonstráveis. A ordem considera risco de perda de dados e dependências. Não representa porcentagem concluída nem compromisso de calendário.

| Estado | ID e prioridade | Depende de | Demonstração que encerra a entrega |
| --- | --- | --- | --- |
| Em andamento | P00 · imediata | Base local | Conjunto sintético reproduz o estado atual e documenta divergências. |
| Em andamento | P01 · imediata | P00 | Pesquisa, confirmação e recuperação iguais em três formulários. |
| Em andamento | P02 · imediata | P01 | Abrir ações de cliente, assunto e processo, salvar e voltar sem perder posição. |
| Em andamento | P03 · imediata | P00, P01 | Selecionar item 137 e abrir o registro correto. Buscar nunca aciona tribunal. |
| Em andamento | P04 · imediata | P02, P03 | Hoje e Agenda incluem o item antigo e coincidem ao abrir o indicador. |
| Em andamento | P05 · imediata | P02 a P04 | Da triagem à providência e de volta à publicação com origem e datas. |
| Em andamento | P06 · primeira versão integrada | P02, P03 | Guardar documento no cliente antes de existir processo. Recuperar e conferir. |
| Em andamento | P07 · primeira versão integrada | P02, P03 | Lançar honorários ou despesa da ficha sem repetir dados. |
| Em andamento | P11 · transversal | Começa em P00 | Fluxos diários sem painéis técnicos ou chamadas de integração por renderização. |
| [ ] | P12-A · aceite da rotina | P00 a P07 e P11 | Revisão humana, regressão, evidências e retorno seguro da primeira versão. |
| [ ] | P08 · gestão de caixa | P07 e P12-A | Baixas parciais, reversão e comparação por mês batem até o centavo. |
| [ ] | P09 · gestão de caixa | P08 | Contas, abertura, transferências, recorrências e conferência mensal. |
| [ ] | P10 · opcional por demanda | P08, P09 e entrevista | Reembolsos, valores de terceiros e importação controlada em entregas independentes. |
| [ ] | P12-B · aceite financeiro | P08, P09 e cada função de P10 habilitada | Conciliação dos exemplos, autorização e restauração demonstradas. |

**Cortes de entrega.** A primeira versão resolve a rotina e permite registrar valores integrais, conforme o comportamento existente. Até P08, não aceitar quitação fictícia de uma parcela parcialmente paga. Até P09, usar “Diferença prevista” para receitas menos despesas abertas e ocultar o saldo bancário. P10 depende de Márcia precisar da função. A opção de não usar banco, automações, Drive ou IA mantém todos os fluxos básicos disponíveis.

## Regras que valem em todas as telas

### Palavras e decisões

| Termo da tela | Como explicá-lo em uma frase | Exemplo sintético |
| --- | --- | --- |
| Cliente | Pessoa ou empresa que o escritório atende. | Cliente Ipê |
| Assunto | Pasta opcional que reúne trabalhos sobre o mesmo tema, com ou sem processo. | Revisão de contrato |
| Processo | Registro judicial ou identificação local que o escritório acompanha. | Processo de demonstração A |
| Tarefa | Algo para fazer e depois marcar como concluído. | Pedir a minuta |
| Compromisso | Um horário reservado, com início e fim. | Reunião na quinta, 14h às 15h |
| Prazo | Data que a advogada conferiu e registrou para uma providência. | Conferir e registrar o vencimento |
| Publicação conferida | Quem revisou o registro no escritório e quando. | Conferida por mim hoje |
| A receber ou a pagar | Valor ainda em aberto. | R$ 150 restantes da primeira parcela |
| Recebido ou pago | Valor registrado como movimentado, com data e responsável. | R$ 250 recebidos em 10/03 |
| Conferido com o extrato | Movimento ligado a uma linha bancária verificada. | Recebimento localizado no extrato |

- Usar **Adicionar** seguido de ações concretas dentro da ficha. Na Agenda, manter **Nova tarefa** ou **Novo compromisso** conforme a visão. Em Financeiro, **Novo lançamento**, com escolha **Receita** ou **Despesa**. Na tela de um lançamento, **Registrar recebimento** ou **Registrar pagamento**. Esconder “baixa”, “tenant”, “owner”, “payload”, “binding”, “cron” e códigos internos do uso diário.
- Exibir uma frase curta para o próximo passo. O detalhe fica em **Como funciona** ou **Ver detalhes**. Manter visíveis a origem oficial, o horário de consulta, uma falha relevante, a confirmação de prazo e os efeitos de ações irreversíveis.
- Um cliente pode ter vários processos. O vínculo principal atual do processo continua único. Destinatários, outros participantes, advogados e responsáveis internos têm papéis distintos. Representar várias pessoas no mesmo caso é decisão futura específica. Nunca inferir representação por nome, inscrição da OAB ou polo.
- Perguntar apenas o que for necessário para concluir. Assunto é sempre opcional na criação direta de tarefa, compromisso, cliente e processo. Nada deve exigir a criação de um processo fictício para receber uma consulta, guardar uma proposta ou marcar reunião.

### Composição, acessibilidade e orientação

- Seguir [plano 12](12_REESTRUTURACAO_VISUAL_LOVABLE.md) e [plano 13](13_REFATORACAO_CLEARPATH_TELA_A_TELA.md). Comparar Hoje D04/M02, acervo D05–D07/M03, ficha D08/M04, painéis D09/D11/D13, Agenda D10–D11/M05, Financeiro D12–D13/M06, Arquivos D14/M07, Pesquisa D15/M08, Conteúdo D16/M09 e acesso/conta D01–D03 e D17–D19/M01 e M10. Em telas inéditas, documentar qual conjunto foi combinado e por quê.
- Usar apenas os tokens de `apps/mobile/src/theme.ts`. Marca MB legível, tipografia editorial nos títulos, vinho na ação principal, dourado para foco e fonte oficial, fundo creme, cartões brancos. Uma ação principal por região, sem fileiras de botões iguais. Identificar ícones por texto acessível. Alvos de 48 pt ou maiores.
- Desktop com painel lateral e celular com painel inferior que cresce até a altura útil. Título, contexto e fechar permanecem localizáveis. Rodapé de confirmação respeita teclado e área segura. Rolar até o primeiro erro. Com zoom ou texto grande, empilhar controles e expandir conteúdo truncado sob demanda.
- Carregamento inicial com logomarca estável no acesso e estrutura de espera na área solicitada. Durante atualização manter dados anteriores identificados. Nenhum valor vira zero por atraso. Evitar saltos de layout, piscar de botões ao voltar do navegador externo e animação quando o sistema pede movimento reduzido.
- Primeiro acesso dá uma opção simples de experimentar, pular e retomar. Nunca abrir vários guias seguidos. Aplicar o [plano 07](07_TOUR_GUIADO_COM_DESTAQUE.md) com máscara que permite interação. No primeiro teste com Márcia, desativar o guia para descobrir onde o texto ou o desenho falha sozinho.


## O que a advogada vê

Estes exemplos em texto orientam a sequência de leitura. O desenho final deve passar pela comparação visual do plano 12. Exibir na tela real apenas o que couber no perfil e no estado do registro.

**Cliente sem processo**

> **Cliente Ipê · demonstração** [Adicionar]<br>
> Próximo compromisso · Amanhã, 14h às 15h<br>
> Conversar sobre contrato [Ver na agenda]<br>
>
> **Para fazer**<br>
> Pedir a minuta · Quinta [Concluir]<br>
>
> **Arquivos** [Ver todos]<br>
> Proposta de demonstração.pdf [Abrir]<br>
>
> Nenhum processo cadastrado. [Adicionar processo]

**Painel aberto pelo cliente**

> **Novo compromisso** [Fechar]<br>
> Cliente Ipê · demonstração [Alterar]<br>
> O que vai acontecer? Conversar sobre contrato<br>
> Dia 10/03/2027 Início 14h00 Fim 15h00<br>
> [Adicionar local ou observação]<br>
> [Agendar compromisso]

Se houver outra reunião no horário, inserir “Já há um compromisso das 14h às 14h30” e links **Rever horário** e **Manter mesmo assim**. Não revelar detalhes de evento que a pessoa não pode consultar. O painel vazio da Agenda troca o cliente preenchido por um campo de pesquisa. O formulário de tarefa usa título e data opcional, sem exigir horário de término.

**Evento na ficha**

> **Juntada de documento**<br>
> Intimação · movimento citado nº 42, de 05/03/2027<br>
> Disponibilizada em 08/03/2027 · DJEN · fonte de demonstração<br>
> Consultada em 09/03/2027 às 8h20 · horário de Brasília<br>
> [Ver documento oficial] [Registrar providência] [Mais]

A ação principal abre tarefa ou revisão de prazo. A conferência tem estado visível. Se a fonte só disponibilizar certidão, usar **Ver certidão oficial**. A linha acima é fictícia e não informa vencimento.

**Cartão após pagamento parcial**

> **Honorários · Contrato de demonstração**<br>
> Recebido R$ 250 de R$ 1.200 Faltam R$ 950<br>
> Parcela 1 de 3 · Vence em 10/03/2027<br>
> Faltam R$ 150 nesta parcela [Registrar recebimento]<br>
> [Ver outras parcelas] [Histórico]

**Comprovante do que foi salvo**

> Recebimento de R$ 250 registrado em 10/03/2027.<br>
> [Ver lançamento] [Corrigir]

“Corrigir” mostra o movimento e o efeito previsto da correção. Em ações financeiras, o histórico continua disponível mesmo depois de a mensagem desaparecer.

## Execução por entrega

### P00 — Medir antes de alterar

1. Ler o [checkpoint](../ai/CURRENT_STATE.md), o [plano mestre](../PLANO_EXECUCAO_MARCIA.md), os guias das pastas e os planos 12 e 14. Registrar a revisão Git, arquivos locais pendentes e quem está trabalhando nas mesmas pastas. Não sobrescrever mudanças paralelas.
2. Separar a demonstração local da base descartável de testes. Montar uma base vazia e uma base sintética criada com esquema anterior à mudança. Aplicar as migrações em ordem e guardar o inventário de versões. Testar também os registros legados com processo e assunto simultâneos.
3. Usar dois escritórios sintéticos, uma responsável e uma pessoa colaboradora em cada, com nomes repetidos entre escritórios. No primeiro, preparar 137 processos, 120 clientes, dois homônimos, um assunto sem cliente, outro com dois processos, um processo sem cliente, um arquivado, registros sem número CNJ e um CNJ sintético válido gerado localmente.
4. Criar 125 tarefas e 125 compromissos. O primeiro registro criado deve acontecer hoje. Incluir uma tarefa antiga vencida, um compromisso cancelado, um compromisso que cruza a meia-noite importado e uma tarefa sem data. Usar relógio de negócio fixo sem travar as animações do painel. Preparar 125 lançamentos, uma parcela vencida e os exemplos financeiros abaixo em escopo isolado.
5. Preparar PDF sintético sem dados reais, etiquetas longas, arquivos de nomes iguais e tipos incompatíveis. Simular DJEN, movimentos, integrações, sessão expirada, rede lenta, ausência de rede e retorno fora de ordem. Bloquear e registrar como falha toda saída dos testes para provedores reais.
6. Registrar por jornada tempo, toques, campos repetidos, requisições por rota e método, leituras D1, resposta visível, foco e retorno. Reproduzir separadamente o foco ao reabrir uma despesa rápida, a troca de cor ao voltar da certidão e a consulta de integrações na abertura de Arquivos. Marcar “não reproduzido” quando pertinente.
7. Salvar em `.local/visual-review/plano-15/P00/` um manifesto, relatórios sanitizados e imagens antes da mudança. Abrir uma linha do quadro de falhas por problema com sequência, esperado, observado, impacto e cenário de regressão. Sem números ou nomes reais, cookies, tokens ou corpos de resposta.

**Saída.** Cada risco tem reprodução, teste planejado ou justificativa documentada. Uma falha de isolamento, total incorreto, perda de rascunho, duplicação de dinheiro ou prazo oculto passa à frente do acabamento visual.

### P01 — Busca de vínculo e formulários

**Locais iniciais.** `apps/mobile/src/components/{TaskContext,RelationPicker,BrowseToolbar,FormDrawer,AccessibleTextInput,DateField,FinanceLinkFields,CourtCaseAssignmentPicker,DjenRecipientPicker}.tsx`, `src/search.ts`, `src/use-link-search.ts` dentro do app. Aproveitar os componentes atuais antes de criar outro.

1. Extrair uma representação comum com tipo, identificador, título, detalhe, estado e motivo de indisponibilidade. Cada tela informa tipos admitidos, seleção atual, se pode remover, se aceita criar e o que acontece ao confirmar. Usar a mesma ordem de elementos nos formulários.
2. **Sem seleção.** Rótulo visível “Vincular a (opcional)”, campo vazio e exemplo “Digite nome, número ou assunto”. Sem cartões sugeridos, sem rolagem para escolher a origem. Toda coleção variável começa pela digitação, mesmo com dois clientes. Preservar botões para escolhas fixas curtas, como Receita e Despesa.
3. **Ao digitar.** Normalizar acentos, espaços, caixa e CNJ com ou sem máscara. Um caractere filtra dados já carregados. A partir de dois, complementar com P03. Mostrar até quatro sugestões no painel, depois **Ver mais**. No celular, manter o resultado escolhido acima do teclado. Não tomar o primeiro item como selecionado.
4. **Resultado.** Exibir tipo, identificação principal e uma linha útil. Exemplo “Processo · Demonstração A” e abaixo “Cliente Ipê · Revisão de contrato”. Diferenciar homônimos por referência autorizada do escritório, como o assunto ou o final de um contato já disponível. Permitir conferir antes de selecionar. Nunca pedir CPF apenas para diferenciar a lista.
5. **Confirmar.** Clique, toque ou Enter sobre a opção ativa. Setas percorrem opções. Escape fecha primeiro a lista e mantém o valor confirmado. Um segundo Escape atua sobre o painel. Tab segue a ordem natural. Leitor de tela ouve a quantidade, seleção e falha. Não capturar teclas durante composição do texto.
6. **Trocar ou remover.** O cartão compacto mostra **Alterar** e **Remover**. Alterar mantém a seleção anterior até a nova confirmação. Sair da busca cancela a troca. Se houver texto sem seleção ao salvar, oferecer “Escolher resultado” ou “Continuar sem vínculo” quando opcional. Se havia vínculo, oferecer “Manter vínculo atual”. Evitar qualquer gravação ambígua.
7. **Ausência de resultado.** Distinguir “Digite mais uma letra”, “Nenhum item encontrado”, “Só conseguimos procurar nos registros carregados” e “Você não pode usar este registro”. Oferecer cadastro rápido apenas onde permitido. Manter o original visível ao criar um cliente. Voltar preenche o cliente recém-criado e devolve foco ao campo seguinte.
8. **Datas e valores.** Aceitar quatro dígitos para horário, colar HH:MM, permitir apagar e corrigir. Validar calendário real e término após início. Datas civis brasileiras na tela e ISO no contrato. Valores em reais com revisão explícita quando ponto ou vírgula tornam o valor ambíguo. Não aceitar truncamento silencioso, valor negativo, zero ou excesso de casas.
9. **Salvar.** Validar também no servidor, apontar o campo, preservar os demais dados e bloquear clique duplo. Só mostrar sucesso após confirmação. A mensagem usa o nome da ação, por exemplo “Compromisso agendado para quinta, às 14h” com **Ver na agenda**. O foco volta ao acionador ou ao novo registro.
10. **Rascunho.** Fechar painel mantém um rascunho por usuário, escritório e ação em memória. Um novo atalho pede continuar, descartar explicitamente ou voltar. Não armazenar textos privados em URL, telemetria ou armazenamento web genérico. Antes de recarregar ou sair com trabalho pendente, avisar quando a plataforma permitir. Explicar quando o navegador exigir nova escolha do arquivo. Encerrar a sessão limpa os dados privados.

| Situação | Texto sugerido | Recuperação |
| --- | --- | --- |
| Campo obrigatório | “Informe o horário de término.” | Focar o campo sem apagar os demais. |
| Sessão expirou | “Entre novamente para continuar.” | Ocultar dados. Só retomar rascunho após confirmar a mesma identidade e o mesmo escritório. |
| Registro mudou | “Outra pessoa alterou este item. Confira antes de salvar.” | Mostrar versão atual e alterações locais. Permitir reaplicar com nova versão. |
| Item arquivado ou sem acesso | “Este vínculo não está disponível. Escolha outro.” | Oferecer trocar ou remover conforme regras. Não revelar outro escritório. |
| Limite temporário | “Aguarde para tentar novamente.” | Respeitar a espera da resposta. Manter formulário utilizável. |
| Resposta perdida após salvar | “Ainda não conseguimos confirmar o registro.” | Consultar a operação ou reenviar com a mesma chave. Não orientar a criar outro. |
| Sem rede | “Sem conexão. Suas alterações ainda não foram salvas.” | Preservar a edição e oferecer nova tentativa. |

**Aceite.** Exercitar tela vazia, uma, quatro, cinco e centenas de opções, homônimos, texto sem seleção, apagar, cancelar troca e reabrir. Cobrir teclado, toque e leitor de tela. Nenhuma requisição para tribunal ou Drive ao digitar.

### P02 — Adicionar a partir do trabalho aberto

**Locais iniciais.** `WorkspaceSearchNavigation.tsx`, `(tabs)/processos.tsx`, `app/processo/[id].tsx`, Agenda, Financeiro, Arquivos e componentes da linha do tempo. Evoluir `useStartTask` e a transferência em memória. A rota de processo delega parte da ficha à tela de Processos.

**Implementação local em 13/12/2026.** Cliente e assunto abrem um resumo expansível. Em **Adicionar**, escolher tarefa ou compromisso. A ficha de processo também oferece os dois atalhos. O vínculo passa por uma chave temporária da sessão. Após salvar, usar **Voltar para onde estava**. Abertura não consulta tribunal. Aceite parcial até validar toda a matriz abaixo.

| Origem | Ação disponível | O que vai preenchido | O que a pessoa ainda decide |
| --- | --- | --- | --- |
| Cliente ativo | Tarefa, compromisso, processo, assunto, lançamento e PDF | Cliente direto | Se quer relacionar a um processo específico. Mostrar só os compatíveis ao buscar. |
| Assunto ativo | Tarefa, compromisso, processo, lançamento e PDF | Assunto e cliente relacionado visível | Se há processo. Para honorários, confirmar o pagador. |
| Processo ativo | Tarefa, compromisso, anotação, lançamento, honorários e PDF | Processo, cliente e assunto associados para leitura | A atividade, o horário, o valor ou o arquivo. |
| Publicação | Ver fonte, criar providência, revisar prazo | Processo e referência imutável à comunicação | Qual providência tomar e se existe vencimento. |
| Dia na Agenda | Tarefa ou compromisso | Data selecionada | Horário, título e vínculo opcional. |
| Hoje | Atalhos existentes e busca | Data apenas quando a ação explicitar “Hoje” | Cliente e processo opcionais, sem reutilizar filtro antigo inadvertidamente. |
| Arquivado | Consultar, abrir histórico, reativar se permitido | Referência histórica | Antes de nova associação, reativar ou escolher outro registro. |

1. Tornar o nome do cliente ou assunto uma entrada para um resumo com **Adicionar**, próximo compromisso, tarefas abertas, processos, arquivos e valores permitidos. Preservar editar, arquivar, reativar e **Ver financeiro**. Colocar ações secundárias em menu acessível. Evitar repetir todas as ações em todas as linhas.
2. Ao tocar **Adicionar**, mostrar os rótulos da matriz no mesmo lugar. Usar uma ação rápida visível e menu para as demais. Duas interações no máximo para chegar ao formulário a partir da ficha. Só exibir as ações que a versão instalada e a sessão suportam. Liberar arquivo e dinheiro junto das respectivas entregas.
3. Transporte proposto em memória por chave opaca de uso único com ação, origem, identificador, versão, data opcional e ponto de retorno. Invalidar por troca de conta, vínculo, escritório ou consumo. Se faltar contexto ao recarregar, avisar e pedir nova escolha antes de salvar. Não carregar nome, texto, documento ou busca na URL.
4. Mostrar no formulário “Para Cliente Ipê” ou “Processo de demonstração A · Cliente Ipê”. Um processo selecionado determina o contexto. Não pedir seleção repetida de cliente e assunto. Com vínculo ausente, mostrar **Vincular cliente** sem impedir uma tarefa sem cliente. Alterar uma atividade não altera automaticamente a ficha.
5. Resolver no servidor os vínculos do escritório. Se cliente direto e cliente do assunto divergirem, sinalizar a diferença, manter o histórico e impedir atribuição financeira implícita. Se a origem mudar enquanto o painel estiver aberto, pedir revisão antes de gravar. Permissões no servidor em toda operação.
6. Ao salvar, atualizar apenas o registro, indicador e resumo afetados. Devolver à mesma visualização, filtro, linha e posição. **Ver na agenda**, **Ver lançamento** ou **Ver arquivo** abre intencionalmente o destino. Ao cancelar, nada é criado. Testar voltar do Android, Escape e clique fora.
7. No atendimento sem processo, começar por **Registrar conversa**, com data, nota e ação opcional. Guardar no cliente ou assunto, com autor e horário. Uma anotação não cria tarefa automaticamente. Permitir ligar o assunto a processo posterior mantendo as notas na origem. Se criar tarefa falhar após salvar a conversa, informar as duas situações e repetir somente a tarefa.

**Aceite.** Rodar cada combinação permitida da matriz com um registro ativo, um arquivado e uma sessão sem privilégio. Testar rascunho interrompido por outro atalho, cadastro rápido cancelado, navegador recarregado e retorno por link. Um usuário pode completar uma reunião sem conhecer o conceito de assunto.

### P03 — Buscar no escritório inteiro e abrir o item certo

**Objetivo.** Localizar um registro fora da primeira página, sem baixar a base inteira nem consultar um tribunal. Reutilizar a consulta local para resposta imediata. No campo global, **Buscar no escritório**. Em Processos, a ação **Consultar tribunal** permanece independente e explícita.

1. Inventariar permissões e campos por tipo. Clientes por nome e contato autorizado, assuntos por título e cliente, processos por número, título, tribunal e cliente, atividades por título, local e contexto, arquivos por nome e contexto, lançamentos por descrição, categoria e vínculos permitidos. Histórico de pesquisa e rascunhos permanecem pesquisáveis no próprio módulo até validar a necessidade global. Excluir texto de PDFs, segredos, notas sensíveis, dados brutos de publicações e arquivos sem autorização.
2. Propor `POST /api/workspace-search` de leitura autenticada com corpo tipado por Zod. Entrada com termo de 2 a 120 caracteres, finalidade de localizar ou vincular, tipos permitidos, escopo de processos, estado, limite e cursor. Sem identificador de escritório ou papel fornecido pelo app. Não registrar corpo nem termo. Resposta privada sem cache compartilhado.
3. Resposta com tipo, ID opaco, título, detalhe mínimo, estado, próximo cursor, cobertura por tipo e horário do resultado. Buscar só itens ativos e vinculáveis em seletores. Na busca global oferecer **Incluir arquivados** e abrir o estado correto. Respeitar a visão de processos selecionada e explicitar o escopo. Não usar filtros de atribuição para substituir autorização.
4. Primeiro prototipar índices por escritório e chaves normalizadas, com CNJ sem máscara e palavras de nomes compostos. Medir busca por prefixo, termo intermediário e acento. Comparar o plano SQL com 137, 1.000 e 10.000 registros sintéticos. Se as leituras crescerem por varredura, testar índice de termos por registro. Qualquer tabela derivada exige manutenção nas mutações, exclusão, reconstrução repetível e conferência das permissões no registro original.
5. Ordenar por igualdade exata, prefixo, demais coincidências, título normalizado, tipo e ID. Usar cursor opaco ligado a termo, filtros, identidade e ordenação. Descartar cursor vencido ou de outra busca. Não perder homônimos. Se houver tipos demais, mostrar grupos compactos com **Ver todos** por tipo. Garantir que resultados financeiros não sejam descartados só porque os grupos anteriores preencheram a tela.
6. Aguardar inicialmente 300 ms de pausa na digitação. Uma consulta por termo estabilizado, cancelar a anterior e ignorar retorno atrasado. Compartilhar pedidos simultâneos iguais. Mesclar por tipo e ID. Limpar resultados ao apagar ou trocar de conta. Reiniciar paginação ao alterar filtro. **Carregar mais** mantém posição e não reconsulta a página anterior.
7. Abrir o ID selecionado. Se estiver fora da lista em memória, carregar o detalhe autorizado sob demanda e destacar a linha ou ficha. Uma pessoa homônima nunca pode ser selecionada por semelhança. Ao voltar, restaurar consulta, escopo e posição sem inserir termos no histórico do navegador.
8. Em falha, manter resultados locais com indicação de cobertura e **Tentar novamente**. Resultado vazio definitivo exige resposta completa. A busca global responde com os tipos em que houve erro temporário, sem indicar a existência de dados privados. Mudança de permissão invalida dados derivados, contagens e cache.

**Aceite.** Pesquisar o registro 137 pelo meio do nome e pelo CNJ com e sem máscara, colar com espaços, escolher o segundo homônimo, recuperar um arquivo já paginado e validar a resposta de usuário sem acesso financeiro. Digitar rapidamente “i”, “ip”, “ipê”, trocar para outro termo e inverter a ordem das respostas. A tela mantém somente a última intenção. Zero chamadas externas.

### P04 — Hoje e Agenda confiáveis

1. Substituir somas locais de páginas por consulta resumida do dia e da carteira autorizada. Proposta `GET /api/today` com data civil e fuso validado. Devolver contagens, três a cinco itens prioritários por grupo, filtros equivalentes, momento da apuração e indicação de falha por seção. Resumo financeiro usa as mesmas regras de P07 e P08. Um resumo indisponível não impede abrir uma tarefa.
2. Ordem em **Hoje**. Primeiro providências vencidas e prazos registrados para hoje, depois horários do dia, publicações pendentes, tarefas sem data ou sem responsável e dinheiro pendente para quem tiver acesso. Em dia vazio mostrar “Seu dia está livre” e **Criar tarefa**. Se faltam fontes, mostrar a pendência antes de usar qualquer mensagem de tranquilidade.
3. Um indicador abre a lista com a mesma regra de data, estado, escritório e visibilidade da soma. Exibir período e **Limpar filtro**. Itens sem data têm grupo próprio. Itens concluídos e cancelados saem da fila, continuam no histórico. Se uma ação concluir a última pendência, levar o foco ao próximo item e anunciar o resultado.
4. Paginar tarefas por situação, data, hora e ID. Buscar compromissos por interseção com o intervalo do calendário, incluindo os que começaram antes da meia-noite. Agregar contagens por dia sobre o intervalo inteiro e trazer detalhes do dia selecionado. Carregar outro mês apenas ao mudar de período. Contar cada item uma vez na lista do dia.
5. Horários de compromissos preservam instante e fuso de criação. Exibir fuso quando divergir do aparelho. Datas sem hora, vencimentos e datas do tribunal permanecem civis. Mostrar início e término. Permitir conflito de horários com aviso e ação de revisar. Não sugerir mudança automática de prazo.
6. Oferecer **Concluir**, **Reabrir**, **Reagendar** e **Cancelar compromisso** conforme tipo e estado. Mover um lembrete não altera um prazo confirmado. Lembretes opcionais e futuras notificações exigem escolha do canal, horário e antecedência. Duplicatas de envio são deduplicadas por evento e destinatário. Falha de notificação preserva o item na Agenda.
7. Para equipe, atribuição de tarefa é uma extensão a validar. Até existir, indicar responsável do processo apenas no contexto. Não afirmar que a tarefa foi delegada. Na extensão, aceitar integrante ativo, filtro **Minhas tarefas**, histórico de troca e fila de itens a reatribuir após saída de membro.

**Aceite.** Um item de hoje criado antes dos 100 mais recentes aparece no indicador e no dia. Trocar o filtro do Financeiro não muda o total do escritório em Hoje. Cobrir virada de mês, fevereiro, fuso diferente, hora inválida, agenda vazia, item cancelado e troca de sessão.


### P05 — Triagem jurídica e linha do tempo

**Base.** [Consultas processuais](09_EXECUCAO_CONSULTAS_PROCESSUAIS.md), [homologação](10_RELATORIO_HOMOLOGACAO_JUDICIAL.md), `DjenDiscoveryPanel`, `CourtCaseDiscoveryQueue`, `DjenRecipientPicker`, `CourtCaseTimeline` e `CourtDeadlineDrawer`. Manter os conectores existentes e testar com respostas sintéticas.

1. Em **Processos**, diferenciar pesquisa interna, **Novo processo** e **Buscar por OAB**. A consulta pela inscrição mostra OAB do perfil, UF e período resumidos. Permitir mudar para a ocasião sem alterar o perfil. Se faltar inscrição, aceitar entrada manual. Manter visível o período e o limite aceito pela versão atual do app. Não atribuir esse limite ao provedor sem evidência.
2. A resposta substitui o formulário pelo resumo “12 processos em 37 publicações” apenas se essas forem as contagens do exemplo. Quando há mais páginas, escrever “12 processos encontrados até aqui” e indicar quais números vêm da fonte. Um CNJ por linha, com tribunal, última data, estado de organização, contagem de comunicações e **Organizar** ou **Abrir ficha**. A fila persistida e a busca corrente compartilham a mesma representação.
3. Organizar abre painel visível na posição atual e foca a decisão. Oferecer escolher cliente existente, aproveitar destinatário visível mediante confirmação, cadastrar só o nome, criar assunto opcional ou manter pendente. Ignorar exige ação clara e permite recuperar. Não sugerir nomes ocultos, marcadores de sigilo ou dados insuficientes. Registrar restrição e permitir conferência autorizada. Não buscar pessoas por cruzamento automático.
4. **Salvar e ir ao próximo** conserva a lista, registra o que deu certo e avança uma linha. Em erro mantém o rascunho do CNJ atual. Um processo já existente no escritório abre sua ficha sem criar cópia. Se o vínculo já for de outra pessoa, exibir o valor atual e pedir revisão. Reabrir pendências lê o banco local do escritório, sem nova chamada ao tribunal.
5. Ficha única com identificação, cliente, responsável, último evento, próxima providência e **Atualizar**. Em seguida, cronologia decrescente com filtro por período e por tipo. Registrar movimentos oficiais, publicações e ações internas com símbolos e origens textuais diferentes. Eventos internos podem ser ocultados com um toque. Abrir detalhes da fonte sob demanda.
6. Para uma comunicação simulada “Intimação referente ao movimento (seq. 42) JUNTADA DE DOCUMENTO (05/03/2027)”, mostrar **Juntada de documento**, “Intimação · seq. 42 · movimento citado em 05/03/2027”, data da disponibilização e fonte. Manter a disponibilização como data de ordenação da comunicação. Usar a ocorrência para movimento próprio, o instante da ação para anotação e o recebimento somente como alternativa identificada. Empates por tipo e identificador estável. Não fabricar hora para data civil.
7. Em **Detalhes**, expor texto original disponível de forma segura, órgão, classe, número da comunicação, situação, cancelamento e destinatários permitidos. Se o resumo não puder ser extraído com confiança, exibir o tipo e um trecho legível. Se o histórico legado não guardou o texto, dizer “Detalhes indisponíveis neste registro”. Não prometer reconstrução. Um novo carregamento autorizado pode completar campos se a fonte ainda os fornecer.
8. Agrupar visualmente comunicações semelhantes apenas quando a chave de comparação for confiável. Manter quantidades, identificadores, certificados e revisão independentes. A mesma sequência com datas ou textos de prazo diferentes exige itens distinguíveis. Uma comunicação que cita um movimento não prova que o conector de movimentos retornou esse evento.
9. Preservar **Marcar como conferida**, **Ver certidão oficial**, **Criar tarefa** e **Criar prazo**. A conferência interna é reversível. Para prazo, apresentar trecho e condições, exigir conferência de data base, unidade, regra e data final. A calculadora indica a regra suportada e limitações de calendário. Se faltarem dados, aceitar data manual conferida. Exigir confirmação da advogada, impedir duplicação por reenvio e gravar origem. Mudança ou cancelamento do texto gera revisão humana do item já confirmado.
10. Uma atualização mostra êxito ou falha por fonte e mantém o último resultado útil. Diferenciar DJEN, movimentos públicos, Domicílio e serviços contratados se habilitados. Fonte vazia, segredo, falta de acesso e indisponibilidade precisam de textos distintos quando a resposta permitir distingui-los. Não afirmar que houve ciência ou que não há outras comunicações. Reprocessar por identificador de origem, sem apagar revisões humanas.

**Aceite.** Simular duas páginas com CNJ repetido, certidões distintas, outra inscrição, nome em sigilo, texto incompleto, comunicação cancelada e segunda página indisponível. Voltar da certidão preserva rolagem e botões. Uma tarefa e um prazo ficam distinguíveis, cada um abre sua origem. Cadastro pelo número e triagem usam o mesmo comportamento de vínculo.

### P06 — Documentos no contexto certo

1. Revisar `apps/api/src/documents.ts`, o importador de nuvem, contratos, exportação e as migrações 0013, 0014, 0026 e 0027. Confirmar se alguma verificação de integridade ou criptografia depende do vínculo antes de alterá-lo. Incorporar `client_id` com integridade por escritório. Reaproveitar os campos de processo e assunto. Decidir a próxima numeração livre só após conferir a árvore vigente.
2. Aceitar um vínculo direto opcional. Se o PDF é do processo, exibir seu assunto e cliente relacionados por leitura. Se é do cliente, não copiar para todos os processos. Na ficha do cliente separar **Do cliente** e **Dos processos e assuntos**. Deduplicar por ID do documento, aplicar permissão antes de contar e indicar a origem. Arquivamento não perde o histórico.
3. Mesmo painel de envio para aparelho, Google Drive e OneDrive. Mostrar arquivo, nome editável, destino e **Guardar PDF**. Respeitar o limite atual de 10 MB. Alterar o PDF durante a seleção não deve apagar um contexto confirmado sem aviso. Trocar o cliente avisa se houver origem incompatível. Nuvem desligada mantém a opção do dispositivo.
4. Validar conteúdo, tamanho, permissão, vínculo e escritório no servidor. Tratar envio interrompido, repetição e objeto órfão. Não mostrar arquivo como disponível antes de confirmar metadados e conteúdo. Em erro permitir repetir com a mesma chave. Para conteúdo idêntico, oferecer **Abrir existente** apenas se autorizado e manter a possibilidade de cópia deliberada com justificativa de uso.
5. **Alterar vínculo** modifica apenas a relação quando permitido. Preservar conteúdo, hash, versões, autoria, auditoria, assinatura e provas anteriores. Quando o contexto estiver protegido por evidência assinada, manter o original e oferecer uma referência secundária autorizada ou revisão manual. Bloquear troca silenciosa de documento assinado.
6. Diferenciar guardar, baixar, compartilhar e assinar. A assinatura disponível deve ser descrita pelo método realmente implementado. Qualquer evolução para assinatura com certificado segue pesquisa e homologação próprias. Mostrar documento, versão, signatário, consentimento e resultado antes de considerar o fluxo concluído.
7. Buscar por nome e contexto, mostrar origem, situação, data, opção de baixar e **Mais**. Restaurar arquivo arquivado sem perder vínculo histórico. Uma mudança de escritório durante o envio descarta a resposta na tela nova.

**Aceite.** Guardar o PDF do atendimento sem processo, reencontrá-lo pelo cliente após recarregar, anexar outro pelo assunto e um terceiro pelo processo. Testar ambas as nuvens simuladas, arquivo vazio, tipo incorreto, limite exato, excesso, usuário sem permissão, falha entre banco e armazenamento, restauração e acesso cruzado negado.

### P07 — Financeiro da rotina

**Base.** Preservar o [plano 14](14_PROCESSOS_ATRIBUIDOS_E_HONORARIOS.md), `FinanceLinkFields`, `HonorariumPlanCard`, `financial-projection.ts`, `honorarium-projection.ts`, `/api/financial-entries`, `/api/financial-summary` e `/api/honorarium-plans`.

1. Abrir em **Visão geral**. Mostrar **A receber**, **A pagar** e **Diferença prevista** com escopo escrito, período e ação para ver os registros. Exibir vencidos com texto além de cor. Na lista, priorizar vencidos, depois hoje, próximos e sem data. Disponibilizar filtro rápido por cliente, processo e estado. Totais devem identificar se acompanham filtros. Não deixar um filtro invisível alterar o resumo em outra tela.
2. **Novo lançamento** pergunta “Vai entrar ou sair dinheiro?”. Mostrar **Receita** e **Despesa**, descrição, valor e situação. Previsto pede vencimento ou “Ainda sem data”. Recebido ou pago pede data efetiva. Se a implementação atual exigir duas operações, garantir recuperação após criação e falha na confirmação, sem recriar o lançamento. Categorias, comprovante e observações ficam em **Mais detalhes**.
3. Na ficha, trazer o contexto atual e focar descrição ou valor. A despesa geral “Internet do escritório” é válida sem cliente. Um lançamento avulso pelo assunto usa o vínculo permitido pelo contrato, com cliente resolvido para conferência. Nunca escolher o primeiro dos vários processos do cliente. Na troca de pagador explicar quais vínculos serão removidos. Não alterar lançamentos antigos ao trocar o cliente atual do processo.
4. **Honorários** abre o modo existente com total, pagador, número de parcelas e primeiro vencimento. Preservar 1 a 36 parcelas positivas, centavos exatos e o dia de referência mensal. R$ 100 em três resulta em R$ 33,33, R$ 33,33 e R$ 33,34. Dia 31 ajusta em fevereiro e retorna a 31 em março. Alteração invalida a prévia antes da gravação. O plano é o agrupador e as parcelas compõem os lançamentos.
5. **Entrada opcional** aparece logo abaixo do total. Permitir informar valor e escolher **Em aberto** ou **Recebida**; ao escolher recebida, pedir **Data recebida**, inicialmente hoje, mas editável. Para entrada aberta, vencimento é opcional. A quantidade de parcelas aplica-se ao saldo que restar. Uma entrada já salva pode ser recebida com data, corrigida, desfeita ou cancelada com confirmação e auditoria. Ela tem linha própria no plano, separada dos contadores mensais. Validada localmente em 23/12/2026 com E2E desktop/celular, incluindo valor, vencimento, recebimento retroativo, correção, reversão, cancelamento, totais, conflito de versão e bloqueio da mudança genérica sem data. Evidências e comparação Clearpath no [plano 12](12_REESTRUTURACAO_VISUAL_LOVABLE.md#entrada-opcional-no-plano-de-honorários--23122026).
6. Mostrar depois de salvar “3 parcelas criadas · primeira em 10/03”. Ao tocar no plano, expandir entrada e parcelas, situação, vencimento e ações. Antes de P08 confirmar a pergunta “Você recebeu os R$ 400 completos?”. Se o valor for menor, explicar que a versão atual mantém a parcela em aberto e não registrar quitação integral. Nunca criar receita avulsa para contornar o saldo de uma parcela.
7. Proteger criação e movimentação contra clique repetido, timeout e edição simultânea. Após confirmação atualizar o cartão, a parcela, os totais e a ficha sem refazer todas as listas. Quem tem acesso apenas ao processo não recebe o resumo reservado, nomes de cobranças, arquivos financeiros, sugestões ou valores em respostas de erro.
8. **Controle de cobrança**, após validar a rotina. Lista de vencidos por cliente, dias em atraso e último contato interno. Permitir **Registrar contato** e **Lembrar depois** sem mudar o vencimento contratual. Minuta de mensagem exige destinatário e revisão. Nunca enviar automaticamente.

**Aceite.** Cobrir a criação a partir de cada origem e do zero, recibo integral, reversão de engano, cliente arquivado, troca de pagador incompatível, R$ 0,01, vírgula decimal, valor inválido, envio duplicado, foco de despesa reaberta e filtro que volta ao escritório. O total do plano entra uma vez.

**Adendo local · entrada em honorários (22/12/2026).** Implementação em andamento nos contratos, D1, API, Financeiro e ficha do processo. O exemplo de referência é R$ 3.000,00 com entrada de R$ 600,00 e seis parcelas de R$ 400,00; a entrada aberta é cobrada como linha única e, quando recebida, sai de **A receber** e entra em **Recebido** pela data informada. Os contadores de parcelas não incluem entrada. Verificar testes e capturas desktop/celular antes de marcar P07 validado. Não houve publicação nem migração remota.

### P08 — Pagamentos parciais e relatórios corretos

**Decisão de projeto sujeita a validação.** Separar a obrigação do movimento de dinheiro. O valor nominal de cada parcela continua registrado. Cada recebimento, pagamento ou reversão tem data, autor, conta quando disponível e referência à obrigação. A tela explica cada número por meio da lista que o compõe.

1. Criar um registro de movimentações financeiras com ID, escritório, lançamento, valor inteiro em centavos, data efetiva, instante de registro, tipo, operação original no estorno, autor e chave de idempotência. Valor positivo com direção determinada pelo tipo. Não sobrescrever o valor original da obrigação para guardar o restante.
2. A chave de repetição identifica escritório, operação e conteúdo. Repetição idêntica devolve a resposta anterior. Uso da mesma chave com dados diferentes gera conflito. Verificar versão e saldo dentro da mesma unidade atômica que grava movimento, atualiza estado e registra auditoria. Se falhar uma condição, nenhuma linha financeira pode sobrar.
3. **Registrar recebimento** oferece primeiro o saldo integral, com opção **Recebi outra quantia**. Mostrar antes de confirmar “Recebendo R$ 250 agora. Ficarão R$ 150 em aberto”. Data efetiva padrão hoje, alterável para o passado conforme política. Valor futuro permanece previsão. Rejeitar excedente ou zero com explicação. Aplicar simetricamente a despesas.
4. **Desfazer** exige selecionar o movimento, exibir o efeito, pedir motivo e criar lançamento inverso ligado ao original. Um mesmo recebimento não pode ser estornado duas vezes. Bloquear alteração destrutiva de parcela que já recebeu dinheiro. Cancelamento de saldo restante preserva a parte paga e exige motivo próprio. Tratar abatimento, multa, juros e taxas em extensão separada. Não converter a diferença automaticamente em desconto.
5. Compatibilidade com 0044. Enquanto houver clientes antigos, manter `planned` para saldo em aberto, `paid` para quitação integral e `cancelled` para cancelamento integral sem movimento líquido. Expor saldos e situação parcial por campos adicionais com contrato versionado. Para saldo perdoado após pagamento parcial, usar encerramento explícito e bloquear a função até que todas as versões envolvidas o representem. Rotas antigas de baixa devem usar a mesma regra atômica ou recusar operações incompatíveis.
6. Migrar somente o que tem evidência. Um item legado pago sem data confiável fica em **Recebidos sem data a revisar**, fora de séries por dia, sem duplicar a dívida. Se for pago mas faltar conta, indicar **Conta a identificar**. Jamais usar a data da migração como recebimento. Comparar quantidades e centavos por escritório antes e depois e manter a execução repetível.
7. No resumo, separar **Em aberto hoje**, **Previsto no período** por vencimento e **Movimentado no período** por data efetiva. Cada cartão abre o detalhe que o compõe. Não somar previsão e realização da mesma obrigação. Mostrar valores sem vencimento em grupo próprio, vencidos de meses anteriores como pendência e alterações posteriores com data de corte. Se não houver histórico para reproduzir uma previsão passada, identificar “Vencimentos cadastrados hoje para o período”.
8. Visão do cliente, assunto ou processo mostra apenas entradas e saídas atribuídas ao escopo. Mostrar margem gerencial por processo só quando ficar claro quais despesas entram, com rótulo **Recebido menos despesas vinculadas**. Não apresentar como lucro fiscal. Exportar CSV somente para usuário autorizado, com período, fuso, filtros, categorias, totais e neutralização de fórmulas em textos livres.

| Exemplo sintético independente | Resultado obrigatório |
| --- | --- |
| R$ 1.200 em 3 parcelas de R$ 400. Primeira vence em 10/03 e as outras em abril e maio. Receber R$ 250 em 10/03. | Primeira parcial com R$ 150, contrato com R$ 950 em aberto, R$ 250 recebidos. Em 11/03 somente R$ 150 vencidos. |
| No caso anterior, receber mais R$ 150 em 02/04. | Março tem vencimento de R$ 400 e entrada de R$ 250. Abril registra entrada de R$ 150. A primeira parcela fica quitada e o contrato tem R$ 800 em aberto. |
| Estornar apenas os R$ 150 no mesmo dia. | A primeira reabre com R$ 150. Saldo do contrato retorna a R$ 950. O histórico mostra as duas operações de abril. |
| Dois usuários tentam receber os últimos R$ 150 simultaneamente. | Um movimento aceito. O outro usuário vê o resultado existente ou uma mensagem de versão alterada. |
| Despesa de R$ 90 sem vencimento, pagamento de R$ 40. | Em aberto R$ 50, sem atraso presumido, saída efetiva de R$ 40. |
| Carteira com dez páginas, busca por cliente e lançamento cancelado. | Resumo agrega todas as páginas permitidas, exclui cancelados da previsão e coincide com a soma das linhas elegíveis. |

**Invariantes.** Em centavos, realizado líquido da obrigação equivale a movimentações confirmadas menos estornos. Saldo em aberto equivale ao nominal menos realizado líquido menos cancelamento de saldo autorizado. Nenhum componente negativo ou superior ao valor admitido. Parcela vence hoje durante todo o dia civil de referência e só passa a vencida no dia seguinte com saldo positivo.

### P09 — Contas e fechamento do mês

1. **Contas e caixa** fica no Financeiro, pois é uma decisão de negócio. Em Configurações ficam eventuais credenciais de bancos. Permitir uma conta simples “Caixa do escritório”, com data de início e saldo de abertura confirmado. Só pedir isso ao habilitar a visão de saldo. Exibir aviso de cobertura enquanto faltarem movimentos ou conta de origem.
2. Saldo registrado até uma data = abertura antes do primeiro movimento coberto + entradas líquidas − saídas líquidas + transferências recebidas − transferências enviadas. Não incluir lançamentos futuros no saldo atual. Movimentos anteriores à abertura não entram outra vez. Saldo projetado parte do saldo registrado na data de corte e soma somente valores ainda abertos contemplados na projeção. Expor vencidos e sem data separadamente, com premissas visíveis.
3. Transferir R$ 100 entre caixa e banco cria duas pontas atômicas vinculadas. As contas mudam em direções opostas e o saldo consolidado permanece igual. Taxa bancária é despesa separada. Impedir transferência para a mesma conta e estorno de uma ponta isolada. Arquivar conta com histórico preserva acesso e exige resolução de pendências.
4. **Repetir despesa** começa mensal, com primeiro vencimento, término ou número limitado de ocorrências e prévia. Uma parcela divide um total contratado. Uma recorrência repete um valor por período. Exemplo de R$ 100 por três meses gera R$ 300. Chave única por série e competência impede duplicatas. Perguntar “Somente esta” ou “Esta e as próximas em aberto”. Proteger as quitadas e preservar exceções manuais.
5. **Conferir mês** abre pendências de conta, movimentações sem data, itens duplicados sugeridos, valores em atraso e diferenças com extrato se disponível. Permitir navegar ao erro e voltar ao mesmo item. Fechamento manual com resumo por conta e categoria, horário, autor e versão. Reabrir com motivo, permissão e trilha. Bloquear alterações retroativas silenciosas no período fechado.
6. Preparar relatório gerencial por mês com recebimentos de honorários, demais entradas, despesas, reembolsos, movimentos de terceiros e pendências. Abrir composição de cada linha. Antes de exportar, exibir quais dados pessoais serão incluídos. Validar categorias e modelo com a responsável e com o profissional contábil se o arquivo for usado para esse fim.

**Aceite.** Abertura R$ 500, recebimento R$ 250, saída R$ 80, transferência interna de R$ 100. Total consolidado R$ 670. Transferência não entra em receita ou despesa. Simular estorno, meses com 28, 29, 30 e 31 dias, série interrompida, fechamento e reabertura.

### P10 — Extensões financeiras independentes

- **P10a · Custas e reembolsos.** Registrar quem adiantou, quem deve reembolsar, processo, comprovante e valor. Quando o escritório paga R$ 80 reembolsáveis, registrar uma saída e um direito de reembolso ligado à despesa. Quando receber R$ 80, encerrar o direito e registrar a entrada em categoria própria. Não inflar honorários. Se o próprio cliente pagou diretamente, não gerar saída do caixa do escritório.
- **P10b · Valores de terceiros.** Entrevistar a advogada antes de habilitar. Separar valor sob guarda, pessoa beneficiária, retenção autorizada documentada, repasse confirmado, comprovantes e saldo pendente. Excluir valores de terceiros de receita própria e do dinheiro disponível para despesas. Exigir revisão humana de cada destinação. Não iniciar pagamento bancário.
- **P10c · Conferência por arquivo.** Começar com extrato sintético CSV, depois OFX se validado. Escolher conta, demonstrar colunas, datas, sinal e total antes de importar. Isolar linhas inválidas, deduplicar arquivo e identificador bancário por conta. Valores iguais no mesmo dia podem ser legítimos. Sugerir correspondência por valor, data e referência, oferecer busca de lançamento existente e exigir confirmação. Conciliar item já recebido não cria nova entrada. Desfazer vínculo não apaga movimento. Importar duas vezes o mesmo arquivo deve acrescentar zero movimentos.
- **P10d · Integração direta, cobrança, documentos fiscais e contabilidade.** Fazer descoberta separada de fornecedor, permissão, custo, reversão, acesso, limites e validação profissional. Só expor uma função que tenha execução e recuperação demonstradas. A primeira versão de gestão financeira funciona sem essas dependências.


### P11 — Separação de configurações e custo de uso

| Área | Pode aparecer | Fica fora da tela de trabalho |
| --- | --- | --- |
| Conta | Perfil, OAB padrão editável, acesso e autenticação em duas etapas | Chaves da aplicação e agendas de servidores |
| Configurações | Integrações, permissões existentes, Central de automações, histórico técnico e recuperação autorizada | Fila diária de tarefas ou decisão sobre o cliente que a advogada representa |
| Processos | Buscar, organizar, consultar agora, fonte, data, resultado parcial e providência | Configuração de credencial, expressão de cron e respostas HTTP |
| Arquivos | Guardar PDF, importar, situação da conexão no momento de usar e alternativa do dispositivo | Tokens e configuração OAuth |
| Financeiro | Categorias, contas, recebimentos e conferência | Segredos bancários e diagnósticos técnicos |
| Pesquisa e Conteúdo | Pesquisas salvas, materiais para revisar, filtros e ação manual | Configuração de provedor de IA ou publicação automática |

1. Revisar textos em `auth.tsx`, `work-api.tsx`, acesso, telas, guias e mensagens de provedores. Separar o código de falha da tradução. “Não conseguimos atualizar agora. Última consulta em …” é suficiente na rotina. Em Configurações, permitir copiar um identificador de atendimento sem dados privados. A pessoa sem acesso administrativo recebe a alternativa disponível.
2. No primeiro uso, mostrar utilidade antes de configuração. Se o perfil tiver OAB, preencher a busca com opção de troca. Sem OAB, sem nuvem ou sem conexão bancária, manter cadastro manual e rotinas independentes. Evitar pedir novamente os mesmos dados a cada tela.
3. Manter automações desativadas por padrão. Ao habilitar, escolher fonte, escopo, fuso, horário e dias. Exibir quantidade elegível, estimativa de consultas, política de paginação, última tentativa, último sucesso, próxima execução e **Pausar**. Nunca ativar por abrir o painel. Permitir retomar só o que faltou após falha.
4. O monitor técnico deve diferenciar tentativa, página e resultado por fonte. Apresentar parâmetros mascarados, código, duração, contagem recebida, importada, repetida e recusada, indicação de cobertura e próximo passo. Sem segredos, nomes ou inteiro teor em logs. Se houver necessidade de detalhe autorizado, ler do registro de domínio com permissão e horário em vez de duplicar o conteúdo no log.
5. Uma consulta por OAB pode reunir diversos números publicados dentro do período coberto. Uma consulta por processo não equivale a uma consulta em lote. Não prometer cobertura ou agrupar requisições sem suporte confirmado. Calcular custo por fonte com unidades reais, páginas, tentativas e limites. Em testes usar somente simulações. Para eventual ensaio externo autorizado, respeitar a instrução vigente de no máximo uma chamada a cada 10 segundos no conjunto, inclusive novas páginas e repetições, e intervalos mais restritivos da fonte. Nenhuma execução externa faz parte deste plano documental.
6. Rever `work-api.tsx` por rota. Separar sessão, dados mínimos da tela e módulos pesados. Um erro de Pesquisa ou Arquivos não deve bloquear login ou Agenda. Reaproveitar dados válidos sem compartilhar estado privado entre usuários. Invalidar pedidos em voo ao sair e ao mudar de escritório. Evitar que uma aba em segundo plano grave uma versão anterior.
7. Atualizar o [controle de requisições no plano 12](12_REESTRUTURACAO_VISUAL_LOVABLE.md) com o resultado antes e depois, por rota e por perfil. Medir número de requisições do navegador, consultas e linhas no D1 e chamadas externas separadamente. Usar os objetivos do [plano 04](04_SEGURANCA_CI_TESTES_OPERACAO.md) como metas internas. Não prometer que o plano gratuito comporta a carga sem medir.

| Ação | Meta de rede da nova implementação |
| --- | --- |
| Renderizar, trocar foco ou abrir menu | Nenhuma mutação, consulta judicial ou consulta a credenciais. Sem repetição por renderização. |
| Abrir vínculo vazio | Zero consultas de busca. Digitar termo estabilizado gera até um pedido ao escritório. |
| Abrir resultado fora da página | Até uma leitura de detalhe para mostrar o essencial. Seções adicionais só ao abrir. |
| Salvar item simples | Uma mutação. Reaproveitar resposta e permitir no máximo uma leitura específica de resumo se indispensável. Nunca recarregar oito listas. |
| Guardar PDF ou importar | Apenas as etapas específicas de seleção, envio e confirmação. Repetição exige identificação da operação. |
| Abrir Arquivos, depois importar | Zero chamadas a integrações ao entrar. Uma consulta inicial de estado quando solicitada por pessoa autorizada. |
| Voltar da certidão | Preservar o ponto da linha do tempo. Zero atualização judicial automática causada pelo retorno. |
| Falha ou sessão vencida | Encerrar espera, limpar indicador e oferecer recuperação. Limitar repetição e impedir ciclos de redirecionamento. |

### P12 — Integração, autorização e lançamento

**P12-A** valida a rotina diária antes de ampliar o módulo financeiro. **P12-B** repete a validação com fechamento e cada extensão habilitada. Uma extensão não homologada fica indisponível sem impedir os demais fluxos.

1. Finalizar contratos e esquema antes de depender de campos novos. Confirmar no banco de destino quais migrações existem, inclusive 0043 a 0046. Nenhuma instrução deste documento autoriza escrita remota. Usar migrações aditivas quando possível, preservar leitura anterior e versionar mudanças incompatíveis. Não reservar número sem verificar migrações de outras sessões.
2. Preparar cópia de segurança por escopo, ensaio de restauração D1 e objetos privados conforme o [roteiro de recuperação](../runbooks/RECUPERACAO_D1_R2.md). Conferir contagens, vínculos, centavos, auditoria, hashes de documentos autorizados e capacidade de descriptografia. Testar registro antigo e novo no mesmo conjunto.
3. Backend resolve usuário e escritório pela sessão. Autorizar busca, detalhe, resumo, exportação e mutação igualmente. Consultas parametrizadas e índices com escritório, estado, data e ID. Preferir validação e escrita atômicas. Nunca aceitar uma associação só porque o cliente enviou um identificador. Negar acesso cruzado sem expor existência, nome, quantidade ou valor.
4. Evoluir os contratos Zod e os adaptadores por funcionalidade. Na API, extrair consultas de busca, resumo do dia e movimentações em módulos isolados conforme cada entrega. Manter rotas antigas compatíveis. No app, manter uma única regra de dinheiro e de formatação temporal por domínio. Evitar reescrita dos módulos já funcionais.
5. Antes da liberação, conferir E2E local, imagens, leitor de tela, teclado, restauração e aceite humano. Validar localmente em base descartável. O histórico registra um staging separado com dados fictícios. Confirmar destinos, bindings, migrações e isolamento antes de qualquer uso remoto. Se o staging ainda existir e seu uso for autorizado, ensaiar nele com dados fictícios e fontes externas desligadas. Não criar outro ambiente por padrão. A produção do app privado exige autorização de publicação específica e ativação progressiva por recurso. Primeiro estruturas compatíveis, depois API, depois app e ativação. Manter site raiz, seu Worker e roteamento institucional intactos.
6. Após liberação autorizada, observar falhas de login, latência, custos e divergências de totais por métricas agregadas sem dados privados. Não usar contas reais nem provocar consultas judiciais como teste automático. Ter o último pacote compatível e a opção de desabilitar escrita em uma função com problema.
7. Suspender a função afetada se houver acesso indevido, registro perdido, duplicidade de valor, prazo omitido, divergência de saldo ou alteração não confirmada do arquivo. Preservar evidência, identificar o último estado íntegro e restaurar primeiro em ambiente isolado. Não apagar movimentos confirmados para reverter código. Uma versão antiga incapaz de ler pagamentos parciais não pode voltar a aceitar quitações.

## Mapa de implementação

Todos os caminhos do app abaixo são relativos a `apps/mobile/`. Toda proposta nova de rota exige atualização de `packages/contracts/src/index.ts`, implantação compatível e teste de autorização. Confirmar nomes e rotas atuais na revisão de trabalho antes de criar módulos.

| Entrega | Entrada e componentes do app | Mudança esperada na API e nos dados |
| --- | --- | --- |
| P00 e P01 | `src/components/FormDrawer.tsx`, `TaskContext.tsx`, `RelationPicker.tsx`, `src/theme.ts` | Caracterizar contratos atuais. Criar um mapeamento tipado de falha para campo, efeito e possibilidade de repetição. |
| P02 | `src/WorkspaceSearchNavigation.tsx`, `app/(tabs)/processos.tsx`, `agenda.tsx`, `financeiro.tsx`, `arquivos.tsx` | Reutilizar criação de atividade. Para notas de cliente ou assunto, evoluir persistência com alvo explícito, autor, auditoria e exportação. |
| P03 | `src/search.ts`, `src/use-link-search.ts`, `src/work-api.tsx`, `app/(tabs)/index.tsx` | Consulta autenticada em `apps/api/src/index.ts` e módulo de busca. Versão de cursor, limite, ordenação, medição de índices e ausência de vazamento. |
| P04 | Hoje, `src/AgendaMonth.tsx`, Agenda e navegação | Resumo de dia, filtros por intervalo e cursor para tarefas e compromissos. Preservar respostas legadas durante transição. |
| P05 | Componentes DJEN, de linha do tempo e de prazo | Reutilizar identificadores de origem e estados de conferência, triagem e prazo. Campos novos só quando faltar evidência necessária ao fluxo. |
| P06 | Arquivos, ações de ficha, importação e seletor compartilhado | `apps/api/src/documents.ts`, origem de importação, validadores de relação, `data-export.ts`, backup e recuperação. |
| P07 | Financeiro, cartão de plano e indicadores de cliente e processo | Consolidar cálculo de resumo, filtros e criação com contexto. Preservar a chave idempotente do plano. |
| P08 a P10 | Tela de recebimento, histórico, relatório e listas por conta | Movimentos e estornos antes de saldo de conta. Adicionar séries e extratos em migrações separadas. Atualizar verificações, auditoria e exportação em cada entrega. |
| P11 e P12 | `src/auth.tsx`, `src/work-api.tsx`, `app/(tabs)/configuracoes.tsx`, `src/CourtJobsSettings.tsx`, `src/IntegrationsSettings.tsx` | Limites por operação, escopo, contagens sanitizadas, flags de recurso e registros de falha. Separar rotas administrativas. |

### Sequência de trabalho segura por mudança

1. Definir um exemplo que falha e um que deve continuar funcionando. Escrever o critério em linguagem da advogada e registrar o estado inicial.
2. Alterar o menor contrato necessário. Para novo campo, definir comportamento de ausência, valor nulo, valor inválido e registro legado. Em edição, campo omitido preserva o valor. Remoção explícita deve ser representável sem ambiguidade.
3. Se houver persistência, preparar migração, índices, verificação de integridade e caminho de retorno. Para cada escrita financeira, registrar a regra de repetição e a versão esperada. Testar o efeito da segunda tentativa antes de colocar a ação no painel.
4. Ligar o formulário ao mesmo caminho de domínio usado nas outras origens. Não duplicar regras de criação para ficha, tela principal e ação rápida. Representar carregamento, zero, sucesso, parcial, falha e conflito.
5. Pedir a Luna a regressão da mudança e a comparação com o registro anterior. O principal resolve a causa, revisa a evidência e registra o que ficou descoberto. Não enfraquecer asserções para transformar erro em aprovação.
6. Encerrar a entrega com arquivos, contratos, migrações e evidências associados ao ID. Evitar misturar uma mudança de migração, refatoração extensa de UI e correção não relacionada no mesmo conjunto de revisão.

## Roteiro de aceite

### Matriz mínima de regressão

Usar uma preparação independente por cenário e escritório. Registrar resposta esperada no banco, na API e na tela depois de recarregar. Um clique bem-sucedido isolado não comprova persistência.

| ID | Ação do teste | Resultado indispensável |
| --- | --- | --- |
| V01 | Entrar com rede lenta, abrir rota privada, senha curta na criação, sessão inválida e recuperação | Marca estável, erro no campo, sem tela de login duplicada ou espera infinita. |
| V02 | Abrir tarefa e compromisso pelas três origens | Seis fluxos. Vínculo correto na leitura e no calendário. Voltar restaura a origem. |
| V03 | Digitar, selecionar, alterar, cancelar alteração, apagar e salvar | Nenhuma sugestão ao abrir. Nunca trocar por perder foco. Remoção intencional sobrevive à recarga. |
| V04 | Receber respostas em ordem inversa e abrir o segundo homônimo na página seguinte | Só o último termo prevalece. ID exato e escopo correto. |
| V05 | Mudar de sessão, escritório ou permissão durante busca e upload | Respostas antigas não aparecem. Cache, rascunhos e detalhes restritos respeitam a identidade. |
| V06 | Inserir obrigação antiga, tarefa sem data e compromisso criado há mais de 100 entradas | Item antigo aparece no indicador correto, compromisso no dia certo e tarefa sem data sem atraso inventado. |
| V07 | Interromper formulário com botão Voltar, Escape, guia, teclado e outro atalho | Retomar ou descartar conscientemente. O foco retorna ao controle correto. |
| V08 | Duplo toque, timeout após gravação, sessão expirada, edição concorrente e item arquivado | Um efeito no banco, explicação e tentativa segura. Erro não apaga campos. |
| V09 | Buscar OAB com páginas sobrepostas, dados incompletos, nomes ocultos e erro em página seguinte | Um resultado por CNJ, cobertura parcial, nenhuma pessoa inferida e rascunho preservado. |
| V10 | Abrir fonte, voltar, revisar duas comunicações do mesmo movimento, criar prazo e cancelar a publicação simulada | Datas e certidões independentes, prazo sujeito a revisão, sem mudança automática ou botões piscando. |
| V11 | Enviar e importar PDF por cada origem, arquivar, restaurar, baixar e verificar assinatura existente | Conteúdo íntegro, contexto correto, arquivos protegidos e origem preservada. |
| V12 | Entrar em Arquivos com conexão desligada e com falha transitória | Abertura sem ler credenciais. Alternativa local sempre disponível. Repetir somente quando fizer sentido. |
| V13 | Criar receita, despesa e plano pela ficha, editar um avulso e reabrir despesa rápida | Pagador, foco, datas e centavos corretos. Uma única soma por parcela. |
| V14 | Executar todos os exemplos de P08, inclusive concorrência e dados legados | Mesmo valor até o centavo no detalhe, resumo, carteira e exportação. |
| V15 | Programar despesas repetidas, mudar uma, transferir e fechar mês | Sem parcela duplicada, sem alteração de quitadas e sem entrada fictícia na transferência. |
| V16 | Reimportar arquivo com duas operações legítimas do mesmo valor | Nenhuma duplicação. Casos ambíguos permanecem para conferência. Obrigatório ao habilitar P10c. |
| V17 | Acessar valores e operações técnicas com pessoa colaboradora, por URL e chamada direta | Respeitar regras de acesso também em indicadores, nomes, contagens e exportação. |
| V18 | Abrir configurações, alternar agendamento simulado, pausá-lo e repetir o mesmo evento | Inicialmente desligado. Nada externo. Nenhum trabalho duplicado ou execução após pausa fora do que já estava em andamento. |
| V19 | Conferir login, Conta, pesquisa salva, rascunho de conteúdo, guia e navegação em telas pequenas | Rotas existentes e marca preservadas. Nenhuma publicação externa. |
| V20 | Repetir os fluxos com teclado, zoom de 200%, dimensão reduzida e leitor de tela | Sem corte de ação, foco perdido ou dependência exclusiva de cor. |
| V21 | Aplicar migrações em bases vazia e antiga, exportar, restaurar e comparar | Sem perda de dados, vínculo órfão ou centavo divergente. |
| V22 | Registrar tráfego de cada ação de P11 e abrir site público de teste | Sem consultas redundantes, vazamento de dados privados, alteração de rota ou asset público. |

### Como conferir com Márcia

Conduzir uma sessão de 30 minutos com dados inventados. Entregar o aparelho sem indicar onde tocar. O observador registra tempo, primeira escolha, voltas, correções e perguntas. Não gravar a tela com informações reais. Testar na web e repetir os pontos críticos em celular.

| Pedido lido à participante | Meta inicial proposta |
| --- | --- |
| “Marque uma reunião amanhã às 14h com o Cliente Ipê. Ele ainda não tem processo.” | Até 45 s, nenhuma entidade artificial. |
| “Encontre o segundo cliente de mesmo nome e guarde a proposta dele.” | Até 60 s, arquivo na pessoa certa. |
| “Você está no processo. Lembre-se de pedir um documento na quinta.” | Até 20 s, nenhum dado redigitado do processo. |
| “Descubra o que aconteceu nesta publicação e mostre onde conferir.” | Até 45 s para encontrar a fonte. Tempo de análise jurídica livre. |
| “Separe o que vence hoje do que ainda precisa de conferência.” | Até 30 s e nenhuma confusão entre registro interno e prazo. |
| “Registre três parcelas, receba apenas R$ 250 e diga quanto falta.” | Até 90 s depois de P08. Resposta exata com saldo da parcela e do contrato. |
| “Quanto entrou, quanto saiu e quanto está disponível?” | Até 30 s depois de P09. Distinguir falta de saldo inicial de saldo zero. |
| “Você escolheu a pessoa errada. Corrija sem perder o texto.” | Até 20 s. Sem ajuda e sem duplicidade. |

São metas de projeto a calibrar, não resultados medidos. Para P12-A, executar as seis jornadas disponíveis. Para P12-B, as oito. Exigir conclusão sem instrução das jornadas críticas de identidade, prazo, valor e recuperação. Dificuldade recorrente em nome, posição ou sequência vira correção do fluxo. Repetir após o ajuste. Se a pessoa pedir um tutorial para poder salvar, rever primeiro o formulário.

### Execução com Luna xhigh

- Aplicar [Agents.md](../../Agents.md). O principal implementa, resolve decisões e revisa achados. Para validação, conferir modelo e delegar em segundo plano a uma Luna xhigh. Outra só para verificação genuinamente independente, com diretório, base e portas próprios. Sem modelo disponível, seguir a regra de autorização do projeto.
- A cada entrega, executar verificações atingidas. Antes de P12, repetir a suíte integrada sobre a versão candidata. Usar Node e pnpm fixados no repositório, ler `e2e/AGENTS.md`, `playwright.config.ts` e scripts da revisão em uso. Não reutilizar a base da demonstração, disparar GitHub Actions ou gastar minutos com E2E redundante.
- Comandos de referência para as próximas implementações, sem execução nesta rodada documental. Quando houver alterações no app, conferir também a exportação e o orçamento do bundle. Os comandos de navegador pressupõem ambiente local isolado e dependências preparadas.

```sh
pnpm --filter @marcia/contracts typecheck
pnpm --filter @marcia/api typecheck
pnpm run test:api
pnpm --filter @marcia/api build
pnpm --filter @marcia/mobile typecheck
pnpm --filter @marcia/mobile lint
pnpm --filter @marcia/mobile export:web
pnpm check:mobile-bundle
pnpm lint
pnpm run typecheck:e2e
git diff --check
pnpm run e2e:web:build
pnpm exec playwright test --project=desktop-chromium --project=mobile-chromium
MARCIA_E2E_WORKSPACE_TEST_MATCH='**/honorarios-financeiro.spec.ts' pnpm exec playwright test --project=desktop-chromium --project=mobile-chromium
```

- O padrão atual de Playwright seleciona a suíte `workspace.spec.ts` para o escritório. Repetir a seleção explícita de arquivo para `process-assignments.spec.ts`, `oab-assignment.spec.ts`, `frente-b-network.spec.ts` e novas suítes pequenas de busca, agenda, arquivos e caixa. Incluir `pnpm e2e:auth` quando a sessão mudar e `pnpm exec playwright test --project=public-site-chromium` no aceite de isolamento. Usar servidores simulados nas integrações e conferir se cada seleção realmente encontrou testes.
- Guardar comparação da mesma ação antes e depois em 1440 × 900 e 390 × 844, além de 360 × 740 para teclado, painel, calendário e textos extensos. Comparar com a captura Clearpath correspondente, explicar diferenças intencionais, manter logo institucional. Tela de navegador estreita não encerra o aceite Android nativo. Fazer a rodada Android em dispositivo ou emulador adequado. iOS aguarda solicitação manual. Não usar execução agregada que o inclua.
- Artefatos em `.local/visual-review/plano-15/<ID>/<rodada>/`. Registrar versão, cenário, referência, tamanho, arquivo, diferença observada, número de chamadas, comando, resultado e pendência. Nunca publicar dados privados. Vincular o manifesto ao plano 12 e resumir resultados reais no mestre e checkpoint.

## Como retomar

### Publicação de 15/12/2026

A interface web e a API da rodada atual foram publicadas juntas no Worker `marcia-escritorio-prod`. A versão `6f67ec27-0cb3-4ecf-acb3-e500f7cec86e` recebe 100% do tráfego. O D1 recebeu as migrações 0043 a 0047 e manteve as contagens das tabelas conferidas. O armazenamento para envio de PDFs segue pendente em produção. A verificação pública confirmou a página Clientes com o HTML do novo export, a disponibilidade da API e a exigência de sessão para a ficha. As evidências e o ponto de recuperação estão em `.local/release-app-producao/`.

### Área Clientes

- A lista tem busca por nome ou contato, filtros de ativos e arquivados, cadastro e linhas com iniciais. Os indicadores da lista usam os registros já carregados. A ficha mostra as contagens do escritório para aquele cliente, inclusive vínculos fora da visão atual de Processos.
- A ficha reúne contatos, assuntos, processos, tarefas em aberto, compromissos futuros e arquivos. Oferece ações com vínculo preenchido para tarefa, compromisso e PDF. Financeiro continua condicionado à permissão existente. Clientes arquivados mantêm o histórico e podem ser reativados.
- A busca de Hoje leva à ficha pelo ID. No desktop, Clientes fica ao lado das demais áreas na lateral. No telefone, fica em Mais áreas. O resumo no acervo oferece a ficha completa e continua usando o mesmo formulário.
- `GET /api/clients/{id}/overview` é privado por escritório, resolve vínculos diretos e pelo assunto, e exclui processos e atividades removidas. A primeira leitura devolve até vinte itens por grupo. Paginação lê somente o grupo solicitado. Arquivos são consultados ao expandir sua seção. A demonstração usa exemplos em memória.
- **Referência visual.** Clearpath D07/M03, capturas `08-clientes-lista` no índice público. Busca, filtros, avatar, linha com metadados e formulário recolhido foram reaproveitados como padrão visual. A navegação própria e a ficha com ações são mudanças intencionais. Evidências em `.local/visual-review/clientes/`. Passaram verificação de tipos, lint mobile e exportação web. A validação com D1 descartável confirmou a abertura da ficha nos dois tamanhos, cadastro com ida direta à ficha, tarefa vinculada, segunda página de tarefas e HTTP 401 no endpoint sem sessão. O teste focado confirmou que **Voltar para onde estava** após salvar a tarefa retorna à mesma ficha e mostra a tarefa, com evidência em `agenda-return-summary.json`.

### Fechamento da rodada em 14/12/2026

- **P03, P06, P07 e P11, validação local parcial.** Em Chrome desktop e móvel passaram as buscas de atividade, PDF e lançamento, o filtro de processo por pagador e a regressão de honorários. O teste de honorários antes exigia varrer a lista de processos. Agora aguarda o resumo e garante zero GET de processos com `scope=all` até selecionar o processo. Resultado final em `P07/manifest.json`, 2 de 2. Passaram export web, verificação de tipos de contratos, API, mobile e E2E, lint mobile e verificação de espaços no diff.
- **Retomar em P06.** Criar nove PDFs sintéticos relacionados, abrir e paginar pela própria ficha de processo e assunto, arquivar o último e restaurar com o histórico intacto. Confirmar que a ação não dispara releitura geral. Depois exercitar interrupção de envio e repetição antes de implementar a alteração auditável de vínculo. Não alterar o contexto de provas assinadas. Ver pendências de P01 a P07 e P11 abaixo. Nenhuma liberação remota, rodada Android nativa ou conclusão do aceite P12-A.

### Evidências locais em 13/12/2026

A base de evidências é `.local/visual-review/plano-15/`, fora do Git. Os três trabalhos de validação usam Luna xhigh. Nenhum deles autoriza publicação ou substitui o aceite da advogada.

| Frente | Implementação e evidência | O que falta confirmar |
| --- | --- | --- |
| P00, P03 e P04 | `e2e/plano15-p00.spec.ts` monta 137 processos e 125 tarefas e compromissos por escritório. Hoje e calendário encontraram registros anteriores à primeira página. O D1 recusou o padrão GLOB expandido em “P00 tarefa”. Agenda e acervo passaram a usar `instr` com termos literais e tratamento de acentos. A edição de um registro antigo valida estado e versão na API. Nos dois navegadores passaram as cinco páginas, a edição dos itens antigos, os acentos, a abertura da ficha 137 e a busca de tarefa e compromisso antigos em Hoje. Manifestos e capturas em `P00/playwright/final-*`. A rodada complementar `e2e/plano15-p00-finance-search.spec.ts` passou nos dois navegadores. Em uma base com 137 processos, a primeira página tinha 50. O processo 137 abriu pela busca sem outro GET da lista. A pesquisa no Financeiro enviou o filtro do pagador correto e selecionou o processo. A API omitiu o resultado para outro cliente. | Medir leitura em escala, concorrência de respostas e retorno ao ponto anterior da busca. |
| P01 e P02 | Os manifestos em `P02/final/round-3/` (cliente e assunto) e `round-4/` (processo) registram criação de compromisso e persistência em desktop e celular. O vínculo do processo aparece antes da digitação, continua ao salvar e **Voltar para onde estava** restaura a ficha. Em `round-5/manifest.json`, um compromisso em conflito preservou título, notas, data e horários. O alerta ficava abaixo da dobra. A ação de manter o horário, erros e confirmações de descarte passaram ao rodapé fixo do painel. Em `round-6/manifest.json`, o alerta e **Manter mesmo assim** ficaram visíveis sem rolar no celular. Nenhum POST antes de confirmar, um único 201 depois e persistência na leitura seguinte. O tour pendente redirecionava para Hoje ao montar a Agenda. A correção e o teste de abertura direta, retomada e navegação do tour passaram nos dois navegadores. | Repetir a matriz completa de interrupção e retomada dos três formulários, inclusive expiração de sessão. |
| P05 | **Salvar e ir ao próximo** muda o pré-cadastro somente após sucesso. Tarefa e prazo abrem uma publicação pela associação salva, com opção de voltar à cronologia. Hoje D04/M02 destaca até três processos ativos com publicações de produção pendentes no D1. O atalho abre a ficha D08/M04 filtrada. A conferência é interna, reversível e independente da criação de prazo. No teste `plano15-review.spec.ts` a fixture local usa dias diferentes por navegador para que tarefas da outra execução não confundam o seletor. O calendário D10–D11/M05 abre a origem também após a conferência. | Ensaiar a fila e as origens em fixtures com restrição, cancelamento, registros antigos e paginação. |
| P06 | A Luna confirmou em D1 e R2 locais a migração 0047, as quatro proteções do vínculo de cliente, upload por cliente e assunto, contexto, arquivo arquivado e isolamento de lista, download, mudança de estado e vínculo cruzado. Evidência em `documents-e2e-retry.log`. O envio pela ficha do cliente foi confirmado na interface móvel em `P02/final/round-3/manifest.json`. A API das pastas passou com filtro de cliente direto, relacionado, assunto, arquivo arquivado, escritório isolado e rejeição de filtros repetidos ou misturados. Em `P06/round-3/` passaram os quatro fluxos de abertura de PDF direto e do assunto em 1440 × 900 e 390 × 844. Cada grupo e cada seleção fez um GET sem solicitação externa. | Revalidar a paginação e a retirada da releitura após arquivar. Nuvens simuladas, recuperação, troca de vínculo e duplicação ainda exigem cobertura. |
| P07 | Lançamento pela ficha, filtros de receitas e despesas em aberto, diferença prevista e confirmação de quitação integral. Pelo assunto, o atalho usa o cliente associado. A suíte `e2e/honorarios-financeiro.spec.ts` passou no Chromium desktop e móvel com D1 local. A rodada `P02/final/round-5/` conferiu o cliente do assunto antes de digitar e na resposta 201, no celular. | Verificar troca de contexto, revisão de cobrança e casos financeiros de V01 a V22. Sem baixa parcial. |
| P11 | O teste `plano15-review.spec.ts` passou nos dois navegadores. O início não buscou Pesquisa nem Conteúdo. Abrir a fila e a origem do calendário não chamou `/sync`. As leituras JSON têm limite de espera e as gravações sem confirmação pedem conferência. | Medir a rede da versão integrada, cobertura por rota, outras leituras de inicialização e falhas de sessão. |

**Custo do Financeiro.** Antes, a abertura disparava uma leitura de processos por página do escritório. A lista e a ficha agora aproveitam os dados da página de lançamentos. No formulário, o seletor reutiliza processos disponíveis e, quando o acervo está incompleto, consulta pelo texto estabilizado. O pagador restringe a pesquisa do processo e a verificação de compatibilidade continua no servidor. O filtro de atribuição da aba Processos continua na busca de Hoje. A troca de página financeira deixa de invalidar os totais. O retorno de criação de plano e o de ajuste de vencimento atualizam a lista na tela. Ao mudar a situação de uma parcela, só a tela de origem relê o plano. Ainda medir com acervos maiores, lentidão e troca de aba.

**Evidências da busca de Hoje.** `e2e/plano15-search-files-finance.spec.ts` passou no Chrome do sistema em desktop e celular. A busca retornou um PDF e uma receita sintéticos, abriu cada item pelo ID e permitiu voltar para a lista completa. As asserções de papel e de isolamento são executadas no desktop, pois o login sintético repetido no mesmo IP provocou 429. O colaborador não obteve a receita reservada por busca ou por ID. Uma segunda conta em outro escritório não obteve nenhum dos itens por busca ou por ID. Relatório em `P03/search-files-finance-report.md`. A rodada de PDF por ficha em `P06/round-3/` cobre a abertura a partir do cliente. Falta reproduzir pelas próprias fichas de assunto e processo, com mais de oito documentos.

**Roteiro para repetir e ampliar.** Em Hoje, pesquisar por nome e abrir um lançamento ou arquivo localizado fora da página inicial. Usar **Ver todos os lançamentos** ou **Ver todos os arquivos** para sair do recorte. Na ficha expandida, abrir **Arquivos do cliente**, alternar **Do cliente** e **Dos processos e assuntos**, conferir contexto, abrir o PDF em Arquivos e voltar. Repetir por assunto e processo. Cada abertura pede metadados apenas do vínculo, oito de cada vez. A consulta de arquivados é opcional. Conferir filtro vazio, troca rápida entre grupos, papel, troca de escritório e falha na página seguinte. Na edição financeira, selecionar cliente, digitar o processo antigo e conferir o vínculo antes de salvar. A API já filtra pelo cliente e o seletor só precisa carregar um detalhe ausente. Não contabilizar esta ampliação como aceita sem os resultados da rodada.

**Verificações locais.** Relatório e capturas complementares em `.local/visual-review/p07-p11/report.md`. Os typechecks de contratos, API, mobile e E2E passaram, assim como lint mobile, 14 testes unitários móveis focados e `git diff --check`. O lint da raiz terminou com 24 avisos de `react-refresh/only-export-components` e nenhum erro. As jornadas de honorários, conferência do DJEN e tour passaram em desktop e celular. A suíte de documentos passou contra D1/R2 locais. A cobertura de Hoje verifica a ausência de chamadas iniciais, sem exercitar especificamente a abertura de Conteúdo. A exportação web usada pelos testes tem o endereço da API local incorporado. Se trocar a porta do Worker, refazer a exportação para essa porta antes de iniciar o Playwright.

**Agora.** Revisar as evidências acima antes de ampliar a matriz. Os endpoints novos são `POST /api/workspace-search`, `GET /api/workspace-record/{client|matter}/{id}` e `POST /api/agenda-window`. Este último substitui a proposta de um GET separado para Hoje. Usa datas civis e instantes em intervalo semiaberto. Modos today, calendar, conflicts, tasks e appointments. As listas de tarefas e compromissos usam páginas de 30 quando a carga inicial atinge 100 itens. As buscas não interpretam caracteres como * e ? como curingas. Os seletores diferenciam clientes homônimos já carregados por contato disponível e final do identificador. A busca de Hoje consulta clientes, assuntos, processos, tarefas, compromissos, arquivos e lançamentos em páginas de 16. O seletor de vínculos aceita apenas as três primeiras categorias e registros ativos. O cursor depende da consulta e da sessão de trabalho por escritório e usuário. A Agenda aceita `itemId` em tarefas ou compromissos. Abertura de lançamento usa `entryId` e de arquivo usa `itemId`. Só o ID opaco e a visão navegam pela URL, o termo fica em memória. A API cruza papel, escritório e vínculo antes de retornar resultados. Busca do Financeiro aceita filtro por cliente do processo sem paginar todo o acervo. Pesquisa jurídica e Conteúdo continuam em seus próprios módulos. Medir o custo da busca em escala, cobertura de homônimos e restauração de foco. A migração 0047 acrescenta cliente ao documento. A criptografia mantém escritório e documento como dados autenticados. Antes de liberar, verificar cópia, restauração, histórico, permissões, nuvens simuladas e a matriz P12-A.

**Decisões para ouvir durante a demonstração.** Márcia entende “Assunto” ou prefere “Pasta”? O início do dia deve destacar prazos ou reuniões? A pessoa que paga pode ser diferente do cliente principal? Há representação conjunta frequente? O escritório movimenta valores de terceiros? Usa caixa físico, contas bancárias separadas ou recorrências? Qual relatório é pedido pelo contador? Qual canal e antecedência deseja para lembretes? Registrar respostas com data e ajustar as entregas afetadas. Até lá, manter assunto opcional, pagador confirmado compatível com o cadastro, vínculo principal único e extensões bancárias desligadas.

**Evolução posterior.** Depois das jornadas básicas, avaliar modelos de tarefas por tipo de atendimento com prévia e seleção, tempo trabalhado por caso, calendário externo com controle de duplicidade, relatórios de andamento para o cliente com revisão de destinatário, assinatura avançada, pesquisa jurídica assistida e chat com fontes. IA deve respeitar autorização por documento, apresentar fonte e data, reconhecer ausência de evidência, permitir revisão e desligamento. Sem decisão de prazo, envio, movimentação financeira ou publicação por inferência. Usar os planos 02, 03 e 04 antes de habilitar qualquer fornecedor. Só priorizar uma extensão se resolver um problema observado.

**Registro obrigatório ao pausar.** Atualizar a linha correspondente na ordem das entregas e escrever uma entrada curta com data, ID, estado (proposto, em curso, bloqueado, validado localmente ou publicado), arquivos e migrações, cenários que passaram, o que falhou, caminho das evidências e próxima ação literal. Registrar diferenças entre código local, base local, ambiente remoto e aceite humano. Atualizar o [mestre](../PLANO_EXECUCAO_MARCIA.md) e o [checkpoint](../ai/CURRENT_STATE.md) sem transcrever o plano inteiro.
