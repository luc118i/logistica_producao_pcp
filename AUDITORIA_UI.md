# Auditoria de UI/UX — Produção P.C.P (24/12/2026, sobre a p133)

Feita na prévia local, com dados fictícios. Só a tela mudou: nenhuma regra de negócio, cálculo, integração ou estrutura de dados.

## 1. Módulos auditados

Fotografados antes e depois em computador (1366 px) e celular (390 px): Lançar novo (fila, cobrança, manifesto, resumo), Editar lançado, Programação do dia, Viagens (consultar pedido, calendário, quadro, lista, adicionar pedido), Relatório e Pedidos a gerar. Tablet (768 px): conferido o quadro.

**Não auditados visualmente:** edição de manifesto, mudar data, excluir, frete adicional, entrega da frota, Nova viagem, Limites de peso, Relatório com ocorrências e Pedidos com mais de uma entrega.

## 2. Problemas e propostas

| Crit. | Tela | Problema | Por que atrapalha | Solução | Situação |
|---|---|---|---|---|---|
| Alta | Todas (celular) | Cinco seções em três linhas de botões grandes | Ocupa o topo antes de qualquer informação | Abas em uma linha | Feito |
| Alta | Quadro | Coluna "Gerado" estreita, um cartão por linha, ao lado de um vazio grande | Muita rolagem para ver a carga | Coluna com pedidos usa linha própria, três cartões lado a lado | Feito |
| Média | Quadro | Cartões com sobra embaixo, peso caindo para outra linha, colunas vazias altas | Menos pedidos por tela | Cartão do tamanho do conteúdo | Feito |
| Média | Quase todas | Parágrafo explicativo fixo sob o título | Texto repetido todo dia | Removido | Feito |
| Média | Programação | Botão "Adicionar entrega da frota" no meio da página | Ação principal escondida | Subiu para baixo do título | Feito |
| Média | Programação | Explicações das contas sempre abertas | Competem com os números | "Como é calculado", recolhido | Feito |
| Média | Resumo do lançamento | Ajuste de R$ 0,00, "Cobranças adicionais: Nenhuma" e "Usar a soma" com o frete já igual à soma | Ruído na conferência | Aparecem só quando há diferença | Feito |
| Média | Calendário | Placas repetidas em cada dia | Poluição; o que importa é a contagem | Mostra "3 viagens"; placas ao passar o mouse | Feito |
| Média | Programação | Capacidade, resumo e estoque empurram os manifestos para o fim | A lista operacional exige rolagem | Reordenar ou recolher blocos | **Pendente: decisão sua** |
| Média | Programação | "Capacidade do dia" com três linhas corridas (casa, terceiros, confirmado) | Difícil de comparar | Tabela de três linhas | Pendente |
| Baixa | Todas | Títulos grandes, painéis de números altos | Espaço desperdiçado | Compactados | Feito |
| Baixa | Relatório | Oito indicadores em duas linhas | Comparação ruim | Uma linha em tela larga | Feito |
| Baixa | Geral | Duas aparências de campo e de botão (Viagens x demais) | Parecem sistemas diferentes | Levar o estilo de Viagens às outras telas | Pendente |

## 3 e 4. Implementado e simplificado

Navegação, cabeçalhos, painéis de números, cartões e colunas do quadro, Capacidade e Estoque mais baixos.

## 5. O que saiu ou mudou de lugar

- Subtítulos de Fila, Trocar motorista (ficou o número do manifesto), Cobrança, Manifesto, Resumo, Editar lançado, Programação e Relatório.
  - Some também a orientação "A data é a do topo da tela" e "Entrega da frota não tem frete".
- "São 7 dígitos" e "Em quilos. Ex.: …" com o campo vazio; a conferência aparece quando se digita.
- Dica de marcar e arrastar no quadro: virou texto ao passar o mouse no cartão.
- "Para pagar mais (ajuda de custo, diária…)": ficou só o valor da soma e o botão de frete adicional.
- Regras do Resumo do dia e do Estoque: dentro de "Como é calculado".
- Placas no calendário: no texto ao passar o mouse (no celular, abrir o dia).

Avisos operacionais (fora da capacidade, pedidos sem confirmação, fora dos quadros, outra data) continuam visíveis.

## 6. Pendências

As três linhas "Pendente" da tabela e as telas não auditadas. Não foram medidos desempenho nem contraste.

## 7. Testes

- `node tests/rodar.js`: 175/175.
- `node tests/tela.js`: 10 fluxos, sem erro de JavaScript.
- Fotos de 15 telas antes e depois, computador e celular.

## 8. Efeito esperado

Menos rolagem (resumo do lançamento 1373 → 1142 px no computador e 1517 → 1238 px no celular; Programação 2183 → 1941 px no computador) e mais pedidos visíveis no quadro. O ganho de tempo na operação não foi medido.
