/**
 * A aba ENTREGA & TONELADA 2: o único arquivo que escreve nela.
 *
 * Regras de escrita:
 *   · só as colunas de CONFIG.COLUNAS_ESCRITAS; MÊS, VALOR (fórmula única da linha 2) e Extra Manual nunca são escritas;
 *   · um manifesto novo só entra em linhas totalmente vazias, depois do último pedido;
 *   · edição e cancelamento só mexem em linhas que continuam exatamente como a tela as deixou;
 *   · se a escrita falhar no meio, o que já foi escrito é desfeito.
 *
 * Uma "linha" é {responsavel, data: 'yyyy-MM-dd', pedido, peso, custo, tipo, manifesto, motorista, valorPago, motivo}.
 */

var CAMPOS_NUMERICOS_ENTREGA = { pedido: true, peso: true, custo: true, manifesto: true, valorPago: true };

function tipoDaPlanilha_(t) {
  var n = String(t == null ? '' : t).trim().toUpperCase();
  return /^INTER/.test(n) ? 'INTER ESTADUAL' : n;
}

/** Célula → valor comparável. Número que não é número (peso "4.") continua como texto, para não parecer vazio. */
function valorDaEntrega_(v, campo) {
  if (v === null || v === undefined) v = '';
  if (campo === 'data') {
    if (v instanceof Date) return dataIsoDeDate_(v);
    var d = dataHoraBR(v);
    return d && !d.invalida ? d.iso : String(v).trim();
  }
  if (CAMPOS_NUMERICOS_ENTREGA[campo] || campo === 'extra') {
    if (v === '') return '';
    var n = typeof v === 'number' ? v : numeroBR(v);
    return n === null ? String(v).trim() : Math.round(n * 10000) / 10000;
  }
  var texto = String(v).replace(/^'/, '').trim();
  return campo === 'tipo' ? tipoDaPlanilha_(texto) : texto;
}

/** Linha da tela → célula. */
function celulaDaEntrega_(linha, campo) {
  if (linha._cru && linha._cru[campo] !== undefined) return linha._cru[campo];
  var v = linha[campo];
  if (v === null || v === undefined || v === '') return '';
  if (campo === 'data') return paraCelula_(v, 'data');
  if (CAMPOS_NUMERICOS_ENTREGA[campo]) return typeof v === 'number' ? v : String(v);
  if (campo === 'tipo') return CONFIG.TIPO_NA_PLANILHA[v] || v;
  return textoSeguro(v, 2000);
}

/**
 * Lê a aba inteira.
 * @return {{sheet, mapa, linhas: Object[]}}  `linhas`: uma por linha da planilha a partir de PRIMEIRA_LINHA, com
 *   `_linha`, `_vazia` (nada nas colunas que a tela escreve nem em Extra Manual) e `_pedido` (é uma linha de frete:
 *   tem pedido, peso, motorista ou Valor Pago; um número de manifesto solto não conta).
 */
function repoLerEntregas_() {
  var sh = aba_(CONFIG.ABA_ENTREGAS);
  var larg = Math.max(sh.getLastColumn(), 1), ult = sh.getLastRow();
  var cab = sh.getRange(1, 1, 1, larg).getDisplayValues()[0];
  var colunas = Object.assign({}, CONFIG.COLUNAS_ESCRITAS, CONFIG.COLUNAS_LIDAS);
  var r = mapearCabecalhos(cab, colunas);
  if (r.faltando.length) throw new Error('A aba ' + CONFIG.ABA_ENTREGAS + ' está sem as colunas: ' + r.faltando.join(', ') + '. Nada foi gravado.');
  var inicio = CONFIG.PRIMEIRA_LINHA;
  var valores = ult >= inicio ? sh.getRange(inicio, 1, ult - inicio + 1, larg).getValues() : [];
  var campos = Object.keys(CONFIG.COLUNAS_ESCRITAS).concat('extra');
  var linhas = valores.map(function (v, i) {
    var o = { _linha: inicio + i, _vazia: true };
    campos.forEach(function (c) {
      o[c] = valorDaEntrega_(v[r.mapa[c] - 1], c);
      if (o[c] !== '') o._vazia = false;
    });
    o._pedido = o.pedido !== '' || o.peso !== '' || o.motorista !== '' || o.valorPago !== '';
    return o;
  });
  return { sheet: sh, mapa: r.mapa, linhas: linhas };
}

/**
 * Só o que "o manifesto ainda tem linhas na planilha?" precisa: cinco colunas, sem converter o resto da aba inteira.
 * Devolve o mesmo formato que lancMarcarSemLinhas_ lê ({linhas: [{_pedido, manifesto}]}), com as mesmas regras de repoLerEntregas_.
 */
function repoManifestosComLinhas_() {
  var sh = aba_(CONFIG.ABA_ENTREGAS);
  var larg = Math.max(sh.getLastColumn(), 1), ult = sh.getLastRow();
  var cab = sh.getRange(1, 1, 1, larg).getDisplayValues()[0];
  var r = mapearCabecalhos(cab, Object.assign({}, CONFIG.COLUNAS_ESCRITAS, CONFIG.COLUNAS_LIDAS));
  if (r.faltando.length) throw new Error('A aba ' + CONFIG.ABA_ENTREGAS + ' está sem as colunas: ' + r.faltando.join(', ') + '. Nada foi gravado.');
  var inicio = CONFIG.PRIMEIRA_LINHA, n = ult - inicio + 1, campos = ['manifesto', 'pedido', 'peso', 'motorista', 'valorPago'];
  if (n < 1) return { linhas: [] };
  var col = {};
  campos.forEach(function (c) { col[c] = sh.getRange(inicio, r.mapa[c], n, 1).getValues(); });
  var linhas = [];
  for (var i = 0; i < n; i++) {
    var o = {};
    campos.forEach(function (c) { o[c] = valorDaEntrega_(col[c][i][0], c); });
    if (o.pedido !== '' || o.peso !== '' || o.motorista !== '' || o.valorPago !== '') linhas.push({ _pedido: true, manifesto: o.manifesto });
  }
  return { linhas: linhas };
}

/** As linhas de frete de um manifesto, na ordem da planilha. */
function entregasDoManifesto_(lida, numero) {
  return lida.linhas.filter(function (l) { return l._pedido && l.manifesto === numero; });
}

function entregasIguais_(a, b) {
  if (a.length !== b.length) return false;
  return a.every(function (x, i) {
    return Object.keys(CONFIG.COLUNAS_ESCRITAS).concat('extra').every(function (c) {
      var um = valorDaEntrega_(x[c], c), outro = valorDaEntrega_(b[i][c], c);
      // trocar à mão o nome completo pelo curto (ou o contrário) não conta como alteração
      return um === outro || (c === 'motorista' && (ehNomeCurtoDe_(um, outro) || ehNomeCurtoDe_(outro, um)));
    });
  });
}

function entregasContiguas_(linhas) {
  return linhas.every(function (l, i) { return !i || l._linha === linhas[i - 1]._linha + 1; });
}

/**
 * Até onde as fórmulas de MÊS e VALOR calculam. Um intervalo aberto (B2:B) não tem fim: devolve Infinity.
 * Sem fórmula na linha 2 a estrutura mudou, e nada é gravado.
 */
function limiteDasFormulas_(lida) {
  var limite = Infinity;
  ['mes', 'valor'].forEach(function (c) {
    var f = String(lida.sheet.getRange(2, lida.mapa[c]).getFormula() || '');
    if (!f) throw new Error('A célula da linha 2 da coluna ' + CONFIG.COLUNAS_LIDAS[c] + ' não tem mais a fórmula. Confira a aba ' + CONFIG.ABA_ENTREGAS + ' antes de lançar.');
    var re = /\$?[A-Z]{1,3}\$?\d+:\$?[A-Z]{1,3}\$?(\d+)/g, m;
    while ((m = re.exec(f))) limite = Math.min(limite, Number(m[1]));
  });
  return limite;
}

function exigirFormulasAte_(lida, linha) {
  var limite = limiteDasFormulas_(lida);
  if (linha > limite) {
    throw new Error('As fórmulas de MÊS e VALOR só vão até a linha ' + limite + ', e o lançamento chegaria à linha ' + linha +
      '. Troque o fim dos intervalos nas fórmulas da linha 2 (por exemplo, B2:B' + limite + ' por B2:B) e tente de novo. Nada foi gravado.');
  }
}

/** Os valores que a lista suspensa da célula aceita, quando ela recusa os demais; null = aceita qualquer coisa. */
function listaRestrita_(regra) {
  if (!regra || regra.getAllowInvalid() || String(regra.getCriteriaType()) !== 'VALUE_IN_LIST') return null;
  return regra.getCriteriaValues()[0] || [];
}

/** O item da lista para este texto: igual, ou diferente só por espaços nas pontas (a lista tem nomes assim). null = recusado. */
function itemDaLista_(lista, v) {
  if (lista.indexOf(v) >= 0) return v;
  var alvo = String(v).trim();
  var achado = lista.filter(function (x) { return String(x).trim() === alvo; })[0];
  return achado === undefined ? null : achado;
}

/**
 * Confere, antes de escrever, as listas que fariam a escrita falhar no meio, e guarda em `_cru` a grafia exata do item.
 * Cada linha é conferida na célula que vai receber; as que ainda serão inseridas herdam a lista da última existente.
 * @param existentes quantas das linhas, a partir de `inicio`, já existem para este bloco
 * @param soAjustar não recusa nada (usado para restaurar o que já estava na planilha)
 */
function exigirValoresAceitos_(lida, inicio, existentes, linhas, soAjustar) {
  var conferir = Math.max(1, Math.min(existentes, linhas.length, lida.sheet.getMaxRows() - inicio + 1));
  var primeira = Math.min(inicio, lida.sheet.getMaxRows());
  ['responsavel', 'tipo', 'motorista'].forEach(function (c) {
    var regras = lida.sheet.getRange(primeira, lida.mapa[c], conferir, 1).getDataValidations(), novos = [];
    linhas.forEach(function (l, i) {
      var v = String(celulaDaEntrega_(l, c)), lista = listaRestrita_(regras[Math.min(i, conferir - 1)][0]);
      if (!v || !lista) return;
      var item = itemDaLista_(lista, v);
      if (item !== null) { l._cru = l._cru || {}; l._cru[c] = item; return; }
      // motorista que ainda não está na lista entra nela, em vez de recusar o lançamento
      if (c === 'motorista' && !soAjustar && (novos.indexOf(v) >= 0 || acrescentarMotoristaNaLista_(lida, primeira, existentes, regras[0][0], v))) { novos.push(v); return; }
      if (!soAjustar) throw new Error('"' + v + '" não está na lista da coluna ' + CONFIG.COLUNAS_ESCRITAS[c] + '. Acrescente na validação de dados da planilha e tente de novo. Nada foi gravado.');
    });
  });
}

/**
 * Põe o nome na lista suspensa da coluna Motorista, das linhas que vão receber este lançamento para baixo (num
 * manifesto novo) ou só nas dele (numa edição). As linhas de fretes antigos não são tocadas.
 * @return false se não deu (lista cheia, coluna protegida ou lista vinda de um intervalo): aí o lançamento é recusado
 */
function acrescentarMotoristaNaLista_(lida, primeira, existentes, regra, nome) {
  var lista = listaRestrita_(regra);
  if (!lista || lista.length >= MAXIMO_DA_LISTA) return false;
  try {
    var linhas = Math.max(1, Math.min(existentes, lida.sheet.getMaxRows() - primeira + 1));
    var nova = regra.copy().requireValueInList(lista.concat([nome]), regra.getCriteriaValues()[1] !== false).build();
    lida.sheet.getRange(primeira, lida.mapa.motorista, linhas, 1).setDataValidation(nova);
    SpreadsheetApp.flush();
  } catch (e) {
    console.error('Não consegui acrescentar "' + nome + '" à lista de motoristas: ' + e);
    return false;
  }
  registrarLog_('MOTORISTA NA LISTA', usuario_(), nome);
  return true;
}
/** Quantos itens o Google aceita numa lista digitada na validação. */
var MAXIMO_DA_LISTA = 500;

/** "Ney Rocha" é o nome curto de "NEY ROCHA DE MATOS SOBRINHO": as primeiras palavras, pelo menos duas. */
function ehNomeCurtoDe_(curto, completo) {
  var a = normalizar(curto), b = normalizar(completo);
  return a.indexOf(' ') > 0 && b.indexOf(a + ' ') === 0;
}

/**
 * O nome que vai para a coluna Motorista: a equipe usa nomes curtos na lista, e o cadastro pode ter o completo. Só
 * encurta quando as duas primeiras palavras (ou mais) batem; um primeiro nome sozinho pode ser de outra pessoa.
 */
function nomeNaColuna_(lida, nome) {
  var linha = Math.min(posicaoLivre_(lida, 1), lida.sheet.getMaxRows());
  var lista = listaRestrita_(lida.sheet.getRange(linha, lida.mapa.motorista).getDataValidation()) || [];
  var curtos = lista.filter(function (x) { return ehNomeCurtoDe_(x, nome); })
    .sort(function (a, b) { return String(a).length - String(b).length; });
  return curtos.length ? String(curtos[0]).trim() : nome;
}

/** Lê uma vez a lista da coluna Motorista onde entrará o próximo lançamento e devolve a pergunta "este nome é aceito?". */
function aceitaNaColunaMotorista_() {
  var lida = repoLerEntregas_(), linha = Math.min(posicaoLivre_(lida, 1), lida.sheet.getMaxRows());
  var lista = listaRestrita_(lida.sheet.getRange(linha, lida.mapa.motorista).getDataValidation());
  return function (nome) { return !lista || itemDaLista_(lista, nome) !== null; };
}

/** Colunas escritas em blocos vizinhos, para gastar menos chamadas sem passar por cima de MÊS, VALOR e Extra Manual. */
function blocosDeColunas_(mapa) {
  var campos = Object.keys(CONFIG.COLUNAS_ESCRITAS).sort(function (a, b) { return mapa[a] - mapa[b]; }), blocos = [];
  campos.forEach(function (c) {
    var ult = blocos[blocos.length - 1];
    if (ult && mapa[c] === mapa[ult[ult.length - 1]] + 1) ult.push(c); else blocos.push([c]);
  });
  return blocos;
}

function escreverEntregas_(lida, inicio, linhas) {
  if (!linhas.length) return;
  blocosDeColunas_(lida.mapa).forEach(function (bloco) {
    lida.sheet.getRange(inicio, lida.mapa[bloco[0]], linhas.length, bloco.length)
      .setValues(linhas.map(function (l) { return bloco.map(function (c) { return celulaDaEntrega_(l, c); }); }));
  });
}

function apagarCelulas_(lida, inicio, n) {
  var vazias = [];
  for (var i = 0; i < n; i++) vazias.push({});
  escreverEntregas_(lida, inicio, vazias);
}

/** Primeira linha, depois do último pedido, em que cabem `n` linhas totalmente vazias. */
function posicaoLivre_(lida, n) {
  var ultimoPedido = lida.linhas.reduce(function (u, l) { return l._pedido ? l._linha : u; }, CONFIG.PRIMEIRA_LINHA - 1);
  var inicio = ultimoPedido + 1, livres = 0;
  for (var linha = inicio; livres < n; linha++) {
    var l = lida.linhas[linha - CONFIG.PRIMEIRA_LINHA];
    if (!l || l._vazia) livres++;
    else { livres = 0; inicio = linha + 1; }
  }
  return inicio;
}

/** Escreve um manifesto novo. @return a linha em que ele começou. */
function repoIncluirEntregas_(linhas) {
  var lida = repoLerEntregas_(), inicio = posicaoLivre_(lida, linhas.length), fim = inicio + linhas.length - 1;
  exigirFormulasAte_(lida, fim);
  var maximo = lida.sheet.getMaxRows();
  exigirValoresAceitos_(lida, inicio, maximo - inicio + 1, linhas);
  if (fim > maximo) { lida.sheet.insertRowsAfter(maximo, fim - maximo); exigirFormulasAte_(lida, fim); }
  try {
    escreverEntregas_(lida, inicio, linhas);
    SpreadsheetApp.flush();
  } catch (e) {
    // as linhas estavam vazias: limpar não apaga nada de ninguém
    try { apagarCelulas_(lida, inicio, linhas.length); SpreadsheetApp.flush(); } catch (e2) { console.error('Falha ao desfazer: ' + e2); }
    throw e;
  }
  return inicio;
}

/** Muda o tamanho do bloco que começa em `inicio` (bloco.tamanho acompanha o que já foi feito) e escreve o conteúdo. */
function trocarBloco_(lida, inicio, bloco, linhas) {
  if (linhas.length > bloco.tamanho) lida.sheet.insertRowsAfter(inicio + bloco.tamanho - 1, linhas.length - bloco.tamanho);
  else if (linhas.length < bloco.tamanho) lida.sheet.deleteRows(inicio + linhas.length, bloco.tamanho - linhas.length);
  bloco.tamanho = linhas.length;
  escreverEntregas_(lida, inicio, linhas);
}

/**
 * Substitui as linhas de um manifesto que a tela escreveu (`antes`) pelas novas (`depois`; vazio = cancelamento,
 * as linhas saem da aba). Só mexe se a planilha continuar exatamente como `antes`, em linhas seguidas.
 */
function repoSubstituirEntregas_(numero, antes, depois) {
  var lida = repoLerEntregas_(), atuais = entregasDoManifesto_(lida, numero);
  if (!entregasIguais_(atuais, antes) || !entregasContiguas_(atuais)) throw new Error(mensagemAlteradoNaPlanilha_(numero) + ' Nada foi gravado.');
  var inicio = atuais[0]._linha;
  if (depois.length) {
    exigirValoresAceitos_(lida, inicio, antes.length, depois);
    if (depois.length > antes.length) exigirFormulasAte_(lida, inicio + depois.length - 1);
  }
  exigirValoresAceitos_(lida, inicio, antes.length, antes, true);
  var bloco = { tamanho: antes.length };
  try {
    trocarBloco_(lida, inicio, bloco, depois);
    SpreadsheetApp.flush();
    if (depois.length > antes.length) exigirFormulasAte_(lida, inicio + depois.length - 1);
  } catch (e) {
    try { trocarBloco_(lida, inicio, bloco, antes); SpreadsheetApp.flush(); }
    catch (e2) { console.error('Falha ao desfazer: ' + e2); }
    throw e;
  }
}

/**
 * Não sobrou linha com o número do manifesto, mas há linha igual a uma das que a tela escreveu (mesmo pedido, peso,
 * valor, data e motorista) com outro número: provavelmente só trocaram o número, e o frete continua na planilha.
 * @return a primeira dessas linhas, ou null
 */
function entregaRenumerada_(lida, esperado) {
  var campos = ['pedido', 'peso', 'custo', 'data', 'motorista'];
  return lida.linhas.filter(function (l) {
    return l._pedido && esperado.some(function (e) {
      return campos.every(function (c) { return valorDaEntrega_(l[c], c) === valorDaEntrega_(e[c], c); });
    });
  })[0] || null;
}

function mensagemApagadoNaPlanilha_(numero) {
  return 'As linhas do manifesto ' + numero + ' foram apagadas direto na ' + CONFIG.ABA_ENTREGAS + '. Para registrar a exclusão, use "Excluir"; se foi engano, restaure as linhas na planilha.';
}

function mensagemAlteradoNaPlanilha_(numero) {
  return 'O manifesto ' + numero + ' foi alterado direto na ' + CONFIG.ABA_ENTREGAS + ' (ou as linhas dele foram separadas). Para não sobrescrever, a tela não edita nem cancela: ajuste na própria planilha.';
}
