/**
 * Capacidade do dia: quanto a escala da casa e os terceiros da data conseguem levar, comparado com o que falta gerar.
 * Duas planilhas de fora, SÓ LIDAS: a da escala diária (propriedade ESCALA_PLANILHA_ID; ESCALA_ABA é opcional) e a
 * dos caminhões (VEICULOS_PLANILHA_ID, aba "Caminhões"). Nomes de motoristas e ajudantes não saem do servidor.
 */

function escAbrirPlanilha_(propriedade, oQue) {
  var id = propriedade_(propriedade);
  if (!id) throw new Error('falta a propriedade de script ' + propriedade);
  try { return SpreadsheetApp.openById(id); }
  catch (e) { throw new Error('não consegui abrir a planilha ' + oQue + ' (confira o ' + propriedade + ' e o acesso)'); }
}

/** O começo preenchido de uma aba, limitado: {valores, textos} (textos = como aparece na tela). `soTextos` lê uma vez só. */
function escGrade_(sh, maxLinhas, maxColunas, soTextos) {
  var l = Math.min(sh.getLastRow(), maxLinhas), c = Math.min(sh.getLastColumn(), maxColunas);
  if (l < 1 || c < 1) return { valores: [], textos: [] };
  var faixa = sh.getRange(1, 1, l, c);
  return { valores: soTextos ? [] : faixa.getValues(), textos: faixa.getDisplayValues().map(function (x) { return x.map(function (t) { return String(t == null ? '' : t).trim(); }); }) };
}

// ── memória curta das planilhas de fora (CacheService): abrir outra planilha é o que mais demora ──
var ESC_CACHE_VEICULOS = 300;     // a planilha dos caminhões quase não muda: 5 minutos
var ESC_CACHE_ABA = 6 * 3600;     // qual aba da escala é de cada data: 6 horas (a aba é conferida ao ler)
function escCacheLer_(chave) {
  try { var t = CacheService.getScriptCache().get(chave); return t ? JSON.parse(t) : null; } catch (e) { return null; }
}
function escCacheGravar_(chave, valor, segundos) {
  try { CacheService.getScriptCache().put(chave, JSON.stringify(valor), segundos); } catch (e) { /* sem cache: lê de novo */ }
}

function escNaLista_(lista, tipo) {
  var t = normalizar(tipo);
  return lista.some(function (x) { return normalizar(x) === t; });
}

/** O tipo como a tela o chama. Célula "3/4" que a planilha converteu em data volta a ser 3/4. */
function escTipo_(valor, texto) {
  if (valor instanceof Date) return '3/4';
  var t = normalizar(texto);
  if (t === 'MOTO') return 'Motoboy';
  var nomes = CONFIG.CAPACIDADE.TIPOS;
  for (var i = 0; i < nomes.length; i++) if (normalizar(nomes[i]) === t) return nomes[i];
  return String(texto || '').trim();
}

/** A planilha dos caminhões, guardada por 5 minutos (uma edição nela aparece em até 5 minutos). */
function repoLerVeiculos_() {
  var chave = 'caminhoes:' + propriedade_('VEICULOS_PLANILHA_ID'), guardado = escCacheLer_(chave);
  if (guardado) return guardado;
  var lido = escLerVeiculos_();
  escCacheGravar_(chave, lido, ESC_CACHE_VEICULOS);
  return lido;
}

/** {placa sem traço: {placa, tipo, peso, paletes, casa}} da planilha dos caminhões. A coluna da placa é a "PLACA" ou a anterior a "TIPO". */
function escLerVeiculos_() {
  var planilha = escAbrirPlanilha_('VEICULOS_PLANILHA_ID', 'dos caminhões'), nome = CONFIG.CAPACIDADE.ABA_VEICULOS;
  var sh = planilha.getSheets().filter(function (s) { return normalizar(s.getName()) === normalizar(nome); })[0];
  if (!sh) throw new Error('a planilha dos caminhões não tem a aba "' + nome + '"');
  var g = escGrade_(sh, 200, 12), cab = -1, nomes = [];
  for (var i = 0; i < Math.min(g.textos.length, 10) && cab < 0; i++) {
    nomes = g.textos[i].map(chaveCabecalho);
    if (nomes.indexOf('TIPO') >= 0 && nomes.indexOf('TARA') >= 0) cab = i;
  }
  var iTipo = nomes.indexOf('TIPO'), iTara = nomes.indexOf('TARA'), iPal = nomes.indexOf('PALETES');
  var iMot = nomes.map(function (n) { return /^MO?TORISTA$/.test(n); }).indexOf(true);   // a planilha escreve "MTORISTA"
  var iPlaca = nomes.indexOf('PLACA') >= 0 ? nomes.indexOf('PLACA') : iTipo - 1;
  if (cab < 0 || iPlaca < 0) throw new Error('a aba "' + sh.getName() + '" dos caminhões precisa das colunas da placa, TIPO e TARA');
  var por = {};
  for (var k = cab + 1; k < g.textos.length; k++) {
    var placa = g.textos[k][iPlaca], chave = placaChave(placa);
    if (chave.length < 5 || por[chave]) continue;
    var tipo = escTipo_(g.valores[k][iTipo], g.textos[k][iTipo]);
    var tara = g.valores[k][iTara], peso = numeroBR(typeof tara === 'number' ? tara : g.textos[k][iTara]);
    var paletes = iPal >= 0 ? /\d+/.exec(g.textos[k][iPal]) : null;
    var motorista = iMot >= 0 ? normalizar(g.textos[k][iMot]) : '';
    // `motorista` fica no servidor: serve para achar o caminhão quando a placa do manifesto não é a da planilha
    por[chave] = { placa: placa, tipo: tipo, peso: peso > 0 ? peso : 0, paletes: !paletes || escNaLista_(CONFIG.CAPACIDADE.SEM_PALETES, tipo) ? 0 : Number(paletes[0]), casa: motorista === 'CASA', motorista: motorista };
  }
  return por;
}

/** Uma aba no formato da escala: a data acima do cabeçalho PLACA, MOTORISTA, AJUDANTES, VIAGEM. null se não for. */
function escLerAbaDaEscala_(sh) {
  var t = escGrade_(sh, 80, 20, true).textos, cab = -1, nomes = [];
  for (var i = 0; i < Math.min(t.length, 20) && cab < 0; i++) {
    nomes = t[i].map(chaveCabecalho);
    if (['PLACA', 'MOTORISTA', 'VIAGEM'].every(function (n) { return nomes.indexOf(n) >= 0; })) cab = i;
  }
  if (cab < 0) return null;
  var iPlaca = nomes.indexOf('PLACA'), iMot = nomes.indexOf('MOTORISTA'), iViagem = nomes.indexOf('VIAGEM');
  var ajudantes = nomes.map(function (n, c) { return n.indexOf('AJUDANTE') === 0 ? c : -1; }).filter(function (c) { return c >= 0; });
  var data = '';
  for (var a = 0; a < cab && !data; a++) t[a].forEach(function (x) {
    var d = !data && /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(x) ? dataHoraBR(x) : null;
    if (d && !d.invalida) data = d.iso;
  });
  var linhas = [];
  for (var k = cab + 1; k < t.length; k++) {
    if (!t[k][iPlaca]) { if (linhas.length) break; continue; }
    linhas.push({ placa: t[k][iPlaca], motorista: t[k][iMot], ajudantes: ajudantes.map(function (c) { return t[k][c]; }), viagem: t[k][iViagem] });
  }
  return { data: data, linhas: linhas };
}

/** A escala da data pedida; se nenhuma aba for dela, a primeira que tiver o formato (a tela avisa a data). */
function repoLerEscala_(data) {
  var planilha = escAbrirPlanilha_('ESCALA_PLANILHA_ID', 'da escala'), nome = propriedade_('ESCALA_ABA');
  // a aba que já foi achada para esta data é lida primeiro: sem precisar abrir as outras
  var chave = 'escalaAba:' + propriedade_('ESCALA_PLANILHA_ID') + ':' + data, conhecida = nome ? null : escCacheLer_(chave);
  if (conhecida && conhecida.aba) {
    var sh = planilha.getSheetByName(conhecida.aba), certa = sh ? escLerAbaDaEscala_(sh) : null;
    // sem aba da data, por 2 minutos vale a primeira com o formato, sem procurar de novo em todas
    if (certa && (certa.data === data || !conhecida.achou)) return certa;
  }
  var abas = nome ? [planilha.getSheetByName(nome)].filter(Boolean) : planilha.getSheets(), primeira = null, nomeDaPrimeira = '';
  for (var i = 0; i < abas.length; i++) {
    var lida = escLerAbaDaEscala_(abas[i]);
    if (lida && lida.data === data) { if (!nome) escCacheGravar_(chave, { aba: abas[i].getName(), achou: true }, ESC_CACHE_ABA); return lida; }
    if (lida && !primeira) { primeira = lida; nomeDaPrimeira = abas[i].getName(); }
  }
  if (primeira && !nome) escCacheGravar_(chave, { aba: nomeDaPrimeira, achou: false }, 120);
  if (!primeira) throw new Error(nome && !abas.length ? 'a planilha da escala não tem a aba "' + nome + '"' : 'não encontrei na planilha da escala uma aba com PLACA, MOTORISTA e VIAGEM');
  return primeira;
}

/** Por que um carro da casa não pode sair; '' = disponível. */
function escMotivo_(linha, tipo) {
  var equipe = [linha.motorista].concat(linha.ajudantes), tudo = equipe.concat(linha.viagem).map(normalizar);
  var tem = function (pedaco) { return tudo.some(function (x) { return x.indexOf(pedaco) >= 0; }); };
  if (tem('MANUTEN')) return 'manutenção';
  if (tem('TRANSF')) return 'transferência';
  if (linha.viagem) return 'em viagem';
  if (!linha.motorista) return 'sem motorista';
  if (!escNaLista_(CONFIG.CAPACIDADE.SEM_AJUDANTE, tipo) && !linha.ajudantes.some(Boolean)) return 'sem ajudante';
  return '';
}

function escSoma_(veiculos) {
  var r = { veiculos: veiculos.length, peso: 0, paletes: 0, semPeso: 0, tipos: [] }, por = {};
  veiculos.forEach(function (v) {
    r.peso += v.peso; r.paletes += v.paletes;
    if (!v.peso) r.semPeso++;
    if (!por[v.tipo]) r.tipos.push(por[v.tipo] = { tipo: v.tipo, n: 0 });
    por[v.tipo].n++;
  });
  r.peso = arredondar2(r.peso);
  return r;
}

/**
 * Estimativa de quanto do pendente cabe nos veículos livres, só pelo peso. Os pedidos de uma entrega (mesmo grupo) vão
 * juntos; entram primeiro as entregas D1, depois D, depois D3, da mais pesada para a mais leve, cada uma no veículo em
 * que sobra menos. Uma viagem por veículo.
 */
function escEncaixar_(pedidos, veiculos) {
  var por = {}, entregas = [], ORDEM = { d1: 0, d: 1, d3: 2 };
  pedidos.forEach(function (p) {
    var e = por[p.grupo];
    if (!e) entregas.push(e = por[p.grupo] = { grupo: p.grupo, prazo: 'd3', peso: 0, pedidos: 0 });
    e.pedidos++; e.peso += p.peso;
    if (ORDEM[p.prazo] < ORDEM[e.prazo]) e.prazo = p.prazo;
  });
  entregas.sort(function (a, b) { return ORDEM[a.prazo] - ORDEM[b.prazo] || b.peso - a.peso || String(a.grupo).localeCompare(String(b.grupo)); });
  var restos = veiculos.map(function (v) { return v.peso; }).filter(function (n) { return n > 0; });
  var maior = Math.max.apply(null, [0].concat(restos));
  var vazio = function () { return { pedidos: 0, entregas: 0, peso: 0, d1: 0, d: 0, d3: 0 }; }, cabe = vazio(), fora = vazio(), grandes = 0;
  entregas.forEach(function (e) {
    var melhor = -1;
    restos.forEach(function (r, i) { if (r >= e.peso && (melhor < 0 || r < restos[melhor])) melhor = i; });
    if (melhor >= 0) restos[melhor] -= e.peso;
    else if (maior && e.peso > maior) grandes++;
    var a = melhor >= 0 ? cabe : fora;
    a.entregas++; a.pedidos += e.pedidos; a.peso += e.peso; a[e.prazo] += e.pedidos;
  });
  cabe.peso = arredondar2(cabe.peso); fora.peso = arredondar2(fora.peso);
  return { cabe: cabe, fora: fora, grandes: grandes, semPeso: pedidos.filter(function (p) { return !p.peso; }).length };
}

/** Terceiros da data: os que esperam na fila de chegada (livres) e os que já têm manifesto (com carga). */
/**
 * O caminhão da planilha de um manifesto ou da fila: pela placa e, se ela não estiver lá, pelo nome do motorista
 * (coluna MTORISTA, sem diferenciar maiúscula nem acento). Nome em mais de um caminhão não decide: fica sem caminhão.
 */
function escCaminhaoDe_(veiculos, nome, placa) {
  var chave = placaChave(placa);
  if (veiculos[chave]) return chave;
  var n = normalizar(nome);
  if (!n) return '';
  var achados = Object.keys(veiculos).filter(function (k) { return !veiculos[k].casa && veiculos[k].motorista === n; });
  return achados.length === 1 ? achados[0] : '';
}

function escTerceiros_(data, grupos, veiculos) {
  var R = regrasLancamento_(), cadastro = repoLerMotoristas_(), vistos = {}, lista = [];
  var anotar = function (nome, placa, tipoVeiculo, comCarga) {
    if (nome === CONFIG.LANCAMENTO.NOME_FROTA || ehProvisorio_(nome)) return;   // a casa vem da escala; fictício entra em escADefinir_
    var doCaminhao = escCaminhaoDe_(veiculos, nome, placa), v = doCaminhao ? veiculos[doCaminhao] : null;
    var chave = doCaminhao || placaChave(placa) || normalizar(nome);
    if (vistos[chave]) { if (!comCarga) vistos[chave].comCarga = false; return; }   // voltou para a fila: está livre de novo
    var m = cadastro.filter(function (x) { return x.nome === nome && placaChave(x.placa) === placaChave(placa); })[0];
    var tipo = v ? v.tipo : escTipo_('', lancTipoVeiculo_(tipoVeiculo || (m && m.tipoVeiculo), nome)) || 'sem tipo';
    if (escNaLista_(CONFIG.CAPACIDADE.FORA_DA_SOMA, tipo)) return;
    lista.push(vistos[chave] = { chave: chave, placa: v ? v.placa : R.normalizarPlaca(placa) || placa, tipo: tipo, peso: v && v.peso || m && m.capacidade || 0, paletes: v ? v.paletes : 0, comCarga: comCarga,
      foraDaPlanilha: v ? '' : nome, nome: nome });   // nome do lançamento ou da fila do app, não o da planilha
  };
  Object.keys(grupos).forEach(function (n) {
    var a = grupos[n].atual;
    if (a.situacao !== 'Cancelado' && a.data === data) anotar(a.motorista, a.placa, a.tipoVeiculo, true);
  });
  if (repoFilaPronto_()) filaDaData_(data).forEach(function (l) { if (l.situacao === FILA_NA_FILA) anotar(l.motorista, l.placa, l.tipoVeiculo, false); });
  return lista;
}

/** Para a projeção: todos os terceiros da planilha dos caminhões (fora os da casa e os da escala), mais quem veio e não está nela. */
function escTodosOsTerceiros_(veiculos, escala, vieram, naoVem) {
  var daEscala = {}, porChave = {};
  (naoVem || []).forEach(function (k) { daEscala[k] = true; });   // marcado como "não vem hoje": sai da projeção
  escala.linhas.forEach(function (l) { daEscala[placaChave(l.placa)] = true; });
  vieram.forEach(function (v) { porChave[v.chave] = v; });
  var lista = Object.keys(veiculos).filter(function (k) {
    var v = veiculos[k];
    return !v.casa && !daEscala[k] && !porChave[k] && !escNaLista_(CONFIG.CAPACIDADE.FORA_DA_SOMA, v.tipo);
  }).map(function (k) { var v = veiculos[k]; return { chave: k, placa: v.placa, tipo: v.tipo, peso: v.peso, paletes: v.paletes, comCarga: false }; });
  return vieram.concat(lista);
}

/** Os manifestos da data com terceiro ainda a definir (fictício): cada um vai ocupar um veículo de terceiro. */
function escADefinir_(data, grupos) {
  return Object.keys(grupos).map(function (n) { return grupos[n].atual; })
    .filter(function (a) { return a.situacao !== 'Cancelado' && a.data === data && ehProvisorio_(a.motorista); })
    .map(function (a) { return a.peso || 0; }).sort(function (a, b) { return b - a; });
}

/** Tira dos terceiros livres um veículo para cada carga a definir: o menor em que ela caiba; se nenhum, o maior. */
function escReservar_(livres, cargas) {
  var sobram = livres.slice();
  cargas.forEach(function (carga) {
    var escolhido = -1;
    sobram.forEach(function (v, i) {
      var atual = sobram[escolhido];
      if (!atual || (v.peso >= carga ? atual.peso < carga || v.peso < atual.peso : atual.peso < carga && v.peso > atual.peso)) escolhido = i;
    });
    if (escolhido >= 0) sobram.splice(escolhido, 1);
  });
  return sobram;
}

function escCapacidade_(data) {
  var veiculos = repoLerVeiculos_(), escala = repoLerEscala_(data), grupos = lancLer_().grupos, linhas = repoLerProgramacao_();
  var doDia = escala.data === data, casa = [], foraDoCadastro = [], comEntrega = {};
  progFrotaAtiva_(linhas).forEach(function (l) { if (l.data === data) comEntrega[placaChave(l.placa)] = true; });
  if (doDia) escala.linhas.forEach(function (l) {
    var chave = placaChave(l.placa), v = veiculos[chave];
    if (!v) { foraDoCadastro.push(l.placa); return; }
    if (escNaLista_(CONFIG.CAPACIDADE.FORA_DA_SOMA, v.tipo)) return;
    casa.push({ placa: l.placa, tipo: v.tipo, peso: v.peso, paletes: v.paletes, motivo: escMotivo_(l, v.tipo), comCarga: !!comEntrega[chave] });
  });
  var vieram = escTerceiros_(data, grupos, veiculos), aDefinir = escADefinir_(data, grupos);
  // "não vem hoje" só vale para quem não chegou: se veio, conta
  var motivos = {};
  escNaoVemDaData_(data).forEach(function (x) { motivos[x.k] = x.m; });
  var naoVem = escNaoVem_(data).filter(function (k) { return veiculos[k] && !veiculos[k].casa && !vieram.some(function (v) { return v.chave === k; }); });
  var todos = escTodosOsTerceiros_(veiculos, escala, vieram, naoVem);
  var semCarga = function (v) { return !v.comCarga; };
  var disponiveis = casa.filter(function (v) { return !v.motivo; }), casaLivres = disponiveis.filter(semCarga);
  var info = progInfoPedidos_(), pendentes = [], painel = progPainel_(data, info, grupos, linhas, pendentes);
  var demanda = painel ? { pedidos: painel.pendente.pedidos, entregas: painel.pendente.entregas, peso: painel.pendente.peso } : null;
  // sem a escala do dia a comparação segue só com os terceiros (a tela avisa que a casa ficou fora)
  var comparar = !!demanda;
  var cenario = function (terceiros) {
    var livres = casaLivres.concat(escReservar_(terceiros.filter(semCarga), aDefinir)), livre = escSoma_(livres);
    return { possivel: escSoma_(disponiveis.concat(terceiros)), livre: livre, saldo: comparar ? arredondar2(livre.peso - demanda.peso) : null, encaixe: comparar ? escEncaixar_(pendentes, livres) : null };
  };
  var semChave = function (v) {
    var veio = vieram.indexOf(v) >= 0, x = { placa: v.placa, tipo: v.tipo, peso: v.peso, paletes: v.paletes, comCarga: v.comCarga, veio: veio };
    if (veio && v.nome) x.nome = v.nome;   // quem veio: o nome do app (fila ou manifesto), que a tela já conhece
    return x;
  };
  return {
    escalaData: escala.data, casa: casa, foraDoCadastro: foraDoCadastro, terceiros: todos.map(semChave),
    naoVem: naoVem.map(function (k) { var v = veiculos[k]; return { placa: v.placa, tipo: v.tipo, peso: v.peso, paletes: v.paletes, motivo: motivos[k] || ESC_MOTIVO_PADRAO }; }),
    // manifestos e fila de quem não está na planilha dos caminhões: somam pelo cadastro do app (nome do motorista do app)
    foraDaPlanilha: vieram.filter(function (v) { return v.foraDaPlanilha; }).map(function (v) { return { nome: v.foraDaPlanilha, placa: v.placa, tipo: v.tipo, peso: v.peso, comCarga: v.comCarga }; }),
    casaDisponivel: escSoma_(disponiveis), casaComCarga: escSoma_(disponiveis.filter(function (v) { return v.comCarga; })),
    terceirosTodos: escSoma_(todos), terceirosNaFila: escSoma_(vieram.filter(semCarga)), terceirosComCarga: vieram.length - vieram.filter(semCarga).length,
    aDefinir: { manifestos: aDefinir.length, peso: arredondar2(aDefinir.reduce(function (s, n) { return s + n; }, 0)) },
    // o que já saiu em manifesto ou entrega da frota nesta data: não está mais disponível
    emUso: escSoma_(disponiveis.filter(function (v) { return v.comCarga; }).concat(vieram.filter(function (v) { return v.comCarga; }))),
    projecao: cenario(todos), agora: cenario(vieram), demanda: demanda, botIndisponivel: info.indisponivel
  };
}

// ── "não vem hoje": terceiros que não vão trabalhar na data (propriedade de script, uma lista de placas por data) ──
var ESC_NAO_VEM = 'CAPACIDADE_NAO_VEM';
function escNaoVemTudo_() {
  try { var x = JSON.parse(propriedade_(ESC_NAO_VEM) || '{}'); return x && typeof x === 'object' ? x : {}; } catch (e) { return {}; }
}
// cada data: [{k: placa (chave), m: motivo}]; as versões até o p89 gravaram só a placa
var ESC_MOTIVO_PADRAO = 'Motorista não está disponível';
function escNaoVemItens_(l) {
  return (Array.isArray(l) ? l : []).map(function (x) {
    if (typeof x === 'string') return x ? { k: x, m: ESC_MOTIVO_PADRAO } : null;
    return x && x.k ? { k: String(x.k), m: String(x.m || ESC_MOTIVO_PADRAO) } : null;
  }).filter(Boolean);
}
function escNaoVemDaData_(data) { return escNaoVemItens_(escNaoVemTudo_()[data]); }
function escNaoVem_(data) { return escNaoVemDaData_(data).map(function (x) { return x.k; }); }

/**
 * Retira (ou devolve) um terceiro da planilha dos caminhões da conta da data, com o motivo (obrigatório para retirar),
 * por exemplo "Não tem peso suficiente para este motorista". Datas passadas há mais de 7 dias saem.
 */
function lancCapacidadeNaoVem(envio) {
  return api_('lancCapacidadeNaoVem', function () {
    lancExigirAba_();
    var usuario = lancExigirUsuario_(), e = envio || {}, data = progDataValida_(e.data), chave = placaChave(e.placa);
    var motivo = String(e.motivo || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    var v = repoLerVeiculos_()[chave];
    if (!v || v.casa) return { ok: false, problemas: ['Este veículo não é um terceiro da planilha dos caminhões.'] };
    if (e.naoVem && !motivo) return { ok: false, problemas: ['Escolha ou escreva o motivo para retirar o motorista.'] };
    lancComTrava_(function () {
      var tudo = escNaoVemTudo_(), limite = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10), novo = {};
      Object.keys(tudo).forEach(function (d) { var l = escNaoVemItens_(tudo[d]); if (d >= limite && l.length) novo[d] = l; });
      var lista = escNaoVemItens_(novo[data]).filter(function (x) { return x.k !== chave; });
      if (e.naoVem) lista.push({ k: chave, m: motivo });
      if (lista.length) novo[data] = lista; else delete novo[data];
      PropertiesService.getScriptProperties().setProperty(ESC_NAO_VEM, JSON.stringify(novo));
    });
    registrarLog_('CAPACIDADE NÃO VEM', usuario, JSON.stringify({ data: data, placa: v.placa, naoVem: !!e.naoVem, motivo: e.naoVem ? motivo : '' }));
    return lancCapacidade(data);
  });
}

/** Consulta separada da Programação, como o Estoque: sem as planilhas o resto da tela segue. */
function lancCapacidade(data) {
  return api_('lancCapacidade', function () {
    lancExigirAba_();
    var d = progDataValida_(data), base = { ok: true, data: d };
    if (!propriedade_('ESCALA_PLANILHA_ID')) return Object.assign(base, { estado: 'desligado' });
    try { return Object.assign(base, { estado: 'ok' }, escCapacidade_(d)); }
    catch (e) { return Object.assign(base, { estado: 'erro', motivo: String(e && e.message || e) }); }
  });
}
