/**
 * Abas APP_* da planilha e leitura (somente leitura) da planilha do controle.
 * A ENTREGA & TONELADA 2 fica em Entregas.js. As colunas são achadas pelo cabeçalho.
 */

var FORMATO_CELULA = { texto: '@', longo: '@', datahora: 'dd/mm/yyyy hh:mm:ss', data: 'dd/mm/yyyy', numero: '#,##0.00##', inteiro: '0' };

function propriedade_(nome) {
  return PropertiesService.getScriptProperties().getProperty(nome) || '';
}

var PLANILHA_ABERTA = null;
function planilha_() {
  if (PLANILHA_ABERTA) return PLANILHA_ABERTA;
  var id = propriedade_('PLANILHA_ID');
  if (!id) throw new Error('Falta a propriedade de script PLANILHA_ID (o ID que aparece na URL da planilha): Configurações do projeto → Propriedades do script.');
  PLANILHA_ABERTA = SpreadsheetApp.openById(id);
  return PLANILHA_ABERTA;
}

function aba_(nome, obrigatoria) {
  var sh = planilha_().getSheetByName(nome);
  if (!sh && obrigatoria !== false) throw new Error('Aba "' + nome + '" não existe. Rode a função "setup" no editor do Apps Script.');
  return sh;
}

function doisDig_(n) { return (n < 10 ? '0' : '') + n; }
/**
 * Datas são lidas e gravadas no fuso DA PLANILHA, que pode não ser o do script: gravar a meia-noite do fuso do script
 * numa planilha atrasada em relação a ele faria o dia 30 aparecer como 29.
 * Utilities.formatDate é lento em milhares de células, e as datas se repetem muito: cada instante é formatado uma vez.
 */
var FUSO_DA_PLANILHA = null, DATAS_FORMATADAS = {};
function fusoDaPlanilha_() { return FUSO_DA_PLANILHA || (FUSO_DA_PLANILHA = planilha_().getSpreadsheetTimeZone()); }
function formatarNaPlanilha_(d, formato) {
  var chave = formato + '|' + d.getTime();
  return DATAS_FORMATADAS[chave] || (DATAS_FORMATADAS[chave] = Utilities.formatDate(d, fusoDaPlanilha_(), formato));
}
function dataIsoDeDate_(d) { return formatarNaPlanilha_(d, 'yyyy-MM-dd'); }
function dataHoraDeDate_(d) { return formatarNaPlanilha_(d, 'dd/MM/yyyy HH:mm:ss'); }

/** Valor da célula → valor do sistema (datas como texto, números como número ou null). */
function deCelula_(v, tipo) {
  if (tipo === 'datahora') {
    if (v instanceof Date) return dataHoraDeDate_(v);
    var d = dataHoraBR(v);
    return d && !d.invalida ? d.texto : '';
  }
  if (tipo === 'data') {
    if (v instanceof Date) return dataIsoDeDate_(v);
    var e = dataHoraBR(v);
    return e && !e.invalida ? e.iso : '';
  }
  if (tipo === 'numero' || tipo === 'inteiro') {
    if (v === '' || v == null) return null;
    return typeof v === 'number' ? v : numeroBR(v);
  }
  if (v instanceof Date) return dataHoraDeDate_(v);
  return String(v == null ? '' : v).trim();
}

/** Valor do sistema → valor da célula. */
function paraCelula_(v, tipo) {
  if (v == null || v === '') return '';
  if (tipo === 'datahora' || tipo === 'data') {
    var d = dataHoraBR(v);
    if (!d || d.invalida) return '';
    return tipo === 'data' ? Utilities.parseDate(d.iso, fusoDaPlanilha_(), 'yyyy-MM-dd') : Utilities.parseDate(d.texto, fusoDaPlanilha_(), 'dd/MM/yyyy HH:mm:ss');
  }
  if (tipo === 'numero' || tipo === 'inteiro') return typeof v === 'number' ? v : (numeroBR(v) === null ? '' : numeroBR(v));
  return textoSeguro(v, tipo === 'longo' ? 45000 : 2000);
}

/** Lê uma aba inteira cujo cabeçalho está na linha 1. `objetos` levam `_linha`. */
function lerAba_(nomeAba, campos, planilha) {
  var sh = planilha ? planilha.getSheetByName(nomeAba) : aba_(nomeAba);
  if (!sh) throw new Error('A aba ' + nomeAba + ' não existe.');
  var larg = Math.max(sh.getLastColumn(), 1), ult = sh.getLastRow();
  var cab = sh.getRange(1, 1, 1, larg).getDisplayValues()[0];
  var r = mapearCabecalhos(cab, titulosDe(campos));
  if (r.faltando.length) throw new Error('A aba ' + nomeAba + ' está sem as colunas: ' + r.faltando.join(', ') + '. Rode a função "setup" no editor do Apps Script.');
  var valores = ult >= 2 ? sh.getRange(2, 1, ult - 1, larg).getValues() : [];
  var objetos = valores.map(function (v, i) { return objetoDaLinha_(v, i + 2, campos, r.mapa); });
  return { sheet: sh, mapa: r.mapa, largura: larg, valores: valores, objetos: objetos };
}

function objetoDaLinha_(valores, linha, campos, mapa) {
  var o = { _linha: linha };
  campos.forEach(function (c) { o[c.id] = deCelula_(valores[mapa[c.id] - 1], c.tipo); });
  return o;
}

function linhaDeObjeto_(o, campos, mapa, largura, base) {
  var linha = base ? base.slice() : new Array(largura).fill('');
  campos.forEach(function (c) { if (c.id in o) linha[mapa[c.id] - 1] = paraCelula_(o[c.id], c.tipo); });
  return linha;
}

function formatosDaLinha_(campos, mapa, largura) {
  var f = new Array(largura).fill('@');
  campos.forEach(function (c) { f[mapa[c.id] - 1] = FORMATO_CELULA[c.tipo] || '@'; });
  return f;
}

/** Acrescenta linhas no fim de uma aba APP_*, com o formato de cada coluna. */
function anexarLinhas_(sh, linhas, formatos) {
  if (!linhas.length) return 0;
  var inicio = sh.getLastRow() + 1;
  var falta = inicio + linhas.length - 1 - sh.getMaxRows();
  if (falta > 0) sh.insertRowsAfter(sh.getMaxRows(), falta);
  var rng = sh.getRange(inicio, 1, linhas.length, linhas[0].length);
  if (formatos) rng.setNumberFormats(linhas.map(function () { return formatos; }));
  rng.setValues(linhas);
  return inicio;
}

function criarAba_(nome, campos, oculta) {
  var sh = planilha_().insertSheet(nome);
  sh.getRange(1, 1, 1, campos.length).setValues([campos.map(function (c) { return c.titulo; })]).setFontWeight('bold');
  sh.setFrozenRows(1);
  if (oculta) sh.hideSheet();
  return sh;
}

// ── motoristas ──────────────────────────────────────────────────────────────

function repoAppPronto_() {
  var ss = planilha_();
  return [CONFIG.ABA_MOTORISTAS, CONFIG.ABA_LANCAMENTOS, CONFIG.ABA_ENTREGAS].every(function (n) { return !!ss.getSheetByName(n); });
}

function repoLerMotoristas_() {
  return lerAba_(CONFIG.ABA_MOTORISTAS, CAMPOS_MOTORISTA).objetos.filter(function (o) { return o.nome; });
}

function repoAnexarMotoristas_(motoristas) {
  var aba = lerAba_(CONFIG.ABA_MOTORISTAS, CAMPOS_MOTORISTA);
  anexarLinhas_(aba.sheet, motoristas.map(function (m) { return linhaDeObjeto_(m, CAMPOS_MOTORISTA, aba.mapa, aba.largura); }),
    motoristas.map(function () { return formatosDaLinha_(CAMPOS_MOTORISTA, aba.mapa, aba.largura); })[0]);
  SpreadsheetApp.flush();
}

/** Os textos da lista de veículos da aba CONFIG (placas e códigos). Sem a aba, não há fictícios. */
function repoLerListaDeVeiculos_() {
  var f = CONFIG.LANCAMENTO.FICTICIOS, sh = planilha_().getSheetByName(f.ABA);
  if (!sh) return [];
  var linhas = Math.min(f.ULTIMA_LINHA, sh.getMaxRows()) - f.PRIMEIRA_LINHA + 1;
  if (linhas < 1) return [];
  return sh.getRange(f.PRIMEIRA_LINHA, f.COLUNA, linhas, 1).getValues().map(function (l) { return String(l[0] == null ? '' : l[0]).trim(); });
}

// ── lançamentos ─────────────────────────────────────────────────────────────

/**
 * A APP_LANCAMENTOS só cresce e era lida inteira várias vezes em cada gravação. Sob a trava só esta execução escreve
 * nela, então a primeira leitura é guardada e acompanha as gravações. Fora da trava, cada leitura vai à planilha.
 */
var GUARDAR_LANCAMENTOS = false, LANCAMENTOS_LIDOS = null;

function repoGuardarLeituras_(ligado) {
  GUARDAR_LANCAMENTOS = ligado;
  LANCAMENTOS_LIDOS = null;
}

function abaDeLancamentos_() {
  if (LANCAMENTOS_LIDOS) return LANCAMENTOS_LIDOS;
  var aba = lerAba_(CONFIG.ABA_LANCAMENTOS, CAMPOS_LANCAMENTO);
  if (GUARDAR_LANCAMENTOS) LANCAMENTOS_LIDOS = aba;
  return aba;
}

function repoLerLancamentos_() {
  return abaDeLancamentos_().objetos.filter(function (o) { return o.manifesto; });
}

function repoGravarLancamento_(linha) {
  var aba = abaDeLancamentos_();
  LANCAMENTOS_LIDOS = null;   // se a escrita falhar no meio, a próxima leitura volta à planilha
  var n = anexarLinhas_(aba.sheet, [linhaDeObjeto_(linha, CAMPOS_LANCAMENTO, aba.mapa, aba.largura)], formatosDaLinha_(CAMPOS_LANCAMENTO, aba.mapa, aba.largura));
  SpreadsheetApp.flush();
  if (!GUARDAR_LANCAMENTOS) return;
  // só a linha nova é relida, para guardar o que a planilha de fato ficou mostrando
  aba.objetos.push(objetoDaLinha_(aba.sheet.getRange(n, 1, 1, aba.largura).getValues()[0], n, CAMPOS_LANCAMENTO, aba.mapa));
  LANCAMENTOS_LIDOS = aba;
}

/** Muda só a célula Gravação da tentativa mais recente daquele envio (as anteriores, que falharam, continuam como estão). */
function repoMarcarGravacao_(idEnvio, gravacao) {
  var aba = abaDeLancamentos_(), guardada = LANCAMENTOS_LIDOS;
  LANCAMENTOS_LIDOS = null;
  var ultima = aba.objetos.filter(function (o) { return o.idEnvio === idEnvio; }).pop();
  if (ultima) aba.sheet.getRange(ultima._linha, aba.mapa.gravacao).setValue(gravacao);
  SpreadsheetApp.flush();
  if (ultima) ultima.gravacao = gravacao;
  LANCAMENTOS_LIDOS = guardada;
}

// ── base de erros ───────────────────────────────────────────────────────────

function repoLerOcorrencias_() {
  return lerAba_(CONFIG.ABA_OCORRENCIAS, CAMPOS_OCORRENCIA).objetos.filter(function (o) { return o.idEnvio; });
}

function repoAnexarOcorrencias_(lista) {
  var aba = lerAba_(CONFIG.ABA_OCORRENCIAS, CAMPOS_OCORRENCIA);
  anexarLinhas_(aba.sheet, lista.map(function (o) { return linhaDeObjeto_(o, CAMPOS_OCORRENCIA, aba.mapa, aba.largura); }),
    formatosDaLinha_(CAMPOS_OCORRENCIA, aba.mapa, aba.largura));
  SpreadsheetApp.flush();
}

function repoLerPedidosFora_() {
  return lerAba_(CONFIG.ABA_PEDIDOS_FORA, CAMPOS_PEDIDO_FORA).objetos.filter(function (o) { return o.chave; });
}

function repoAnexarPedidosFora_(lista) {
  var aba = lerAba_(CONFIG.ABA_PEDIDOS_FORA, CAMPOS_PEDIDO_FORA), formatos = formatosDaLinha_(CAMPOS_PEDIDO_FORA, aba.mapa, aba.largura);
  anexarLinhas_(aba.sheet, lista.map(function (o) { return linhaDeObjeto_(o, CAMPOS_PEDIDO_FORA, aba.mapa, aba.largura); }), formatos);
  SpreadsheetApp.flush();
}

/** A aba do resumo é só do sistema: é limpa e escrita de novo. */
function repoGravarResumo_(linhas) {
  var sh = aba_(CONFIG.ABA_RESUMO);
  sh.clearContents();
  if (linhas.length > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), linhas.length - sh.getMaxRows());
  sh.getRange(1, 1, linhas.length, linhas[0].length).setValues(linhas);
  SpreadsheetApp.flush();
}

/** Acrescenta à direita as colunas que uma versão nova do sistema passou a usar. @return os títulos criados */
function repoCompletarColunas_(nome, campos) {
  var sh = aba_(nome), larg = Math.max(sh.getLastColumn(), 1);
  var faltando = mapearCabecalhos(sh.getRange(1, 1, 1, larg).getDisplayValues()[0], titulosDe(campos)).faltando;
  if (!faltando.length) return [];
  var sobra = larg + faltando.length - sh.getMaxColumns();
  if (sobra > 0) sh.insertColumnsAfter(sh.getMaxColumns(), sobra);
  sh.getRange(1, larg + 1, 1, faltando.length).setValues([faltando]).setFontWeight('bold');
  SpreadsheetApp.flush();
  return faltando;
}

// ── programação ─────────────────────────────────────────────────────────────

function repoProgramacaoPronta_() { return !!planilha_().getSheetByName(CONFIG.ABA_PROGRAMACAO); }

function repoLerProgramacao_() {
  return lerAba_(CONFIG.ABA_PROGRAMACAO, CAMPOS_PROGRAMACAO).objetos.filter(function (o) { return o.id; });
}

/** Regrava a linha lida em `antes` (sob a trava) ou acrescenta uma nova. Colunas que alguém criou à direita ficam. */
function repoSalvarProgramacao_(o, antes) {
  var aba = lerAba_(CONFIG.ABA_PROGRAMACAO, CAMPOS_PROGRAMACAO), formatos = formatosDaLinha_(CAMPOS_PROGRAMACAO, aba.mapa, aba.largura);
  var linha = linhaDeObjeto_(o, CAMPOS_PROGRAMACAO, aba.mapa, aba.largura, antes ? aba.valores[antes._linha - 2] : null);
  if (antes) aba.sheet.getRange(antes._linha, 1, 1, aba.largura).setNumberFormats([formatos]).setValues([linha]);
  else anexarLinhas_(aba.sheet, [linha], formatos);
  SpreadsheetApp.flush();
}

/** A planilha separada que o app divide com o bot de ligações. */
function repoPlanilhaDoBot_() {
  var id = propriedade_('PEDIDOS_PLANILHA_ID');
  if (!id) throw new Error('falta a propriedade de script PEDIDOS_PLANILHA_ID');
  try { return SpreadsheetApp.openById(id); }
  catch (e) { throw new Error('não consegui abrir a planilha dos pedidos (confira o PEDIDOS_PLANILHA_ID e o acesso)'); }
}

/**
 * Acrescenta os pedidos de um envio na aba que o bot lê para separar.
 * @return false se esse envio já estava lá (a resposta tinha se perdido)
 */
function repoAnexarSeparacao_(envio, linhas) {
  var planilha = repoPlanilhaDoBot_(), sh = planilha.getSheetByName(CONFIG.ABA_SEPARACAO_BOT);
  if (!sh) {
    sh = planilha.insertSheet(CONFIG.ABA_SEPARACAO_BOT);
    sh.getRange(1, 1, 1, CAMPOS_SEPARACAO_BOT.length).setValues([CAMPOS_SEPARACAO_BOT.map(function (c) { return c.titulo; })]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  var aba = lerAba_(CONFIG.ABA_SEPARACAO_BOT, CAMPOS_SEPARACAO_BOT, planilha);
  if (aba.objetos.some(function (o) { return o.envio === envio; })) return false;
  var formatos = formatosDaLinha_(CAMPOS_SEPARACAO_BOT, aba.mapa, aba.largura);
  anexarLinhas_(aba.sheet, linhas.map(function (l) { return linhaDeObjeto_(l, CAMPOS_SEPARACAO_BOT, aba.mapa, aba.largura); }), formatos);
  SpreadsheetApp.flush();
  return true;
}

/** O que foi enviado para a separação numa data e o que o bot devolveu sobre cada pedido. */
function repoLerSeparacao_(data) {
  var planilha = repoPlanilhaDoBot_();
  var ler = function (aba, campos) {
    if (!planilha.getSheetByName(aba)) return [];
    return lerAba_(aba, campos, planilha).objetos.filter(function (o) { return String(o.dataEntrega) === data; });
  };
  return { envios: ler(CONFIG.ABA_SEPARACAO_BOT, CAMPOS_SEPARACAO_BOT), situacoes: ler(CONFIG.ABA_SITUACAO_BOT, CAMPOS_SITUACAO_BOT) };
}

/**
 * A aba STATUS do bot: colunas achadas pelo nome do cabeçalho. null se o bot ainda não criou a aba.
 * As datas valem como aparecem na tela, como na aba PEDIDOS (o fuso da outra planilha pode ser diferente).
 */
function repoLerStatusDoBot_() {
  var planilha = repoPlanilhaDoBot_(), sh = planilha.getSheetByName(CONFIG.ABA_STATUS_BOT);
  if (!sh || !sh.getLastRow()) return null;
  var aba;
  try { aba = lerAba_(CONFIG.ABA_STATUS_BOT, CAMPOS_STATUS_BOT, planilha); }
  catch (e) { aba = lerAba_(CONFIG.ABA_STATUS_BOT, CAMPOS_STATUS_BOT_SEM_PRONTO, planilha); }   // bot ainda sem a coluna "Pronto para gerar"
  var n = aba.valores.length;
  if (n) ['dataEntrega', 'lidoEm'].forEach(function (id) {
    var vistas = sh.getRange(2, aba.mapa[id], n, 1).getDisplayValues();
    aba.objetos.forEach(function (o, i) { o[id] = String(vistas[i][0] || '').trim(); });
  });
  return aba.objetos.filter(function (o) { return o.pedido; });
}

/** Pedidos enviados pelo bot de ligações. */
function repoLerPedidosDoBot_() {
  var planilha = repoPlanilhaDoBot_();
  var aba;
  try { aba = lerAba_(CONFIG.ABA_PEDIDOS_BOT, CAMPOS_PEDIDO_BOT, planilha); }
  catch (e) {   // bot ainda sem a coluna da rota ou do peso
    try { aba = lerAba_(CONFIG.ABA_PEDIDOS_BOT, CAMPOS_PEDIDO_BOT_SEM_ROTA, planilha); }
    catch (e2) { aba = lerAba_(CONFIG.ABA_PEDIDOS_BOT, CAMPOS_PEDIDO_BOT_SEM_PESO, planilha); }
  }
  // A data da entrega vale como aparece na planilha do bot ("03/12/2026"): uma célula de data lida como Date mudaria de dia
  // se o fuso da planilha do bot for diferente do desta.
  try {
    var n = aba.valores.length;
    if (n && aba.mapa.dataEntrega) {
      var vistas = aba.sheet.getRange(2, aba.mapa.dataEntrega, n, 1).getDisplayValues();
      aba.objetos.forEach(function (o, i) { var t = String(vistas[i][0] || '').trim(); if (t) o.dataEntrega = t; });
    }
  } catch (e) { /* fica a data lida como texto */ }
  return aba.objetos.filter(function (o) { return o.pedido; });
}

// ── fila de chegada ─────────────────────────────────────────────────────────

function repoFilaPronto_() { return !!planilha_().getSheetByName(CONFIG.ABA_FILA); }

/** Última leitura da aba nesta execução: a gravação que vem logo depois (sob a mesma trava) reaproveita e descarta. */
var FILA_LIDA = null;

function repoLerFila_() {
  FILA_LIDA = lerAba_(CONFIG.ABA_FILA, CAMPOS_FILA);
  return FILA_LIDA.objetos.filter(function (o) { return o.id; });
}

function repoAnexarFila_(linha) {
  var aba = FILA_LIDA || lerAba_(CONFIG.ABA_FILA, CAMPOS_FILA);
  FILA_LIDA = null;
  anexarLinhas_(aba.sheet, [linhaDeObjeto_(linha, CAMPOS_FILA, aba.mapa, aba.largura)], formatosDaLinha_(CAMPOS_FILA, aba.mapa, aba.largura));
  SpreadsheetApp.flush();
}

/** Regrava só as linhas recebidas (com `_linha`, lidas sob a mesma trava). */
function repoAtualizarFila_(linhas) {
  var aba = FILA_LIDA || lerAba_(CONFIG.ABA_FILA, CAMPOS_FILA), formatos = formatosDaLinha_(CAMPOS_FILA, aba.mapa, aba.largura);
  FILA_LIDA = null;
  linhas.forEach(function (l) {
    var linha = linhaDeObjeto_(l, CAMPOS_FILA, aba.mapa, aba.largura, aba.valores[l._linha - 2]);
    aba.sheet.getRange(l._linha, 1, 1, aba.largura).setNumberFormats([formatos]).setValues([linha]);
  });
  SpreadsheetApp.flush();
}

// ── planilha do controle (somente leitura) ──────────────────────────────────

function planilhaDoControle_() {
  var id = propriedade_('CONTROLE_PLANILHA_ID');
  if (!id) throw new Error('falta a propriedade de script CONTROLE_PLANILHA_ID');
  try { return SpreadsheetApp.openById(id); }
  catch (e) { throw new Error('não consegui abrir a planilha do controle (confira o CONTROLE_PLANILHA_ID e o acesso)'); }
}

function repoLerPagamentos_() {
  return lerAba_(CONFIG.CONTROLE.ABA_PAGAMENTOS, CAMPOS_PAGAMENTO, planilhaDoControle_()).objetos.filter(function (o) { return o.manifesto; });
}

function repoLerTerceirosDoControle_() {
  return lerAba_(CONFIG.CONTROLE.ABA_TERCEIROS, CAMPOS_TERCEIRO, planilhaDoControle_()).objetos.filter(function (o) { return o.apelido; });
}

// ── LOG_APP ─────────────────────────────────────────────────────────────────

function registrarLog_(tipo, usuario, detalhe) {
  try {
    var sh = aba_(CONFIG.ABA_LOG, false);
    if (!sh) return;
    sh.appendRow([new Date(), tipo, usuario || '', String(detalhe).slice(0, 45000)]);
  } catch (e) {
    console.error('Falha ao gravar LOG_APP: ' + e);
  }
}
