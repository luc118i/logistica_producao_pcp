/**
 * Programação: as viagens de uma data de roteirização.
 * - Viagem de terceiro: vem do lançamento (data, placa, motorista, manifesto, peso e responsável são sempre os da
 *   última versão gravada, então editar ou excluir o manifesto já muda a Programação). A APP_PROGRAMACAO guarda só
 *   o que o frete não tem: rota, observação e, quando alguém corrige à mão, as entregas por D, D1 e D3.
 *   Sem correção, D, D1, D3 e o total são calculados dos pedidos com o que o bot de ligações enviou.
 * - Viagem da frota própria: não tem frete e não vai para a ENTREGA & TONELADA 2; a viagem inteira fica na APP_PROGRAMACAO.
 * Cada viagem é copiada para as abas PROGRAMAÇÃO e Roteirização 2 (Espelho.js).
 */

var PROG_LANCAMENTO = 'Lançamento', PROG_FROTA = 'Frota', PROG_EXCLUIDA = 'Excluída';
var PROG_DEMANDA = 'Demanda', PROG_FINALIZADA = 'Finalizada', PROG_REABERTA = 'Reaberta';

function progExigirAba_() {
  lancExigirAba_();
  if (!repoProgramacaoPronta_()) throw new Error('A aba ' + CONFIG.ABA_PROGRAMACAO + ' ainda não existe. Rode a função "setup" no editor do Apps Script.');
}

function progDataValida_(data) {
  var d = String(data || '');
  if (!/^20\d\d-\d\d-\d\d$/.test(d) || d > regrasLancamento_().dataLimite(agoraTexto_('yyyy-MM-dd'))) throw new Error('Data de roteirização inválida.');
  return d;
}

/**
 * Abrir a planilha do bot a cada pedido digitado deixava a tela lenta: o resultado vale por alguns minutos (o bot
 * envia de 5 em 5). Guardado em pedaços, porque cada chave do cache tem limite de tamanho. Falha no cache é ignorada.
 */
var PEDIDOS_DO_BOT = null, CACHE_PEDIDOS = 'pedidosDoBot', CACHE_SEGUNDOS = 180, CACHE_PEDACO = 30000;
function progCacheChave_() { return CACHE_PEDIDOS + ':' + propriedade_('PEDIDOS_PLANILHA_ID'); }
function progCacheLer_() {
  try {
    var cache = CacheService.getScriptCache(), base = progCacheChave_(), n = Number(cache.get(base)) || 0, texto = '';
    for (var i = 0; i < n; i++) {
      var parte = cache.get(base + ':' + i);
      if (parte === null) return null;
      texto += parte;
    }
    return n ? JSON.parse(texto) : null;
  } catch (e) { return null; }
}
function progCacheGravar_(por) {
  try {
    var cache = CacheService.getScriptCache(), base = progCacheChave_(), texto = JSON.stringify(por), partes = {}, n = 0;
    for (var i = 0; i < texto.length; i += CACHE_PEDACO) partes[base + ':' + n++] = texto.slice(i, i + CACHE_PEDACO);
    partes[base] = String(n);
    cache.putAll(partes, CACHE_SEGUNDOS);
  } catch (e) { /* sem cache: lê a planilha de novo */ }
}

/** O que o bot de ligações sabe de cada pedido. Sem a planilha, a divisão cai em D3 e a tela avisa. */
function progInfoPedidos_(semCache) {
  if (PEDIDOS_DO_BOT) return PEDIDOS_DO_BOT;
  try {
    var por = semCache ? null : progCacheLer_();
    if (!por) {
      por = {};
      repoLerPedidosDoBot_().forEach(function (l) { por[l.pedido] = { prazo: normalizar(l.prazo).replace(/ /g, ''), grupo: l.grupo, data: String(l.dataEntrega || ''), peso: Number(l.peso) > 0 ? Number(l.peso) : 0, rota: progRotaDoBot_(l.rota) };
        // o bot marca a entrega que voltou com "P:" na frente do código do grupo
        if (/^P:/.test(String(l.grupo))) { por[l.pedido].pendencia = true; por[l.pedido].grupo = String(l.grupo).slice(2); }
      });
      if (progMarcarSemConfirmacao_(por)) progCacheGravar_(por);
    }
    return (PEDIDOS_DO_BOT = { por: por, indisponivel: '' });
  } catch (e) {
    return { por: {}, indisponivel: String(e && e.message || e) };
  }
}

function progSemConfirmacao_(status) { return CONFIG.STATUS_SEM_CONFIRMACAO.indexOf(progNomeDoStatus_(status)) >= 0; }

/**
 * Marca `aberto` nos pedidos que a aba STATUS mostra como Aberto ou Parcial, e `jaGerado` nos que ela mostra como
 * "Já gerado" (vale a linha da data da entrega; sem ela, a que houver). Sem a aba, todos contam. false se a leitura falhou: o resultado não deve ser guardado.
 */
function progMarcarSemConfirmacao_(por) {
  try {
    var daData = {}, qualquer = {};
    (repoLerStatusDoBot_() || []).forEach(function (l) {
      var n = Number(String(l.pedido).replace(/\D/g, ''));
      if (!por[n]) return;
      // a entrega que voltou já foi gerada uma vez: só a leitura da nova data diz se foi gerada de novo
      if (por[n].pendencia && progIsoDaData_(l.dataEntrega) !== progIsoDaData_(por[n].data)) return;
      if (!qualquer[n]) qualquer[n] = l;
      if (!daData[n] && progIsoDaData_(l.dataEntrega) === progIsoDaData_(por[n].data)) daData[n] = l;
    });
    Object.keys(qualquer).forEach(function (n) {
      var status = (daData[n] || qualquer[n]).status;
      if (progSemConfirmacao_(status)) { por[n].aberto = true; por[n].situacao = progNomeDoStatus_(status); }
      else if (progNomeDoStatus_(status) === 'Já gerado') por[n].jaGerado = true;
    });
    return true;
  } catch (e) { return false; }
}

/** A rota que o Santri trouxe (SUL, NORTE, TAGUATINGA…) como o nome usado na Programação; '' se não for uma das rotas. */
function progRotaDoBot_(texto) {
  var t = normalizar(texto).replace(/ /g, '').toUpperCase();
  if (t.indexOf('TAGUA') === 0) t = 'TAGUA';
  var rotas = CONFIG.PROGRAMACAO.ROTAS;
  for (var i = 0; i < rotas.length; i++) if (rotas[i].replace(/ /g, '') === t) return rotas[i];
  return '';
}

/**
 * Entregas por prazo de um conjunto de pedidos. Pedidos do mesmo grupo (cliente e endereço) são uma entrega; ela é
 * D1 se algum pedido for D1, senão D se algum for D, senão D3. Pedido que o bot não conhece conta como uma entrega D3.
 */
function progDividir_(pedidos, info) {
  var vistos = {}, grupos = {}, faltando = [];
  pedidos.forEach(function (n) {
    if (vistos[n]) return;
    vistos[n] = true;
    var x = info.por[n], chave = x && x.grupo ? 'g' + x.grupo : 'p' + n;
    if (!x) faltando.push(n);
    var g = grupos[chave] = grupos[chave] || {};
    if (x) g[x.prazo] = true;
  });
  var rotas = progRotasDosPedidos_(pedidos, info);
  var r = { d: 0, d1: 0, d3: 0, faltando: faltando, rota: progRotaMaisComum_(rotas), rotas: rotas.cont };
  Object.keys(grupos).forEach(function (k) { if (grupos[k].D1) r.d1++; else if (grupos[k].D) r.d++; else r.d3++; });
  return r;
}

/** Os campos próprios da Programação. Sem quantidades válidas digitadas, d, d1 e d3 ficam vazios (= automático). */
function progCampos_(b) {
  b = b || {};
  var p = CONFIG.PROGRAMACAO;
  var inteiro = function (v) { return v === null || v === undefined || v === '' ? 0 : Number(v); };
  var q = [inteiro(b.d), inteiro(b.d1), inteiro(b.d3)], total = q[0] + q[1] + q[2];
  var ok = q.every(function (n) { return n >= 0 && Math.floor(n) === n; }) && total >= 1 && total <= p.MAX_ENTREGAS;
  return {
    rota: p.ROTAS.indexOf(b.rota) >= 0 ? b.rota : '',
    d: ok ? q[0] : null, d1: ok ? q[1] : null, d3: ok ? q[2] : null, entregas: ok ? total : null,
    observacao: textoSeguro(b.observacao, 200)
  };
}

/** As quantidades digitadas numa linha da APP_PROGRAMACAO, ou null. Linha da p31 só tem o total: vale como D3. */
function progDigitadas_(l) {
  if (l.d !== null || l.d1 !== null || l.d3 !== null) return { d: l.d || 0, d1: l.d1 || 0, d3: l.d3 || 0 };
  return l.entregas ? { d: 0, d1: 0, d3: l.entregas } : null;
}

/** Quantos pedidos (sem repetir) há em cada rota que o bot conhece: {cont: {rota: n}, ordem: [rotas na ordem dos pedidos]}. */
function progRotasDosPedidos_(pedidos, info) {
  var cont = {}, ordem = [], vistos = {};
  pedidos.forEach(function (n) {
    var r = info.por[n] && info.por[n].rota;
    if (!r || vistos[n]) return;
    vistos[n] = true;
    if (!cont[r]) { cont[r] = 0; ordem.push(r); }
    cont[r]++;
  });
  return { cont: cont, ordem: ordem };
}

/** A rota da maioria dos pedidos (empate: a do primeiro pedido); '' se o bot não sabe de nenhuma. */
function progRotaMaisComum_(rotas) {
  return rotas.ordem.reduce(function (m, r) { return !m || rotas.cont[r] > rotas.cont[m] ? r : m; }, '');
}

/** Consulta da tela enquanto o manifesto é montado. */
function lancPrazos(pedidos) {
  return api_('lancPrazos', function () {
    lancExigirAba_();
    var lista = (Array.isArray(pedidos) ? pedidos : []).map(Number).filter(function (n) { return n > 0; }).slice(0, CONFIG.LANCAMENTO.MAX_PEDIDOS);
    var info = progInfoPedidos_();
    return Object.assign({ indisponivel: info.indisponivel, juntos: progJuntos_(lista, info) }, progDividir_(lista, info));
  });
}

/** Pedidos do mesmo cliente e endereço (mesmo grupo do bot), que são pagos como uma entrega só: [[pedido, ...]]. */
function progJuntos_(pedidos, info) {
  var por = {};
  pedidos.forEach(function (n) {
    var x = info.por[n];
    if (x && x.grupo) (por[x.grupo] = por[x.grupo] || []).push(Number(n));
  });
  return Object.keys(por).map(function (g) { return por[g].filter(function (p, i, l) { return l.indexOf(p) === i; }); }).filter(function (l) { return l.length > 1; });
}

/** O pedido digitado está na lista que o bot de ligações enviou? Só informa: a tela não bloqueia o lançamento. */
function lancPedidoNaLista(numero) {
  return api_('lancPedidoNaLista', function () {
    lancExigirAba_();
    var R = regrasLancamento_(), n = Number(numero);
    if (!new RegExp('^[1-9]\\d{' + (R.DIGITOS.pedido - 1) + '}$').test(String(n))) return { ok: false, problemas: ['Número de pedido inválido.'] };
    var info = progInfoPedidos_(), x = info.por[n];
    return { ok: true, pedido: n, indisponivel: info.indisponivel, encontrado: !!x, prazo: x ? x.prazo : '', data: x ? x.data || '' : '', peso: x ? x.peso || 0 : 0, rota: x ? x.rota || '' : '' };
  });
}

/** {manifesto: linha} dos complementos de viagens de terceiros. */
function progComplementos_(linhas) {
  var por = {};
  linhas.forEach(function (l) { if (l.origem === PROG_LANCAMENTO) por[l.manifesto] = l; });
  return por;
}

function progFrotaAtiva_(linhas) {
  return linhas.filter(function (l) { return l.origem === PROG_FROTA && l.situacao !== PROG_EXCLUIDA; });
}

function progViagens_(data, grupos, linhas, info) {
  var extras = progComplementos_(linhas), viagens = [];
  var montar = function (v, q) {
    v.d = q.d; v.d1 = q.d1; v.d3 = q.d3; v.entregas = q.d + q.d1 + q.d3;
    viagens.push(v);
  };
  Object.keys(grupos).forEach(function (n) {
    var a = grupos[n].atual;
    if (a.situacao === 'Cancelado' || a.data !== data) return;
    var x = extras[a.manifesto], digitadas = x ? progDigitadas_(x) : null;
    // sem quantidades digitadas, a divisão acompanha os pedidos do manifesto e o que o bot souber deles
    var auto = progDividir_(lancItens_(a).map(function (i) { return i.pedido; }), info);
    montar({
      origem: PROG_LANCAMENTO, id: '', manifesto: a.manifesto, placa: a.placa, motorista: a.motorista, tipoVeiculo: a.tipoVeiculo,
      peso: a.peso || 0, responsavel: a.responsavel, rota: x && x.rota || '', observacao: x && x.observacao || '',
      qtdPedidos: progQuantosPedidos_(lancItens_(a)),
      manual: !!digitadas, auto: auto, gerado: progGerado_(grupos[n], null), numeros: progNumeros_(lancItens_(a))
    }, digitadas || auto);
  });
  progFrotaAtiva_(linhas).filter(function (l) { return l.data === data; }).forEach(function (l) {
    var itens = progPedidosDaFrota_(l), digitadas = progDigitadas_(l);
    // com pedidos, as entregas por prazo acompanham o bot, como num manifesto de terceiro; sem pedidos, são as digitadas
    var auto = itens.length ? progDividir_(itens.map(function (i) { return i.pedido; }), info) : null;
    montar({
      origem: PROG_FROTA, id: l.id, manifesto: l.manifesto, placa: l.placa, motorista: '', tipoVeiculo: '', peso: l.peso || 0, responsavel: l.responsavel,
      rota: l.rota, observacao: l.observacao, manual: !!digitadas || !auto, auto: auto, pedidos: itens, qtdPedidos: progQuantosPedidos_(itens), gerado: progGerado_(grupos[l.manifesto], l), numeros: progNumeros_(itens)
    }, digitadas || auto || { d: 0, d1: 0, d3: 0 });
  });
  return viagens.sort(function (a, b) { return a.manifesto - b.manifesto; });
}

/**
 * Quando o manifesto foi gerado ('yyyy-MM-dd HH:mm:ss'), para listar na ordem em que saíram. Editar não muda: vale a
 * primeira versão do lançamento. Na entrega da frota, a hora vai dentro do código criado pela tela ("lf-<hora>-…").
 */
function progGerado_(grupo, frota) {
  var texto = grupo ? grupo.primeira.registradoEm : '';
  if (!texto && frota) {
    var m = /lf-([0-9a-z]{8,9})-/.exec(frota.id);
    texto = m ? dataHoraDeDate_(new Date(parseInt(m[1], 36))) : frota.atualizadoEm;
  }
  var p = /^(\d\d)\/(\d\d)\/(\d{4}) (.+)$/.exec(texto || '');
  return p ? p[3] + '-' + p[2] + '-' + p[1] + ' ' + p[4] : '';
}

function progNumeros_(itens) { return itens.map(function (i) { return i.pedido; }); }

/** Quantos pedidos diferentes há nos itens de uma viagem. */
function progQuantosPedidos_(itens) {
  var vistos = {};
  itens.forEach(function (i) { vistos[i.pedido] = true; });
  return Object.keys(vistos).length;
}

/** Os pedidos guardados numa entrega da frota: [{pedido, peso}]. Entrega sem pedidos (lançada só com o total) devolve []. */
function progPedidosDaFrota_(l) {
  try {
    var lista = l.pedidos ? JSON.parse(l.pedidos) : [];
    return Array.isArray(lista) ? lista.filter(function (i) { return i && Number(i.pedido) > 0; }).map(function (i) { return { pedido: Number(i.pedido), peso: Number(i.peso) || 0 }; }) : [];
  } catch (e) { return []; }
}

/** Para o "Lançar novo": se a lista da planilha não abrir, a tela segue sem a frota em vez de falhar. */
function progPlacasDaFrota_() {
  try { return progPlacas_(); } catch (e) { return []; }
}

/** {placa: rota} da última entrega da frota de cada carro: a tela sugere essa rota ao escolher a placa. */
function progRotasDaFrota_() {
  var por = {};
  try {
    var R = regrasLancamento_();
    progFrotaAtiva_(repoLerProgramacao_()).map(function (l, i) { return { l: l, i: i }; })
      .sort(function (a, b) { return String(a.l.data).localeCompare(String(b.l.data)) || a.i - b.i; })
      .forEach(function (x) { var p = R.normalizarPlaca(x.l.placa); if (p && CONFIG.PROGRAMACAO.ROTAS.indexOf(x.l.rota) >= 0) por[p] = x.l.rota; });
  } catch (e) { por = {}; }
  return por;
}

/**
 * Placas de terceiros: as do cadastro de motoristas do app (ativos) e, com VEICULOS_PLANILHA_ID, as da planilha dos
 * caminhões com motorista preenchido e diferente de CASA. Uma placa de terceiro não é carro da frota, mesmo que esteja na lista da CONFIG.
 */
function progPlacasDeTerceiros_() {
  var R = regrasLancamento_(), por = {};
  var anotar = function (placa) { var p = R.normalizarPlaca(placa); if (p) por[p] = true; };
  repoLerMotoristas_().forEach(function (m) {
    if (m.nome && normalizar(m.ativo) === 'SIM' && !ehProvisorio_(m.nome) && m.nome !== CONFIG.LANCAMENTO.NOME_FROTA) anotar(m.placa);
  });
  if (propriedade_('VEICULOS_PLANILHA_ID')) {
    try { var v = repoLerVeiculos_(); Object.keys(v).forEach(function (k) { if (v[k].motorista && !v[k].casa) anotar(v[k].placa); }); }
    catch (e) { /* sem a planilha dos caminhões, vale só o cadastro */ }
  }
  return por;
}

/** As placas da lista da CONFIG, sem os códigos fictícios e sem as placas de terceiros: sugestões para a viagem da frota. */
function progPlacas_() {
  var R = regrasLancamento_(), vistas = {}, terceiros = progPlacasDeTerceiros_();
  return repoLerListaDeVeiculos_().map(function (v) { return R.normalizarPlaca(v); })
    .filter(function (p) { var ok = !!p && !vistas[p] && !terceiros[p]; vistas[p] = true; return ok; }).sort();
}

/** Sem reler a ENTREGA & TONELADA 2: os responsáveis a tela já recebeu ao abrir. */
function progResposta_(data, avisos) {
  var info = progInfoPedidos_(), grupos = lancLer_().grupos, linhas = repoLerProgramacao_();
  return {
    ok: true, data: data, viagens: progViagens_(data, grupos, linhas, info), botIndisponivel: info.indisponivel,
    painel: progPainel_(data, info, grupos, linhas), placas: progPlacas_(), avisos: avisos || []
  };
}

/** "2026-12-03", "2026-12-03 19:00:00" ou "03/12/2026 19:00:00" → "2026-12-03"; '' se não for uma data. */
function progIsoDaData_(texto) {
  var t = String(texto || '').trim(), a = /^(\d{4})-(\d{2})-(\d{2})/.exec(t), b = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(t);
  return a ? a[1] + '-' + a[2] + '-' + a[3] : b ? b[3] + '-' + b[2] + '-' + b[1] : '';
}

/**
 * Os pedidos que o bot de ligações tem para a data, como o painel da planilha: total, o que já está num manifesto ou numa
 * entrega da frota (gerado) e o que falta gerar. Peso e prazo (D, D1, D3) são os que o bot leu. null se a lista do bot não abriu.
 */
function progPainel_(data, info, grupos, linhas, pendentes) {
  if (info.indisponivel) return null;
  // gerado = está num manifesto ou numa entrega da frota desta data, ou o bot já o viu gerado no Santri; o que está
  // só em outra data aqui no app, sem o bot dizer que foi gerado, segue pendente, com aviso
  var gerados = {}, deOutraData = {};
  var anotar = function (dia, manifesto, itens) {
    itens.forEach(function (i) {
      if (dia === data) gerados[i.pedido] = true;
      else if (!deOutraData[i.pedido] || deOutraData[i.pedido].data < dia) deOutraData[i.pedido] = { pedido: i.pedido, manifesto: manifesto, data: dia };
    });
  };
  Object.keys(grupos).forEach(function (n) {
    var a = grupos[n].atual;
    if (a.situacao !== 'Cancelado') anotar(a.data, a.manifesto, lancItens_(a));
  });
  progFrotaAtiva_(linhas).forEach(function (l) { anotar(l.data, l.manifesto, progPedidosDaFrota_(l)); });
  var emOutraData = [];
  var vazio = function () { return { pedidos: 0, entregas: 0, peso: 0, d: 0, d1: 0, d3: 0 }; }, total = vazio(), gerado = vazio(), pendente = vazio();
  var semConfirmacao = 0, pesoAberto = 0, entregasComAberto = {}, entregasConfirmadas = {}, pedidosAbertos = [];
  // entrega = pedidos do mesmo grupo (cliente e endereço), como na Janela do bot; fica pendente enquanto faltar um pedido dela
  var entregas = {}, aGerar = [], pendencias = { pedidos: 0, peso: 0 }, gruposPendentes = {};
  Object.keys(info.por).forEach(function (n) {
    var x = info.por[n];
    if (progIsoDaData_(x.data) !== data) return;
    // como na contagem do bot, a pendência é uma entrega à parte, mesmo sendo do mesmo cliente de uma entrega comum
    var chave = (x.pendencia ? 'r' : '') + (x.grupo ? 'g' + x.grupo : 'p' + n), feito = !!(gerados[n] || x.jaGerado);
    if (!feito && deOutraData[n]) emOutraData.push(deOutraData[n]);   // avisa mesmo sem confirmação
    // aberto ou parcial conta, como na contagem do bot; fica anotado à parte o que ainda não foi confirmado
    if (x.aberto && !feito) {
      semConfirmacao++; pesoAberto += x.peso || 0; entregasComAberto[chave] = true;
      pedidosAbertos.push({ pedido: Number(n), status: x.situacao || '', peso: x.peso || 0, rota: x.rota || '' });
    } else entregasConfirmadas[chave] = true;
    var prazo = x.prazo === 'D1' ? 'd1' : x.prazo === 'D' ? 'd' : 'd3';
    if (pendentes && !feito) pendentes.push({ pedido: Number(n), grupo: chave, prazo: prazo, peso: x.peso || 0 });   // para a capacidade do dia
    if (!feito && x.pendencia) { pendencias.pedidos++; pendencias.peso = arredondar2(pendencias.peso + (x.peso || 0)); gruposPendentes[chave] = true; }
    if (!feito) aGerar.push({ pendencia: !!x.pendencia, pedido: Number(n), rota: x.rota || '', peso: x.peso || 0, prazo: prazo.toUpperCase(), grupo: chave, status: x.aberto ? x.situacao || '' : '' });
    [total, feito ? gerado : pendente].forEach(function (a) { a.pedidos++; a.peso += x.peso || 0; a[prazo]++; });
    entregas[chave] = entregas[chave] || !feito;
  });
  Object.keys(entregas).forEach(function (k) { total.entregas++; (entregas[k] ? pendente : gerado).entregas++; });
  // entrega sem confirmação = a formada apenas por pedidos abertos ou parciais
  var abertos = { pedidos: semConfirmacao, entregas: Object.keys(entregasComAberto).filter(function (k) { return !entregasConfirmadas[k]; }).length, peso: arredondar2(pesoAberto) };
  [total, gerado, pendente].forEach(function (a) { a.peso = arredondar2(a.peso); });
  // o que a lista do bot tem, para explicar um dia zerado: quantos pedidos e de que datas a que datas
  var datas = Object.keys(info.por).map(function (n) { return progIsoDaData_(info.por[n].data); }).filter(Boolean).sort();
  return { total: total, gerado: gerado, pendente: pendente, semConfirmacao: semConfirmacao, pedidosAbertos: pedidosAbertos.sort(function (a, b) { return a.pedido - b.pedido; }), abertos: abertos, aGerar: aGerar, pendencias: { pedidos: pendencias.pedidos, entregas: Object.keys(gruposPendentes).length, peso: pendencias.peso }, emOutraData: emOutraData, bot: { pedidos: Object.keys(info.por).length, de: datas[0] || '', ate: datas[datas.length - 1] || '' } };
}

function lancProgramacao(data) {
  return api_('lancProgramacao', function () {
    progExigirAba_();
    return progResposta_(progDataValida_(data));
  });
}

// ── separação no armazém ────────────────────────────────────────────────────
// Aba STATUS do bot. Quantidade de pedidos = linhas por "Status". As colunas de etapa contam linhas de produto: em
// "Já gerado" são a última leitura antes de o pedido sair da tela e em "Sem leitura" vêm vazias, então não somam.

var PROG_LINHAS_DE_PRODUTO = ['naoSeparados', 'aguardandoSeparacao', 'emSeparacao', 'aguardandoConferencia', 'emConferencia', 'prontoParaGerar', 'outrasCores'];

function progNomeDoStatus_(texto) {
  var t = normalizar(texto), nomes = CONFIG.STATUS_SEPARACAO;
  for (var i = 0; i < nomes.length; i++) if (normalizar(nomes[i]) === t) return nomes[i];
  return 'Outro';
}

/** "04/12/2026 14:05" → "202612041405", para achar a leitura mais antiga e a mais nova. */
function progOrdemDaLeitura_(texto) {
  var m = /^(\d{2})\/(\d{2})\/(\d{4})(?:\D+(\d{1,2}):(\d{2}))?/.exec(texto);
  return m ? m[3] + m[2] + m[1] + ('0' + (m[4] || 0)).slice(-2) + (m[5] || '00') : '';
}

/**
 * Os pedidos válidos da data, por situação. Válidos são os da aba PEDIDOS, menos os ainda sem confirmação (Aberto, Parcial);
 * a STATUS traz tudo o que foi lido no Santri, então o que está nela e não é válido vai à parte, sem somar. Pedido
 * válido sem linha na STATUS conta como "Sem leitura". Sem a PEDIDOS não há como separar: conta a STATUS inteira.
 */
function progSeparacao_(data, linhas, info) {
  var daData = {}, qualquer = {}, datas = [];
  linhas.forEach(function (l) {
    var dia = progIsoDaData_(l.dataEntrega), n = Number(String(l.pedido).replace(/\D/g, ''));
    if (!dia || !n) return;
    datas.push(dia);
    if (!qualquer[n]) qualquer[n] = l;
    if (dia === data && !daData[n]) daData[n] = l;
  });
  var semValidos = info.indisponivel || '';
  var validos = semValidos ? Object.keys(daData) : Object.keys(info.por).filter(function (n) { return progIsoDaData_(info.por[n].data) === data; });
  var ehValido = {}, por = {}, leituras = [], incompletas = 0, lidos = 0, produtos = {}, outraData = [], semConfirmacao = 0;
  PROG_LINHAS_DE_PRODUTO.forEach(function (k) { produtos[k] = 0; });
  validos.forEach(function (n) {
    ehValido[n] = true;
    var l = daData[n] || qualquer[n], x = info.por[n] || {};
    if (l && progSemConfirmacao_(l.status)) { semConfirmacao++; return; }
    var nome = l ? progNomeDoStatus_(l.status) : 'Sem leitura', incompleta = !!l && normalizar(l.gradeIncompleta) === normalizar('Sim');
    var s = por[nome] = por[nome] || { status: nome, pedidos: 0, peso: 0, lista: [] };
    s.pedidos++; s.peso += x.peso || 0;
    s.lista.push({ pedido: Number(n), rota: x.rota || '', incompleta: incompleta });
    if (incompleta) incompletas++;
    if (!l) return;
    if (!daData[n]) outraData.push(Number(n));   // válido na data, mas a STATUS o mostra com outra: não aparece no filtro da planilha
    lidos++;
    if (nome !== 'Já gerado' && nome !== 'Sem leitura') PROG_LINHAS_DE_PRODUTO.forEach(function (k) { var q = Number(l[k]); if (q > 0) produtos[k] += q; });
    var ordem = progOrdemDaLeitura_(l.lidoEm);
    if (ordem) leituras.push({ ordem: ordem, em: l.lidoEm });
  });
  var fora = Object.keys(daData).filter(function (n) { return !ehValido[n]; }).map(Number).sort(function (a, b) { return a - b; });
  leituras.sort(function (a, b) { return a.ordem.localeCompare(b.ordem); });
  datas.sort();
  var situacoes = CONFIG.STATUS_SEPARACAO.filter(function (nome) { return por[nome]; }).map(function (nome) {
    var s = por[nome];
    s.peso = arredondar2(s.peso);
    s.lista.sort(function (a, b) { return a.pedido - b.pedido; });
    return s;
  });
  return {
    total: validos.length - semConfirmacao, semConfirmacao: semConfirmacao, lidos: lidos, fora: fora, outraData: outraData.sort(function (a, b) { return a - b; }), semValidos: semValidos, situacoes: situacoes, produtos: produtos, incompletas: incompletas,
    lidoDe: leituras.length ? leituras[0].em : '', lidoAte: leituras.length ? leituras[leituras.length - 1].em : '',
    aba: { de: datas[0] || '', ate: datas[datas.length - 1] || '' }
  };
}

/** Consulta separada da Programação, para a tela não esperar por ela. Sem a planilha ou sem a aba não é erro. */
function lancSeparacaoStatus(data) {
  return api_('lancSeparacaoStatus', function () {
    lancExigirAba_();
    var d = progDataValida_(data), base = { ok: true, data: d };
    if (!propriedade_('PEDIDOS_PLANILHA_ID')) return Object.assign(base, { estado: 'desligado' });
    try {
      var linhas = repoLerStatusDoBot_();
      if (!linhas) return Object.assign(base, { estado: 'sem_aba' });
      return Object.assign(base, { estado: 'ok' }, progSeparacao_(d, linhas, progInfoPedidos_(true)));   // sem o guardado: confere com a planilha de agora
    } catch (e) { return Object.assign(base, { estado: 'erro', motivo: String(e && e.message || e) }); }
  });
}

// ── demanda do dia ──────────────────────────────────────────────────────────
// Uma linha por data na APP_PROGRAMACAO (Origem "Demanda"). É só a marca: não limpa nem move nada nas abas da
// equipe e não impede novos lançamentos na data.

function progDemanda_(data, linhas) {
  var l = linhas.filter(function (x) { return x.origem === PROG_DEMANDA && x.data === data; })[0];
  var sim = !!l && l.situacao === PROG_FINALIZADA;
  return { ok: true, data: data, finalizada: sim, por: sim ? l.atualizadoPor : '', em: sim ? l.atualizadoEm : '' };
}

function lancDemanda(data) {
  return api_('lancDemanda', function () {
    progExigirAba_();
    var d = progDataValida_(data), linhas = repoLerProgramacao_(), painel = null;
    // quantos pedidos faltam gerar vai junto, para a faixa do topo (sem a lista do bot, fica sem)
    try { painel = progPainel_(d, progInfoPedidos_(), lancLer_().grupos, linhas); } catch (e) { painel = null; }
    return Object.assign({}, progDemanda_(d, linhas), { painel: painel });
  });
}

function lancDemandaMarcar(envio) {
  return api_('lancDemandaMarcar', function () {
    progExigirAba_();
    var usuario = lancExigirUsuario_(), e = envio || {}, data = progDataValida_(e.data), finalizada = e.finalizada === true;
    return lancComTrava_(function () {
      var linhas = repoLerProgramacao_(), id = 'dia-' + data;
      var antes = linhas.filter(function (x) { return x.id === id; })[0];
      // repetir o mesmo toque não troca quem finalizou
      if (progDemanda_(data, linhas).finalizada !== finalizada) {
        repoSalvarProgramacao_({ id: id, origem: PROG_DEMANDA, data: data, situacao: finalizada ? PROG_FINALIZADA : PROG_REABERTA, atualizadoEm: agoraTexto_(), atualizadoPor: usuario }, antes);
        registrarLog_(finalizada ? 'DEMANDA FINALIZADA' : 'DEMANDA REABERTA', usuario, data);
      }
      return progDemanda_(data, repoLerProgramacao_());
    });
  });
}

/** Grava o complemento de um manifesto lançado. Chamada sob a trava. */
function progGravarComplemento_(manifesto, bruto, usuario) {
  var antes = progComplementos_(repoLerProgramacao_())[manifesto];
  repoSalvarProgramacao_(Object.assign({
    id: 'm' + manifesto, origem: PROG_LANCAMENTO, manifesto: manifesto, situacao: 'Ativa', atualizadoEm: agoraTexto_(), atualizadoPor: usuario
  }, progCampos_(bruto)), antes);
}

/** Chamada depois de o frete já estar salvo: uma falha aqui não desfaz o lançamento, e a viagem aparece sem rota. */
function progComplementarLancamento_(manifesto, bruto, usuario) {
  if (!bruto) return;
  try {
    if (repoProgramacaoPronta_()) progGravarComplemento_(manifesto, bruto, usuario);
  } catch (e) {
    registrarLog_('ERRO programação', usuario, 'manifesto ' + manifesto + ': ' + (e && e.message || e));
  }
}

/** Rota, entregas por prazo e observação de uma viagem de terceiro. Não mexe no frete nem na ENTREGA & TONELADA 2. */
function lancProgramacaoAjustar(envio) {
  return api_('lancProgramacaoAjustar', function () {
    progExigirAba_();
    var usuario = lancExigirUsuario_(), e = envio || {}, data = progDataValida_(e.data), manifesto = Number(e.manifesto) || 0;
    return lancComTrava_(function () {
      var g = lancLer_().grupos[manifesto];
      if (!g || g.atual.situacao === 'Cancelado') return { ok: false, problemas: ['O manifesto ' + manifesto + ' não está mais lançado. Atualize a tela.'] };
      if (!progCampos_(e).rota) return { ok: false, problemas: ['Escolha a rota.'] };
      progGravarComplemento_(manifesto, e, usuario);
      var avisos = espelharViagem_(manifesto, usuario);
      registrarLog_('PROGRAMAÇÃO ALTERADA', usuario, JSON.stringify({ manifesto: manifesto, dados: progCampos_(e) }));
      return progResposta_(data, avisos);
    });
  });
}

/** Cria ou altera uma viagem da frota. O `id` vem da tela: reenviar o mesmo não cria outra viagem. */
function lancProgramacaoFrota(envio) {
  return api_('lancProgramacaoFrota', function () {
    progExigirAba_();
    var usuario = lancExigirUsuario_(), R = regrasLancamento_(), e = envio || {}, data = progDataValida_(e.data);
    var id = lancIdEnvio_(e.id), manifesto = Number(e.manifesto) || 0, placa = R.normalizarPlaca(e.placa), campos = progCampos_(e);
    var peso = typeof e.peso === 'number' && isFinite(e.peso) && e.peso > 0 && e.peso <= 100000 ? arredondar2(e.peso) : null;
    // lançada pelo "Lançar novo": traz os pedidos, e o peso é a soma deles (a placa precisa ser da frota)
    var pedidos = e.itens === undefined ? null : progItensDaFrota_(e.itens, R);
    var responsavel = String(e.responsavel || '').trim().slice(0, 80);
    return lancComTrava_(function () {
      var linhas = repoLerProgramacao_(), entregas = repoLerEntregas_(), problemas = [];
      var antes = linhas.filter(function (l) { return l.id === id; })[0];
      if (antes && (antes.origem !== PROG_FROTA || antes.situacao === PROG_EXCLUIDA)) return { ok: false, problemas: ['Esta entrega foi excluída. Atualize a tela.'] };
      if (!placa) problemas.push('Informe a placa, como ABC-1D23.');
      if (!new RegExp('^[1-9]\\d{' + (R.DIGITOS.manifesto - 1) + '}$').test(String(manifesto))) problemas.push('O manifesto tem ' + R.DIGITOS.manifesto + ' dígitos.');
      else if (lancLer_().grupos[manifesto] && !(antes && antes.manifesto === manifesto && lancLer_().grupos[manifesto].atual.situacao === 'Cancelado')) problemas.push('O manifesto ' + manifesto + ' já foi lançado como frete de terceiro.');   // o fictício que virou frota fica "excluído" com o mesmo número
      else if (entregasDoManifesto_(entregas, manifesto).length) problemas.push('O manifesto ' + manifesto + ' está na ' + CONFIG.ABA_ENTREGAS + ', que é de terceiros.');
      else if (progFrotaAtiva_(linhas).some(function (l) { return l.manifesto === manifesto && l.id !== id; })) problemas.push('O manifesto ' + manifesto + ' já está em outra entrega da frota.');
      if (!campos.rota) problemas.push('Escolha a rota.');
      if (pedidos) {
        problemas = problemas.concat(pedidos.problemas);
        if (placa && progPlacasDaFrota_().indexOf(placa) < 0) problemas.push('A placa ' + placa + ' não está na lista da frota.');
        peso = pedidos.peso;
      } else {
        if (!campos.entregas) problemas.push('Informe as entregas em D, D1 ou D3.');
        if (peso === null) problemas.push('Informe o peso em quilos.');
      }
      if (!lancNomeAceito_(responsavel, lancResponsaveis_(entregas))) problemas.push('Escolha o responsável na lista.');
      if (problemas.length) return { ok: false, problemas: problemas };
      repoSalvarProgramacao_(Object.assign({
        id: id, origem: PROG_FROTA, data: data, manifesto: manifesto, placa: placa, peso: peso, responsavel: responsavel, situacao: 'Ativa',
        atualizadoEm: agoraTexto_(), atualizadoPor: usuario, pedidos: pedidos ? JSON.stringify(pedidos.lista) : (antes ? antes.pedidos : '')
      }, campos), antes);
      // entrega nova: o carro sai da fila de chegada, se estava nela
      if (!antes) filaRoteirizar_(data, { nome: CONFIG.LANCAMENTO.NOME_FROTA, placa: placa }, manifesto, usuario);
      // número trocado: o antigo sai das abas
      var avisos = antes && antes.manifesto !== manifesto ? progLimparNumeroAntigo_(antes, usuario) : [];
      avisos = avisos.concat(espelharViagem_(manifesto, usuario));
      if (!antes && pedidos) avisos = avisos.concat(viagensMarcarGeradas_(e.viagem, placa, pedidos.lista.map(function (p) { return p.pedido; }), usuario));
      registrarLog_(antes ? 'ENTREGA DA FROTA ALTERADA' : 'ENTREGA DA FROTA', usuario, JSON.stringify({ manifesto: manifesto, placa: placa, data: data }));
      return progResposta_(data, avisos);
    });
  });
}

/** Os pedidos de uma entrega da frota, vindos da tela: só número e peso. @return {lista, peso, problemas} */
function progItensDaFrota_(brutos, R) {
  var problemas = [], lista = [], vistos = {}, peso = 0, max = CONFIG.LANCAMENTO.MAX_PEDIDOS;
  if (!Array.isArray(brutos) || !brutos.length) return { lista: [], peso: 0, problemas: ['Adicione pelo menos um pedido.'] };
  if (brutos.length > max) return { lista: [], peso: 0, problemas: ['Uma entrega aceita até ' + max + ' pedidos.'] };
  brutos.forEach(function (b) {
    b = b || {};
    var n = Number(b.pedido), p = typeof b.peso === 'number' && isFinite(b.peso) && b.peso > 0 && b.peso <= 100000 ? arredondar2(b.peso) : null;
    if (!new RegExp('^[1-9]\\d{' + (R.DIGITOS.pedido - 1) + '}$').test(String(n))) { problemas.push('Número de pedido inválido: ' + textoSeguro(b.pedido, 20) + '.'); return; }
    if (vistos[n]) { problemas.push('O pedido ' + n + ' está repetido nesta entrega.'); return; }
    vistos[n] = true;
    if (p === null) { problemas.push('Informe o peso do pedido ' + n + '.'); return; }
    lista.push({ pedido: n, peso: p }); peso += p;
  });
  return { lista: lista, peso: arredondar2(peso), problemas: problemas };
}

/** A viagem da frota mudou de número: limpa das abas o que foi escrito com o anterior e esquece essa cópia. */
function progLimparNumeroAntigo_(antes, usuario) {
  var avisos = [], copia = {};
  try { copia = antes.espelho ? JSON.parse(antes.espelho) : {}; } catch (e) { copia = {}; }
  CONFIG.ESPELHO.forEach(function (alvo) {
    if (alvo.ATIVA === false || !copia[alvo.ABA]) return;
    try { var r = espelhoNaAba_(alvo, antes.manifesto, null, copia[alvo.ABA]); if (r.aviso) avisos.push(r.aviso); }
    catch (e) { avisos.push('Não consegui limpar o manifesto ' + antes.manifesto + ' da aba ' + alvo.ABA + '.'); }
  });
  var linha = repoLerProgramacao_().filter(function (l) { return l.id === antes.id; })[0];
  if (linha) repoSalvarProgramacao_(Object.assign({}, linha, { espelho: '' }), linha);
  return avisos;
}

/**
 * Um manifesto de fictício (ainda sem terceiro) vira entrega de um carro da frota: o frete sai da ENTREGA & TONELADA 2 e
 * o histórico guarda a troca (que não conta como erro). Pedidos, peso, rota e entregas passam para a Programação.
 * @param {{idEnvio, numero, placa, alteradoPor, versaoBase}} envio
 */
function lancConverterParaFrota(envio) {
  return api_('lancConverterParaFrota', function () {
    lancExigirAba_(); progExigirAba_();
    var usuario = lancExigirUsuario_(), R = regrasLancamento_(), e = envio || {};
    var idEnvio = lancIdEnvio_(e.idEnvio), numero = Number(e.numero) || 0, placa = R.normalizarPlaca(e.placa);
    return lancComTrava_(function () {
      var estado = lancReconciliar_(), lido = estado.lido, pagamentos = lancPagamentos_();
      var repetido = lancJaGravado_(lido, idEnvio, pagamentos);
      if (repetido) return repetido;
      if (estado.pendentes[numero]) return { ok: false, problemas: [lancMensagemPendente_(numero)] };
      var grupo = lido.grupos[numero];
      if (!grupo) return { ok: false, problemas: ['O manifesto ' + numero + ' não foi lançado por esta tela.'] };
      var reg = lancRegistro_(grupo, pagamentos), atual = grupo.atual;
      if (reg.bloqueio) return { ok: false, registro: reg, problemas: [reg.bloqueio] };
      if (!ehProvisorio_(atual.motorista)) return { ok: false, registro: reg, problemas: ['Só um manifesto de fictício pode virar entrega da frota.'] };
      if (!placa || progPlacasDaFrota_().indexOf(placa) < 0) return { ok: false, registro: reg, problemas: ['Escolha um carro da lista da frota.'] };
      if (reg.versao !== Number(e.versaoBase)) return lancConflito_(reg);
      var quem = String(e.alteradoPor || '').trim().slice(0, 80);
      if (!lancNomeAceito_(quem, lancResponsaveis_(estado.entregas))) return { ok: false, registro: reg, problemas: ['Escolha quem está alterando.'] };
      var esperado = lancEsperado_(grupo), naPlanilha = entregasDoManifesto_(estado.entregas, numero), jaApagadas = !naPlanilha.length;
      if (!jaApagadas && !(entregasIguais_(naPlanilha, esperado) && entregasContiguas_(naPlanilha))) return { ok: false, registro: reg, problemas: [mensagemAlteradoNaPlanilha_(numero)] };
      var linhas = repoLerProgramacao_();
      var daFrota = lancFrotaComManifesto_(numero, linhas);
      if (daFrota.length) return { ok: false, registro: reg, problemas: [lancMensagemFrota_(daFrota[0])] };
      var itens = progItensDaFrota_(reg.itens.map(function (i) { return { pedido: i.pedido, peso: i.peso }; }), R);
      if (itens.problemas.length) return { ok: false, registro: reg, problemas: itens.problemas };

      // rota, entregas e observação que a viagem já tinha; sem rota, a do bot
      var comp = progComplementos_(linhas)[numero], campos = progCampos_(comp || {});
      if (!campos.rota) campos.rota = progRotaMaisComum_(progRotasDosPedidos_(itens.lista.map(function (i) { return i.pedido; }), progInfoPedidos_()));
      var idFrota = ('conv-' + idEnvio).slice(0, 64);
      repoSalvarProgramacao_(Object.assign({
        id: idFrota, origem: PROG_FROTA, data: reg.data, manifesto: numero, placa: placa, peso: itens.peso, responsavel: reg.responsavel, situacao: 'Ativa',
        atualizadoEm: agoraTexto_(), atualizadoPor: usuario, pedidos: JSON.stringify(itens.lista), espelho: comp ? comp.espelho || '' : ''
      }, campos), null);
      try {
        lancGravarVersao_({
          idEnvio: idEnvio, manifesto: numero, versao: reg.versao + 1, situacao: 'Cancelado', data: reg.data, responsavel: reg.responsavel, motorista: atual.motorista, placa: atual.placa,
          tipoVeiculo: atual.tipoVeiculo, pedidos: reg.itens.length, peso: atual.peso, soma: reg.soma, frete: 0, motivoFrete: '', contaFrete: usuario,
          registradoEm: agoraTexto_(), usuario: usuario, motivoAlteracao: 'Virou entrega da frota (' + placa + ')',
          mudancas: 'Virou entrega da frota (' + placa + '). Frete: de ' + R.moeda(reg.frete) + ' para ' + R.moeda(0) + '.', itens: reg.itens,
          linhas: esperado, categoria: OCORRENCIA_TROCA, alteradoPor: quem
        }, function () {
          if (!jaApagadas) repoSubstituirEntregas_(numero, esperado, []);
        });
      } catch (erro) {
        // o frete não saiu: a entrega da frota não pode ficar valendo ao lado do manifesto
        var criada = repoLerProgramacao_().filter(function (l) { return l.id === idFrota; })[0];
        if (criada) repoSalvarProgramacao_(Object.assign({}, criada, { situacao: PROG_EXCLUIDA }), criada);
        throw erro;
      }
      // a cópia nas abas passa a ser da entrega da frota; o complemento do manifesto deixa de valer
      if (comp) repoSalvarProgramacao_(Object.assign({}, comp, { situacao: PROG_EXCLUIDA, espelho: '', atualizadoEm: agoraTexto_(), atualizadoPor: usuario }), comp);
      filaDevolver_(usuario);
      registrarOcorrencias_(usuario);
      var avisos = espelharViagem_(numero, usuario);
      registrarLog_('FICTÍCIO VIROU FROTA', usuario, JSON.stringify({ manifesto: numero, placa: placa, freteAnterior: reg.frete }));
      return { ok: true, registro: lancRegistro_(lancLer_().grupos[numero], pagamentos), avisos: avisos };
    });
  });
}

/** A linha fica na aba, marcada como excluída; o número volta a ficar livre. */
function lancProgramacaoExcluirFrota(envio) {
  return api_('lancProgramacaoExcluirFrota', function () {
    progExigirAba_();
    var usuario = lancExigirUsuario_(), e = envio || {}, data = progDataValida_(e.data), id = lancIdEnvio_(e.id);
    return lancComTrava_(function () {
      var antes = repoLerProgramacao_().filter(function (l) { return l.id === id && l.origem === PROG_FROTA; })[0];
      if (!antes) return { ok: false, problemas: ['Entrega da frota não encontrada. Atualize a tela.'] };
      var avisos = [];
      if (antes.situacao !== PROG_EXCLUIDA) {
        repoSalvarProgramacao_(Object.assign({}, antes, { situacao: PROG_EXCLUIDA, atualizadoEm: agoraTexto_(), atualizadoPor: usuario }), antes);
        avisos = espelharViagem_(antes.manifesto, usuario);
        filaDevolverFrota_(antes, usuario);
        registrarLog_('ENTREGA DA FROTA EXCLUÍDA', usuario, JSON.stringify({ manifesto: antes.manifesto, placa: antes.placa, data: antes.data }));
      }
      return progResposta_(data, avisos);
    });
  });
}
