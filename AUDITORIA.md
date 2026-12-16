# Auditoria do [SR] Produção P.C.P (12/12/2026)

## Como foi feita

- **Lidos por inteiro:** `Api.js`, `Planilha.js`, `Setup.js`, `Base.html`, `appsscript.json`.
- **Lidos em parte, ou só por busca:** `LancamentoApi.js`, `LancamentoRegras.js`, `LancarFrete.html` (4.500 linhas), `Entregas.js`, `Escala.js`, `Programacao.js`, `Ocorrencias.js`.
- **Ainda não auditados:** `Viagens.js`, `Espelho.js`, `FilaChegada.js`, `Util.js`, `Config.js` (só buscas).
- **Testes:** testes do servidor (planilha simulada) e prévia local com dados fictícios, no computador e em 375 px.
- **Sem acesso:** planilha real e log do servidor. Nenhum tempo de resposta real foi medido.

## O que já está bem

- Base visual única (`Base.html`): cores, tipografia, espaçamentos, foco de teclado, redução de movimento. **Um redesign do zero não se justifica.**
- Gravação com trava, versão do manifesto, reenvio sem duplicar e desfazer quando a escrita falha.
- Regras de negócio num só arquivo, usado pela tela e pelo servidor.
- Na tela medida: nenhum campo visível sem rótulo, sem rolagem lateral e sem erro no console.

## Problemas, por prioridade

| # | Gravidade | Problema | Impacto | Situação |
|---|---|---|---|---|
| 1 | **Alta** | A pasta não é um repositório git | Não há histórico nem volta segura do código | **Corrigido:** git local (sem cópia remota) |
| 2 | **Alta** | "Removido do manifesto antigo" (p96) grava o antigo antes do novo, sem desfazer | Se a gravação do novo falhar, o pedido fica fora dos dois até "Tentar de novo". Se o envio for descartado, fica fora | **Corrigido (p101).** Sobra o caso de o Google encerrar a execução no meio: "Tentar de novo" |
| 3 | **Alta** | Manifestos reais são lançados numa implantação marcada "(teste)" | Não dá para testar sem mexer no que está em uso. Confirmar qual é a planilha dessa implantação | Confirmar |
| 4 | Média | `APP_LANCAMENTOS` é lida inteira, 3 vezes numa edição, e cresce sem limite | Gravar e listar ficam mais lentos a cada mês | **Melhorado (p102):** lida 1 vez por gravação. A aba continua crescendo |
| 5 | Média | A trava de gravação cobre também espelho nas abas da equipe e base de erros | Duas pessoas gravando ao mesmo tempo podem ver "Outra gravação está em andamento" | **Mantido:** ver "Onda 2" |
| 6 | Média | `setup`, `conferirPlanilha`, `importarMotoristas`, `atualizarBaseDeErros` podiam ser chamadas pela tela por qualquer conta do domínio | Rodavam com a permissão do dono | **Corrigido (p100)** |
| 7 | Média | Funções de leitura não exigem usuário identificado | O acesso já é só do domínio; qualquer conta dele lê os dados, menos o Relatório | Decisão sua |
| 8 | Média | No celular, o topo fixo ocupava perto de 40% da tela | Pouco espaço para trabalhar | **Corrigido (p100)** |
| 9 | Média | No celular, os 4 botões do manifesto se espremiam e quebravam o texto (entrou com p95 e p98) | Toque errado, inclusive em Excluir | **Corrigido (p100)** |
| 10 | Média | A tela (cerca de 4.000 linhas de JavaScript) não tem teste automático | Defeito de tela só aparece no uso | Pendente |
| 11 | Baixa | `LancarFrete.html` é um arquivo só, de 338 KB | Manutenção difícil e carga inicial maior | Pendente |
| 12 | Baixa | `Código.js` tem só uma função vazia | Ruído | Pendente |

## Leituras da planilha por operação (planilha simulada)

| Operação | Leituras de faixa | `flush` |
|---|---|---|
| Lançar manifesto | 4 (nas abas vazias da simulação) | 3 |
| Editar manifesto | 5, sendo 3 de `APP_LANCAMENTOS` inteira | 6 |
| Abrir a tela | 6 | 0 |
| Lista do dia | 6 (1 de lançamentos e 5 colunas da entrega) | 0 |

## Plano

**Onda 1, segurança para mudar**
- Git local com o estado atual (projeto inteiro).
- Item 2: se o manifesto novo falhar, devolver o antigo como estava (`LancamentoApi.js`, com teste).
- Item 3: confirmar planilhas e projetos, e separar teste de uso.

**Onda 2, velocidade**
- Ler `APP_LANCAMENTOS` uma vez por operação e reaproveitar (`Planilha.js`, `LancamentoApi.js`).
- Espelho e base de erros fora da trava principal, conferindo antes se a ordem das gravações permite (`Espelho.js`, `Ocorrencias.js`).
- Medir os tempos reais antes e depois.

**Onda 3, experiência**
- Revisar no celular as demais telas (Programação, Relatório, etapas 2 a 4).
- Retoques visuais nos pontos achados, sem redesign do zero.

**Onda 4, manutenção**
- Dividir `LancarFrete.html` em arquivos incluídos por `incluir_`.
- Testes dos fluxos de tela críticos.

## Onda 1 (p101)

Git criado e item 2 corrigido (`LancamentoApi.js`, com teste; 153 passaram). O item 3 depende de conferir a propriedade `PLANILHA_ID` no editor do Apps Script.

## Onda 2 (p102)

| Edição de manifesto (simulação) | Antes | Depois |
|---|---|---|
| Leituras de faixa | 5 | 2 |
| `APP_LANCAMENTOS` lida inteira | 3 | 1 |

Depois de cada versão acrescentada, só a linha nova é relida. As outras operações medidas não mudaram. 154 testes passaram. Tempos reais não foram medidos.

**Espelho e base de erros continuam dentro da trava.** O espelho procura a primeira linha livre e depois escreve: sem exclusividade, duas gravações poderiam escolher a mesma linha. O projeto só tem a trava do script, então soltar e pegar de novo não reduziria a espera total e abriria o risco de a cópia se perder. Eles ficam um pouco mais rápidos porque já não releem a base.

## Onda 3 (p103)

Vistas em 375 px: fila, etapas 2 a 4, lista de manifestos, Programação e Relatório (aba de exclusões, sem dados). Nenhuma teve rolagem lateral. Corrigidos quatro detalhes: etapas feitas desalinhadas, moldura no título, linha do resumo começando com "·" e "R$" separado do valor. Não foram vistos: edição aberta, formulário da frota, excluir e converter, e a aba de pedidos repetidos.

## Onda 4 (p104)

- **Tela dividida:** `LancarFrete.html` ficou com 68 linhas; o resto está em `EstiloTela.html` e oito arquivos `Tela*.html`. A página montada localmente é igual à anterior (só mudam uma linha em branco e um comentário). No Apps Script ainda não foi conferida.
- **Teste da tela:** `node tests/tela.js` cobre lançar, mudar data, excluir, abrir Programação e Relatório e ausência de erro de JavaScript. Não cobre editar pedidos, frete adicional, retirada do manifesto antigo nem a fila.
- 155 testes do servidor e 6 fluxos de tela passaram.

## Arquivos alterados na auditoria (p100)

`LancarFrete.html`, `Api.js`, `Setup.js`, `Ocorrencias.js`, `Config.js`, `README.md`, `tests/ambiente.js`, `tests/rodar.js`. 152 testes passaram. O celular foi conferido na lista de manifestos.

## Auditoria final para a planilha oficial (16/12/2026, p118)

### Conferido
- 164 testes do servidor e 9 fluxos de tela passaram (dados fictícios).
- O script da cópia (`.clasp-copia.json`, implantação @50 "p118") tem o mesmo código do repositório.
- O projeto do `.clasp.json` está na **p81**, sem `EstiloTela`, `Tela*` e `Quadro`. Não tem arquivo que só exista lá.
- As funções que gravam exigem usuário identificado; `setup`, `conferirPlanilha`, `importarMotoristas` e `atualizarBaseDeErros` só rodam pelo dono.
- Nenhum ID de planilha está fixo no código: todos vêm das propriedades do script.

### Não conferido
- Planilhas real e cópia (abas, cabeçalhos, fórmulas, validações): a conta do Drive conectada não as enxerga.
- Propriedades do script dos dois projetos, tempos reais e log do servidor.

### Antes da virada
1. **Decidir o destino do que já está na cópia.** Se houve lançamento real lá, ele não está na oficial. As abas `APP_LANCAMENTOS` e `APP_PROGRAMACAO` guardam posições de linha da cópia: não copiar para a oficial sem conferir.
2. Confirmar qual projeto de script será o oficial (o do `.clasp.json` ou outro).
3. Parar de lançar na cópia e fazer uma cópia de segurança da oficial.

### Virada
1. Propriedades do script no projeto oficial: `PLANILHA_ID` (oficial), `CONTROLE_PLANILHA_ID`, `PEDIDOS_PLANILHA_ID`, `ESCALA_PLANILHA_ID`, `VEICULOS_PLANILHA_ID` e, se usada na cópia, `ESCALA_ABA`.
2. Tirar "(teste)" de `CONFIG.VERSAO` e enviar o código.
3. Com a conta que vai publicar (edita a oficial e a planilha do bot; lê controle, escala e caminhões): `conferirPlanilha`, ler o resultado (limite das fórmulas, listas que recusam valores), `setup`, `importarMotoristas` (ou copiar a `APP_MOTORISTAS` já revisada) e revisar os ativos.
4. Implantar como Web App e passar o endereço novo à equipe; arquivar a implantação da cópia.
5. Avisar a equipe: não copiar à mão para a `Roteirização 2` o que o sistema já copia.

### Primeiro dia
Lançar um manifesto real, conferir as linhas na `ENTREGA & TONELADA 2` e na `Roteirização 2`, editar, e olhar o `LOG_APP`.

### Pendências que não impedem a virada
- Regra D / D1 / D3 ainda "a confirmar com a equipe".
- Qualquer conta do domínio adiciona pedido, move o quadro e muda limites (p117).
- README ainda diz que Viagens está oculta (`NA_TELA` está `true`).
