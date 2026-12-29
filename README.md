# [SR] Produção P.C.P · Lançar frete

Tela de lançamento de frete. Cada pedido vira uma linha na aba `ENTREGA & TONELADA 2`.

## O que é gravado na ENTREGA & TONELADA 2

| Coluna | Conteúdo |
|---|---|
| Responsável, Valor Pago | só na primeira linha do manifesto (Valor Pago = frete total da viagem) |
| DATA, PEDIDO, PESO, Custo por, TIPO, MANIFESTO, Motorista | dados do lançamento (`INTER ESTADUAL` vai como `INTER ESTADUTAL`, a grafia da lista) |
| Motivo | motivo do frete (primeira linha), justificativa do pedido e motivo de reenvio |
| MÊS, VALOR, Extra Manual | **nunca escritos** |

- Um manifesto novo entra em linhas vazias depois do último pedido.
- A tela só edita e cancela o que ela lançou, e só se as linhas continuarem como ela deixou.
- **Excluir** (na lista ou dentro da edição; qualquer conta, com motivo) **retira as linhas** da aba; a cópia fica na `APP_LANCAMENTOS` como "Cancelado". O número continua ocupado, e os pedidos pedem motivo se forem lançados de novo.
- Manifesto pago ou com nota (lido da `APP_PAGAMENTOS` do controle) não é editado nem cancelado. Sem acesso ao controle, edição e cancelamento ficam bloqueados.
- Se as fórmulas de MÊS/VALOR tiverem linha final (`B2:B12991`), a tela recusa lançamentos além dela.

**Lista da frota (p86):** as placas da `CONFIG`, sem os fictícios e **sem as placas de terceiros**: as do cadastro de motoristas do app (ativos) e as da planilha dos caminhões com motorista preenchido e diferente de `CASA`. Uma placa de terceiro que também estiver na lista da frota é tratada só como terceiro.

**Entregas da frota** ficam só na `APP_PROGRAMACAO` (não têm frete, então não vão para a ENTREGA & TONELADA 2 nem para Editar lançado). Um manifesto de terceiro com o número de uma delas é recusado, e o aviso diz a placa e a data. Em Editar lançado, buscar o número completo também acha a entrega da frota, com o botão "Abrir na Programação" daquela data.

**Digitados direto na planilha:** Editar lançado também lista, na data do topo, os manifestos que têm linhas na ENTREGA & TONELADA 2 e não foram lançados pela tela. Editar, Mudar data e Excluir funcionam neles: no primeiro toque o manifesto entra na APP_LANCAMENTOS como está (as linhas não mudam) e daí segue como os lançados pela tela; o que foi escrito à mão em Motivo é mantido. Fica só na planilha o que a tela não regravaria sem perda (linhas separadas, datas diferentes, Extra Manual, pedido sem número válido) e o que já está pago ou em nota.

**Marcar chegada** não lista os carros de saída: eles aparecem pela pesquisa (nome, placa ou tipo de veículo), e quem já tem manifesto na data do topo vem com "Já gerado nesta data". Gerar de novo é permitido, só com um aviso nas etapas Cobrança e Manifesto.

**Mesmo cliente e endereço = uma entrega só**: pedidos do mesmo grupo do bot de ligações (ou juntados à mão em "Mesma entrega que") são pagos uma vez. O tipo sai do **peso somado**. Em **Entrega**, o valor fica no primeiro pedido e os outros vão com Custo por `0` e o Motivo "Mesma entrega do pedido X (mesmo cliente e endereço)". Em **Tonelada**, cada linha leva o próprio peso com o mesmo valor por tonelada, porque a fórmula VALOR multiplica linha a linha, e a soma é a do peso da entrega. O servidor refaz os grupos pelo bot ao salvar. Manifestos já lançados só mudam se forem editados.

**Fictícios**: os códigos `(F)` da aba `CONFIG` (`H2:H200`), usados enquanto não há terceiro definido. O começo do código diz o veículo: `TOC` toco 10 t, `TRC` truck 15 t, `DEL` caminhão pequeno 5 t, `FQM` picape grande 3 t (`CONFIG.LANCAMENTO.FICTICIOS`). A coluna Motorista recebe `Ficticio`; o código fica no histórico da tela. Um código vale um manifesto por data. Não entram na fila; quem substitui um fictício numa edição sai da fila. Uma linha `Ficticio` na `APP_MOTORISTAS` é ignorada.

**Pedido leve por tonelada** (decisão de 28/11/2026): qualquer conta pode cobrar por tonelada um pedido abaixo de 1.000 kg, em qualquer viagem e mesmo quando sai mais caro que a entrega (de 864 a 999 kg). Não pede justificativa: a diferença vai sozinha para a coluna Motivo. Motoboy continua só em Entrega.

**Base de erros**: ao excluir ou alterar, a pessoa escolhe **o que aconteceu**: um ajuste da operação (`CONFIG.LANCAMENTO.AJUSTES_DA_OPERACAO`, não conta como erro) ou um erro de lançamento (`ERROS_DE_LANCAMENTO`). Nomes antigos do histórico: `AJUSTES_ANTIGOS` são ajuste, os demais são erro. Nas abas, a coluna continua com o título "Tipo de erro". A pessoa também e escreve o motivo. Cada ocorrência vira uma linha na `APP_OCORRENCIAS` (filtre pela coluna Mês; colunas acrescentadas à direita são preservadas), e a `APP_RESUMO_ERROS` traz os totais por mês, por tipo de erro e por responsável (reescrita pelo sistema). A troca de um fictício por motorista, sem outra mudança, fica como "Troca de fictício" e não conta como erro. `atualizarBaseDeErros` completa a base a partir do histórico. **Depois de atualizar o código, rode `setup`** (cria as abas e a coluna "Tipo de erro").

**Linhas apagadas à mão**: se não sobrar nenhuma linha do manifesto, a lista avisa e o **Excluir** registra a exclusão (com tipo de erro e motivo) sem mexer na planilha; a base anota que as linhas já tinham sido apagadas. Se sobrar alguma linha, se só o número tiver sido trocado ou se o manifesto estiver pago, continua bloqueado.

**Fila depois de excluir ou editar**: se o manifesto é excluído, ou passa para outro motorista ou outra data, quem ficou sem a viagem sai de "Já roteirizados" e volta à fila na posição e com o horário que tinha; quem recebeu sai da fila. `setup` também conserta entradas antigas presas.

**Pedidos excluídos e alterados** (`APP_EXCLUIDOS_ALTERADOS`): uma linha por pedido que saiu de um manifesto (excluído ou retirado na edição) ou teve peso, tipo ou custo alterados, com os dados de antes, os novos, tipo de erro, motivo e quem fez. Só recebe linhas novas. Alterações feitas à mão na planilha não são vistas (só a exclusão registrada pela tela). Depois de atualizar, rode `setup`.

**Aba Relatório** (na tela): totais do mês, por tipo de erro e por responsável, e as listas de pedidos e de ocorrências, com pesquisa. Sai direto do histórico (`lancRelatorio`).

**Datas**: lidas e gravadas no fuso da planilha, que pode ser diferente do fuso do script.

**Editar lançado** mostra os manifestos da data do topo (`lancDaData`); a pesquisa tem o botão "Procurar em outras datas".

**Pedidos com mais de uma viagem**: no reenvio, a coluna Motivo diz qual é a viagem e qual foi a anterior. O Relatório tem a visão por pedido (todas as viagens, em ordem), pelo mês da data da viagem, lendo a `ENTREGA & TONELADA 2` inteira; o mesmo pedido repetido dentro de um manifesto não é outra viagem. O valor mostrado é o do pedido em cada viagem, não o frete pago.

**Quem alterou ou excluiu**: como a conta pode ser compartilhada, alterar e excluir pedem o nome (lista da coluna Responsável, sempre começando vazio). O histórico mostra esse nome, a conta e o responsável pelo lançamento. Depois de atualizar, rode `setup` (colunas novas).

**Acesso ao Relatório**: só `CONFIG.LANCAMENTO.CONTAS_DO_RELATORIO` (transportesr@); o servidor recusa as demais. Isso vale para a tela: quem abre a planilha continua vendo as abas `APP_*`.

**Programação** (aba na tela, segue a data do topo): viagens do dia, totais por rota (toda rota com viagem aparece, inclusive "Sem rota") e entregas por D, D1 e D3.
- Terceiros: entram quando o frete é salvo. Data, placa, motorista, manifesto, peso e responsável são os do lançamento. Rota (obrigatória no lançamento novo) e observação ficam na `APP_PROGRAMACAO` e são alteradas pela própria Programação.
- **Entregas por D, D1, D3 e total**: calculadas dos pedidos com o que o bot de ligações envia (planilha separada, aba `PEDIDOS`, propriedade `PEDIDOS_PLANILHA_ID`, só leitura). Pedidos do mesmo cliente e endereço são uma entrega: D1 se a observação tiver D+1 ou AD1, senão D se tiver "D" isolado, senão D3 (regra a confirmar com a equipe). Pedido que o bot não conhece conta como uma entrega D3, com aviso. Dá para corrigir à mão ("Usar o calculado" desfaz); só o corrigido é gravado. Passo a passo: `docs/envio-pedidos-pcp.md` no projeto do bot.
- Frota própria: em "Lançar novo", escolher uma placa da frota (lista da aba CONFIG, coluna H) pula a cobrança e o frete: só manifesto, pedidos com peso, responsável e rota. O peso é a soma dos pedidos e D, D1 e D3 vêm do bot. Também há "+ Entrega da frota", na guia da Programação. Sem frete; não vai para a ENTREGA & TONELADA 2. Excluir só marca a linha.
- Um manifesto não pode ser de frota e de terceiro ao mesmo tempo. Fretes digitados à mão na planilha não aparecem.
- **Cópia nas abas da equipe** (`Espelho.js`, colunas em `CONFIG.ESPELHO`): ao salvar, editar ou excluir, a viagem vai para a `PROGRAMAÇÃO` (U:AJ; o dia mais antigo em aberto vai no quadro de cima, 3-42, e o mais novo no de baixo, 44-64; a data das linhas digitadas à mão é buscada pelo manifesto na `Roteirização 2`; a equipe limpa e sobe as linhas à mão; quadro cheio não transborda) e para o fim da `Roteirização 2`. O quadro não tem data: recebe a viagem na hora, seja de que dia for. Só é alterada a linha que o sistema escreveu e que continua igual; linha digitada, alterada ou apagada à mão fica como está, com aviso. Total do quadro, colunas ocultas e Hora não são tocados. **Não copie à mão para a Roteirização 2 o que o sistema já copiou.** Viagens lançadas antes da p33 são copiadas ao salvar de novo pela Programação.
- **Demanda finalizada** (botão ao lado da data do topo, com confirmação e "Reabrir"): só registra na `APP_PROGRAMACAO` (Origem "Demanda") que a roteirização daquela data terminou, com quem e quando. Não limpa nem move nada nas abas e não bloqueia lançamentos.
- Listas de rota e prazo: `CONFIG.PROGRAMACAO`. **Depois de atualizar, rode `setup`.**

Abas criadas pelo sistema: `APP_PROGRAMACAO`, `APP_MOTORISTAS`, `APP_LANCAMENTOS`, `APP_FILA_CHEGADA`, `LOG_APP`.

## Entregas no Resumo do dia

O Resumo mostra pedidos e **entregas** (pedidos do mesmo "Grupo da entrega" valem 1; sem grupo, o pedido conta sozinho). A entrega fica pendente enquanto faltar um pedido dela. Nas colunas de rota, D, D1 e D3 contam entregas; no Total, Gerado e Pendente contam pedidos. Pendências e m³ não estão na aba `PEDIDOS`.

## Estoque (quadro da separação, na Programação)

O app lê a aba `STATUS` da planilha dos pedidos (`PEDIDOS_PLANILHA_ID`), gravada pelo bot de ligações; nunca escreve nela. Uma linha por pedido, colunas achadas pelo nome: `Pedido`, `Data da entrega`, `Status`, `Não separados`, `Aguardando separação`, `Em separação`, `Aguardando conferência`, `Em conferência`, `Pronto para gerar` (produtos sem cor; a aba sem essa coluna ainda é lida), `Outras cores`, `Grade incompleta`, `Lido em`.

- Em "Ver os pedidos que ficaram fora", cada um aparece com número, status, rota e peso (p76).
- Quando há pedidos sem confirmação, o Resumo mostra o total da lista do bot na data (pedidos, entregas, toneladas) e quanto ficou fora, para comparar com a contagem; o aviso de outra data vale também para eles (p75).
- No Resumo do dia, **Gerado** conta só o que está em manifesto ou entrega da frota da própria data; pedido que está só em outra data segue pendente, com aviso do manifesto (p74). Pesos dos totais do dia em toneladas.
- Pedidos **Aberto** e **Parcial** (ainda sem confirmação) **contam** no Resumo do dia, na faixa do topo e na capacidade, como na contagem do bot de ligação (p105; antes ficavam de fora). A tela mostra à parte quantos são. Nos quadros da separação continuam fora.
- A tela confere a planilha a cada 1 minuto e ao voltar para a aba, e mostra a hora da conferência. Pedido válido que a `STATUS` mostra com outra data é avisado numa linha própria.
- Quadros: **Separação** (Aguardando, Em separação), **Conferência** (Aguardando, Em conferência), **Pronto para gerar** e **Já gerado**; "Outro" e "Sem leitura" aparecem à parte. Contam só os **pedidos válidos**: os da aba `PEDIDOS` com entrega na data do topo (de onde vêm o peso e a rota). Linha da `STATUS` que não está na `PEDIDOS` é listada como "fora dos válidos" e não soma; pedido válido sem linha na `STATUS` conta como "Sem leitura".
- As colunas de etapa contam linhas de produto; em "Já gerado" e "Sem leitura" não entram na soma.
- Mostra a hora da leitura (`Lido em`). O botão **Atualizar** confere na hora.
- Sem a aba, a tela só avisa que o status ainda não foi enviado.

**Já roteirizados** (lateral da fila) lista todos os manifestos da data: os que saíram da fila e os salvos sem marcar chegada (p80). Fictícios ficam no quadro próprio.

## Capacidade do dia (na Programação)

Quadro em destaque no topo da Programação (`Escala.js`). Relê as planilhas ao abrir ou atualizar a Programação, a cada 1 minuto e ao voltar para a aba, e mostra a hora da conferência. Só aparece com a propriedade de script `ESCALA_PLANILHA_ID`. Lê, sem escrever:

- **Escala da casa** (`ESCALA_PLANILHA_ID`; `ESCALA_ABA` opcional): a data acima do cabeçalho e as colunas `PLACA`, `MOTORISTA`, `AJUDANTES`, `VIAGEM`. Sem `ESCALA_ABA`, vale a aba com esse formato e a data escolhida.
- **Caminhões** (`VEICULOS_PLANILHA_ID`, aba `Caminhões`): placa (coluna `PLACA` ou a anterior a `TIPO`), `TIPO`, `TARA` (carga em kg) e `PALETES`. Tipo que virou data é lido como 3/4.
- As duas precisam ser Planilhas Google, com acesso de leitura para a conta que publica o app.

Regras: **indisponível** com "manutenção" ou "transf…" em motorista, ajudante ou viagem, com a coluna VIAGEM preenchida, sem motorista ou sem ajudante. **CAÇAMBA** não precisa de ajudante nem conta paletes. Motoboy não soma. Placa da escala que não está nos caminhões é avisada e não soma. Em data diferente da escala a casa fica fora e a sobra ou falta usa só os terceiros.

**Projeção (os três quadros):** o quadro principal é o que **ainda está disponível**: veículos já com manifesto ou entrega da frota na data saem da conta (aparecem como "já em uso"). O total do dia é casa disponível pela escala + **todos** os terceiros da planilha dos caminhões (coluna do motorista diferente de `CASA`), em toneladas e paletes, contra o pendente. Quem veio (fila ou manifesto) e não está na planilha também entra. A linha **Confirmado agora** conta só a casa e quem veio. Cada manifesto com terceiro a definir (fictício) reserva um veículo de terceiro.

**Ligação manifesto → caminhão (p85):** pela placa e, se ela não estiver na planilha dos caminhões, pelo **nome do motorista** (coluna `MTORISTA`, sem diferenciar maiúscula e acento; nome repetido em dois caminhões não decide). Assim o caminhão gerado sai inteiro do disponível, mesmo com a placa do cadastro do app diferente. Quem não bate nem pela placa nem pelo nome conta pelo cadastro do app e aparece num aviso, para corrigir a planilha.

**Não vem hoje (p85):** em "Detalhes por veículo", cada terceiro previsto tem o botão **Não vem hoje**, que o tira da projeção só naquela data (**Desfazer** volta). Fica na propriedade de script `CAPACIDADE_NAO_VEM`, com as datas dos últimos 7 dias. Se o terceiro marcado chegar ou for gerado, ele volta a contar. Terceiro que não trabalha mais: tire a linha da planilha dos caminhões.

**Velocidade (p87):** a planilha dos caminhões fica guardada no cache por 5 minutos (uma mudança lá pode levar até 5 minutos para aparecer). A aba da escala de cada data também fica no cache, para não percorrer todas as abas a cada vez, e a escala é lida só com os textos. A tela pede a capacidade junto com a Programação, não depois dela.

**Atualização sozinha (p88):** com a Programação aberta, a cada 1 minuto (e ao voltar para a aba) a tela relê as entregas do dia e a capacidade, e só redesenha se algo mudou. Um manifesto salvo por outra pessoa aparece sem tocar em Atualizar. Corrigido: tocar em "Não vem hoje" enquanto a capacidade era conferida travava as conferências seguintes (a hora de "Conferido nas planilhas" parava); uma leitura sem resposta por 2 minutos também não segura mais as próximas.

**Quem falta (p89):** na Fila de chegada, acima de "Já roteirizados", o quadro lista os terceiros da planilha dos caminhões ainda sem manifesto na data (os da fila aparecem com "Na fila"), fora os marcados como "não vem hoje", quanto levam juntos e a sobra ou falta contra o pendente, só com terceiros. Usa a mesma leitura da Capacidade do dia e é relido com a fila (a cada 1 minuto). O nome aparece para quem está na fila ou no cadastro do app; a planilha dos caminhões continua sem mandar nomes para a tela.

**Retirar com motivo (p90):** no "Quem falta" e nos detalhes da Capacidade do dia, cada terceiro previsto tem **Retirar**, que pede o motivo: "Não tem peso suficiente para este motorista", "Motorista não está disponível" ou "Outro" (escrito). O retirado sai da conta só naquela data e aparece em "Retirados" com o motivo e **Desfazer**. Substitui o "Não vem hoje" (p85): a propriedade `CAPACIDADE_NAO_VEM` agora guarda `{k: placa, m: motivo}` por data; o que foi gravado antes, só com a placa, vale com o motivo "Motorista não está disponível". O motivo vai para o log (CAPACIDADE NÃO VEM).

**Adicional no frete (p91):** o adicional (ajuda de custo, diária…) é o "Frete da entrega" da etapa 4. Resumo, ao lançar e ao editar: o valor acima da soma dos pedidos, com o motivo. Mais de R$ 10 acima só pela conta transportesr@. A etapa agora diz isso embaixo do campo e, para outra conta, mostra com qual conta a pessoa entrou (o app usa a conta Google padrão do navegador).

**Botão de frete adicional (p92):** em Editar lançado, a conta transportesr@ vê **+ Frete adicional** em cada manifesto: abre direto na etapa 4. Resumo com o campo "Frete adicional" (frete da entrega = soma dos pedidos + adicional; o motivo da diferença é pedido). Na etapa 4 também há **+ Adicionar frete adicional** e **Tirar o adicional**. As outras contas também veem o botão no cartão (p95): ao tocar, leem que o adicional é só pela transportesr@ e com qual conta entraram. O servidor continua conferindo a conta.

**Terceiros:** livres agora são os que esperam na fila de chegada da data (capacidade da planilha dos caminhões; sem ela, a da `APP_MOTORISTAS`). Quem já tem manifesto, ou carro da casa com entrega no app na data, não soma no livre.

**O que cabe** é uma estimativa só pelo peso, uma viagem por veículo, entregas D1, D e D3 nessa ordem, sem dividir uma entrega nem considerar rota. Lista de configuração: `CONFIG.CAPACIDADE`.

## Aba Viagens

> **Viagens está oculta desde 04/12/2026** (com o botão Enviar para separação). Para trazer de volta: `VIAGENS.NA_TELA: true` no `Config.js`.

Mostra a aba `Cronograma de viagens 2` (`Viagens.js`). **Placa na linha = viagem já gerada**; sem placa = a gerar.

- Ao abrir, aparece na hora a **última leitura do mês atual** guardada no navegador (com o horário), enquanto a nova é lida. Gravar em cima dela é seguro: o servidor recusa se a linha mudou.
- **Calendário** do mês (mais escuro = mais pedidos; cada dia mostra data, total e, por destino, pedidos e peso, com e sem placa), com os números do mês e os dias de hoje em diante que ainda têm pedido a gerar.
- **Painel do dia:** resumo por situação (a gerar, gerada) e por destino; filtro e pesquisa; uma faixa por destino a gerar e uma por viagem, com carga contra a capacidade.

O que é gravado na Cronograma (vai para o `LOG_APP`; nada é alterado se a linha mudou desde que a tela leu):
- **Placa** dos pedidos marcados (colocar, trocar ou tirar), com a lista da `CONFIG`. Junto vai a caixa **status**: marcada ao colocar a placa (a planilha passa a mostrar "Entregue"), desmarcada ao tirar.
- **Data** dos pedidos marcados, só na coluna Data.
- **Pedido novo** (janela com os campos na ordem das colunas: data, pedido, peso, placa, local, pedágio/lancher, retorno e frete do pedido; com placa, a caixa status já vai marcada): uma linha no fim. O mesmo pedido não entra duas vezes no dia; em outra data, pede confirmação.

### Enviar para a separação
Com o dia aberto, um quadro no alto diz quantos pedidos foram enviados e em que pé estão, e cada pedido ganha uma marca:
**Enviado, sem confirmação** (o sistema de ligação ainda não respondeu), **Na tela da separação**, **Separação liberada**,
**Em separação**, **Conferir no Santri**, **Não apareceu na Gerar Ordem** ou **Tirado da tela**. A situação vem da aba
`SEPARACAO_STATUS` da planilha dos pedidos, gravada pelo bot, e é lida de novo sozinha enquanto há pedido esperando.
Em data que já passou o botão fica desligado e a tela diz o motivo.

No painel do dia, **Enviar para separação** manda ao sistema de ligação os pedidos marcados (sem marcação, todos). Vão para a aba `SEPARACAO` da planilha separada do bot (`PEDIDOS_PLANILHA_ID`) só o número, a data, a hora e quem mandou; a conta que publica o app precisa poder **editar** essa planilha. No sistema de ligação eles aparecem em **Separação P.C.P** e nada é gerado no Santri sem alguém clicar em Conferir ou Liberar. Datas passadas e linhas sem número válido não vão.

## Preparar o teste (numa CÓPIA da planilha)

1. Fazer uma cópia da planilha: **Arquivo → Fazer uma cópia**.
2. No editor do Apps Script: **Configurações do projeto → Propriedades do script**:
   - `PLANILHA_ID`: ID da **cópia** (o trecho da URL entre `/d/` e `/edit`);
   - `CONTROLE_PLANILHA_ID`: ID da planilha do controle de terceirizados (só leitura);
   - para a Capacidade do dia: `ESCALA_PLANILHA_ID` e `VEICULOS_PLANILHA_ID` (só leitura).
3. Rodar, nesta ordem: `conferirPlanilha` (só lê), `setup`, `importarMotoristas`.
4. Revisar a `APP_MOTORISTAS`: o **Nome na planilha** vai para a coluna Motorista; só aparece na tela quem está com **Ativo = Sim**.
5. Abrir por **Implantar → Testar implantações** (endereço `/dev`).

Sem `PLANILHA_ID` o código não abre planilha nenhuma. Para passar à planilha real, troque essa propriedade e rode de novo os passos 3 e 4.

## Testes e prévia local (dados fictícios)

```
node tests/rodar.js
node tests/previa.js
```

A prévia abre em http://localhost:8768; `/planilha` mostra as linhas da aba simulada.

## Origem do código

`LancamentoRegras.js`, `FilaChegada.js`, `Util.js`, `Base.html`, `Logo.html` e a tela vieram do projeto "[SR] Controle tercerizados". Depois que esta versão for validada, a tela de lá é desligada.

## Dois projetos de script

`.clasp.json` aponta para o projeto `1S_XdqBE…`; `.clasp-copia.json`, para o script ligado à cópia da planilha, onde o teste é feito. Para a cópia, o `-P` precisa do caminho completo no formato do Windows:

```powershell
clasp -P "C:\Users\Só Reparos\Desktop\lucas\GAS_projetos\[SR] Produção P.C.P\.clasp-copia.json" push
```

- p93: a aba PROGRAMAÇÃO deixou de receber cópia das viagens (`ATIVA: false` em `CONFIG.ESPELHO`); só a Roteirização 2 recebe. Sem mais o aviso "Não há linha livre no quadro". Inclui o p92 (botão de frete adicional).
- p94: ao juntar ou separar pedidos ("Mesma entrega que"), o tipo e o valor que tinham sido trocados antes (Tonelada ou Entrega) voltam a seguir a tabela pelo peso somado da entrega. Noturna e interestadual não são mexidas.
- p96: pedido já enviado ganha o motivo **Pedido removido do manifesto antigo**. Ao salvar, ele sai do manifesto anterior, o frete de lá é recalculado (o adicional continua) e a alteração fica no histórico e na base de erros, com a explicação e o "O que aconteceu". Não vale para manifesto pago, em nota, digitado à mão ou de um pedido só.
- p97: em **Adicionar pedido**, o campo **Somar o peso com** já vincula o pedido novo a um do manifesto, mostra o peso somado antes de adicionar e a cobrança segue a tabela pela soma.
- p98: em **Editar lançado**, o botão **Mudar data** troca só a data de entrega, direto no cartão (quem, o que aconteceu e motivo). Pedidos, motorista e frete não mudam; o próximo cartão já vem com a mesma data e o mesmo motivo.
- p99: o aviso do rodapé diz o que falta (antes só "Falta 1 item", mesmo quando era "Nada foi alterado neste manifesto", que não tem campo na tela).
- p100: no celular, as ações do manifesto ficam em duas colunas e o topo rola com a página. `setup`, `conferirPlanilha`, `importarMotoristas` e `atualizarBaseDeErros` só rodam pela conta que executa o script (antes qualquer conta do domínio podia chamá-las pela tela).
- p101: em **Pedido removido do manifesto antigo**, se o manifesto novo não gravar, o antigo volta como estava (a tentativa fica como "Falhou" na base). Se o Google encerrar a execução no meio, isso não roda: use "Tentar de novo".
- p102: sob a trava, a APP_LANCAMENTOS é lida inteira uma vez por gravação (antes até 3 numa edição); depois de acrescentar, só a linha nova é relida.
- p103: no celular, as etapas feitas ficam alinhadas com as outras; o título da tela não ganha moldura de foco; o resumo do dia não começa linha com "·"; o valor não se separa do "R$" na lista de pedidos.
- p104: a tela foi dividida em partes: `EstiloTela.html` (aparência) e `TelaNucleo`, `TelaFila`, `TelaProgramacao`, `TelaLancados`, `TelaViagens`, `TelaRelatorio`, `TelaLancamento` e `TelaEnvio` (JavaScript, juntados por `incluirScript_` na ordem em que aparecem no `LancarFrete.html`). Teste automático da tela: `node tests/tela.js` (usa o Edge ou Chrome instalado).
- p106: ao editar um manifesto, o rodapé ganhou **Cancelar**; o primeiro toque vira **Descartar?** e o segundo sai sem salvar. **Sair sem salvar**, no topo, continua.
- p107: no campo **Peso** de Adicionar pedido dá para somar: `120+300` vale 420 kg (a tela mostra a conta). Em tela de toque há um botão **+**, porque o teclado numérico não tem. Com o peso travado pelo bot, toque antes em **Editar peso**.
- p108: na contagem do topo, do Resumo do dia e da capacidade, o pedido que a aba STATUS do bot mostra como **Já gerado** conta como gerado, mesmo sem lançamento no app.
- p109: a seção **Viagens** voltou, só para consulta: **Consultar pedido** (todas as linhas do pedido na Cronograma de viagens 2) e **Programação** (período de até 31 dias, por data, veículo e destino, com a mensagem do WhatsApp para revisar e copiar). Nada é gravado. O calendário com gravação continua guardado em `VIAGENS.EDICAO`.
- p110: **Nova viagem** e **Editar** (data, pedido, peso, veículo, destino, pedágio/lanche, retorno e frete do pedido) para as contas de `VIAGENS.EDITORES` (hoje só transportesr@). O servidor recusa a gravação das outras contas; elas só consultam.
- p111: o "a gerar" do topo abre **Pedidos a gerar**: os pedidos da data agrupados por rota (a mais pesada primeiro, sem rota no fim) e, em cada uma, do mais pesado ao mais leve. O **Resumo do dia** continua a um toque.
- p112: **Viagens > Programação** abre no calendário do mês. Tocar num dia mostra os números do dia, o que falta gerar por destino e cada viagem com a carga sobre a capacidade; os pedidos ficam recolhidos, e há a mensagem do dia para o WhatsApp. A mensagem de um período continua num botão ao lado.
- p113: o bot passa a enviar também as **pendências** (marcadas com `P:` no código do grupo). O app as soma no "a gerar" e no Resumo do dia, cada uma como entrega à parte, e mostra quantas são. Precisa do bot atualizado.
- p114: em Viagens, **Adicionar pedido** com dia, peso e local (número opcional) e a parte **Limites de peso**: um limite em kg por local, valendo para cada dia (aba `APP_LIMITES`, criada no primeiro limite). Passar do limite avisa no calendário, no dia e antes de gravar; não impede. Só a conta da Logística grava.
- p115: em Viagens, parte **Andamento**: quadro com os pedidos do dia em Falta jogar na separação, Em separação, Aguardando conferência, Pronto para gerar e Gerado. O que o bot informa anda sozinho; o resto qualquer conta move (aba `APP_ANDAMENTO`). Registrar o veículo grava a placa na Cronograma e continua só com a Logística.
- p116: o quadro passou para **dentro do dia** do calendário (Viagens → Programação → tocar no dia), com a troca **Quadro / Lista**; a aba Andamento saiu.
- p117: **um quadro por local** no dia; **Adicionar pedido** e **Limites de peso** liberados para qualquer conta (editar viagem, Nova viagem e veículo seguem com a Logística); limites com um campo por local; saiu a **Mensagem de um período**.
- p118: botão de **copiar o número do pedido** (só dígitos, sem pontos) no quadro, na lista do dia e na tela de pedidos a gerar; **barra de pesquisa** no quadro (número, local, veículo ou situação).
- p119: o `setup` oculta as abas `APP_*`, a `LOG_APP` e a `CONFIG` (o app lê e grava do mesmo jeito); para ver, **Ver → Páginas ocultas**. Rodar o `setup` de novo as oculta outra vez.
- p121: na Programação, os manifestos do dia viraram uma **lista**, do primeiro ao último **gerado** (editar não muda a posição), com pesquisa (placa, motorista, manifesto ou pedido) e filtros por rota, tipo e responsável.
- p122: o ícone da aba do navegador é o da Só Reparos (`CONFIG.ICONE`, o mesmo do site).
- p123: motorista que não está na lista suspensa da coluna Motorista **entra na lista sozinho** ao salvar o frete (só das linhas novas para baixo, ou nas do manifesto editado). Só recusa se a coluna estiver protegida contra a conta do app ou a lista tiver 500 nomes.
- p124: na coluna Motorista vai o **nome curto da lista** quando ele é o começo do nome do cadastro, com duas palavras ou mais ("Ney Rocha" para "NEY ROCHA DE MATOS SOBRINHO"). Para lista com um nome só ("Nivaldo"), o **Nome na planilha** da `APP_MOTORISTAS` precisa estar igual ao da lista.
- p125: no quadro do dia (Viagens), **qualquer conta** corrige o peso no cartão (✎) e usa **Gerar manifesto** nos marcados: escolhe o carro da casa (ou o motorista terceiro), os pedidos já vêm preenchidos no lançamento e, ao salvar, a Cronograma recebe a placa e a caixa "status".
- p126: cada cartão sem veículo e cada destino do quadro têm o próprio botão **Gerar manifesto**; o cartão também corrige o **destino** (coluna Local), junto com o peso.
- p127: visual novo da tela **Viagens** (classe `.vp`): cabeçalho compacto, escolhas em controle segmentado, calendário claro, quadro com colunas vazias estreitas e barra flutuante dos marcados.
- p128: selects da tela **Viagens** com seta própria e lista aberta desenhada (em navegador sem suporte, a lista continua a do sistema).
- p129: pedido já enviado ganhou o motivo **Retorno de manifesto**, com a lista do motivo do retorno (`MOTIVOS_RETORNO` em LancamentoRegras.js); "Outro" pede uma frase.
- p130: no quadro de **Viagens**, o pedido **Gerado** pode ser editado, tirado do veículo ou excluído do dia por qualquer conta da empresa (`lancViagensRemover`); a linha antiga fica no log. O manifesto lançado não muda.

- p132: motivo de retorno **Erro na separação**; em Editar lançado, buscar um manifesto que só está na planilha avisa que ele não foi lançado por esta tela; o envio anterior sem valor não mostra mais "R$ NaN".
- p131: na etapa do manifesto, um **guia lateral** lista os pedidos e abre um de cada vez; o rodapé mostra o nome e a placa do terceiro; digitar um manifesto já lançado oferece **editá-lo**.
- p133: no quadro de **Viagens**, **guia lateral** com os destinos e etapas do dia; campos de busca, peso e destino e caixinhas de marcar redesenhados.
- p134: enxugamento das telas (auditoria em `AUDITORIA_UI.md`): seções em abas de uma linha, sem parágrafos explicativos fixos, quadro e painéis mais compactos.
- p135: **Programação** redesenhada: tela mais larga, oito indicadores do dia, **guia lateral** das seções com filtro por rota e Capacidade ao lado do Estoque.
