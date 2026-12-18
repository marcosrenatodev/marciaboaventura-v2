# Lista de revisão visual e de formulários

Use o [plano 12](12_REESTRUTURACAO_VISUAL_LOVABLE.md) para composição e comportamento e preserve a marca institucional nos novos campos.

**Estado** · Revisão inicial do código concluída. As caixas abaixo indicam correções e verificações pendentes. Os exemplos de teste devem usar dados fictícios.

## P1 · Busca por OAB em Processos

- [ ] Trocar o campo de texto da UF por um seletor com as 27 opções válidas. Mostrar sigla e nome, com busca por ambos. Deixar a pessoa escolher explicitamente a UF da inscrição.
- [ ] Abrir com **Últimos 30 dias** selecionado. Oferecer calendário em **Personalizar período**, com datas exibidas em **DD/MM/AAAA** e enviadas à API em `AAAA-MM-DD`. Mostrar também a data no padrão brasileiro no resumo e nos resultados.
- [ ] Colocar a validação junto de cada campo. Usar mensagens como **Informe o número da OAB**, **Selecione a UF da inscrição**, **A data final precisa ser igual ou posterior à inicial** e **Escolha um período de até 365 dias**. Manter os valores digitados e levar o foco ao primeiro erro ao enviar.
- [ ] Conferir período de um dia, limite inclusivo de 365 dias, intervalo invertido, virada de mês, data inexistente e número de OAB vazio ou inválido. Confirmar que entrada inválida não faz consulta e que as falhas do DJEN aparecem separadas dos erros do formulário.
- [ ] Reproduzir a repetição visual vista na captura com o painel aberto e durante a rolagem. O código atual declara uma instância do painel na tela. Conferir captura normal e DOM para descobrir se há duplicação real ou repetição produzida pela captura longa.

## P1 · Autocomplete de tribunal no cadastro de processo

- [ ] Usar um campo **Tribunal** com sugestões abaixo, abertas ao clicar ou focar. Mostrar **TJPR**, **TJSC**, **TJRS** e **TRF4** entre as primeiras opções antes de digitar. Filtrar por sigla ou parte do nome, ignorando maiúsculas e acentos.
- [ ] Permitir tocar numa sugestão ou usar setas, Enter e Esc no desktop. Manter rótulo, foco visível, estado expandido, opção ativa anunciada ao leitor de tela e mensagem quando nenhum tribunal corresponder.
- [ ] Ao selecionar tribunal conhecido, mostrar a jurisdição preenchida. Deixar **Outro tribunal** como última opção, inclusive quando a busca estiver vazia, e pedir nome e estado ou região uma única vez. Preservar a edição de tribunais personalizados já cadastrados.
- [ ] Atualizar o destaque do tour de Processos para o campo novo. Conferir abertura por **Novo processo**, busca por sigla e nome, seleção por teclado e toque, jurisdição preenchida, opção personalizada, edição e manutenção do atalho para o portal quando disponível.

## P2 · Datas, horários e valores nos demais formulários

- [ ] **Agenda:** usar o mesmo seletor de data para tarefas e compromissos. Ao abrir pelo calendário, pré-preencher o dia selecionado. Permitir escolher início e término em formato de 24 horas e indicar o fuso em linguagem simples. Preservar tarefa sem data quando o campo for opcional.
- [ ] **Prazo a partir do DJEN:** oferecer calendário para data base e vencimento. Exibir a data citada pela fonte separadamente da data conferida e manter a confirmação explícita da advogada antes de gravar na Agenda.
- [ ] **Financeiro:** disponibilizar calendário para vencimento opcional. Aceitar digitação e colagem de valores como `1.250,00`, exibir moeda em padrão brasileiro e preservar centavos exatos. Validar valores ambíguos ou inválidos junto ao campo.
- [ ] **Padrão compartilhado:** usar rótulos persistentes, indicação de campos opcionais, controles adequados ao dado e mensagens específicas. Conferir digitação, colagem, teclado, toque, leitor de tela e zoom. Reaproveitar os seletores entre telas.

## Verificação de fechamento

- [ ] Conferir os formulários renderizados no desktop e em viewport móvel, incluindo erro, envio, retorno da API e preservação de rascunho. Exercitar a consulta por OAB com fixture sintética, sem consultar o DJEN durante o teste.
- [ ] Verificar no export web de produção que a primeira etapa do tour destaca **Nova tarefa** e que o console não registra React #418. Há uma correção local anterior com TypeScript, lint e export aprovados. A confirmação visual no navegador ficou pendente.

**Próxima ação** · Implementar seletor de UF e período na busca por OAB, montar o autocomplete de tribunal e conferir essas duas jornadas no desktop e no celular. Depois, reaproveitar o seletor de data nos demais formulários.
