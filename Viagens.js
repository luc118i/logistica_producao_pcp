/**
 * Viagens: a aba "Cronograma de viagens 2" da equipe vista por dia, num calendário.
 * Cada linha é um pedido com data, peso, placa (vazia = ainda sem carro), local e observação.
 * A tela do dia grava nela só três coisas: a data e a placa de linhas marcadas e um pedido novo no fim.
 * Placa na linha = viagem já gerada: junto com a placa vai a caixa "status" (entregue).
 */

/** Onde está cada coluna (0 = A). A placa não tem título fixo: é a coluna antes de "Local". */
function viagensColunas_(sh) {
  var larg = sh.getLastColumn(), linhas = Math.min(CONFIG.VIAGENS.LINHAS_DO_CABECALHO, sh.getLastRow());
  if (larg < 1 || linhas < 1) return null;
  var topo = sh.getRange(1, 1, linhas, larg).getDisplayValues();
  for (var i = 0; i < topo.length; i++) {
    var t = topo[i].map(viagensChave_);
    var data = t.indexOf('DATA'), pedido = -1, peso = t.indexOf('PESO'), local = t.indexOf('LOCAL'), obs = -1;
    t.forEach(function (x, c) {
      if (pedido < 0 && /^PEDIDOS/.test(x)) pedido = c;
      if (obs < 0 && /^PEDAGIO/.test(x)) obs = c;
    });
    if (data < 0 || pedido < 0 || peso < 0 || local < 0 || local - 1 <= peso) continue;
    var frete = -1;
    t.forEach(function (x, c) { if (frete < 0 && /^FRETE/.test(x)) frete = c; });
    return { linha: i + 1, data: data, pedido: pedido, peso: peso, placa: local - 1, local: local, obs: obs,
      retorno: t.indexOf('RETORNO'), entregue: t.indexOf('STATUS'), frete: frete, tituloDaPlaca: String(topo[i][local - 1]).trim() };
  }
  return null;
}

/** Texto para comparar: sem acento, sem espaço sobrando e em maiúsculas. */
function viagensChave_(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
}

/** "Posse (GO)", "POSSE - GO" e "posse/go" são o mesmo destino: POSSE-GO. */
function viagensLocal_(s) {
  var t = viagensChave_(s);
  var m = /^(.*?[A-Z0-9.])\s*(?:[-\/(]\s*|\s)(AC|AL|AM|AP|BA|CE|DF|ES|GO|MA|MG|MS|MT|PA|PB|PE|PI|PR|RJ|RN|RO|RR|RS|SC|SE|SP|TO)\s*\)?$/.exec(t);
  return m ? m[1].trim() + '-' + m[2] : t;
}

/** Tipo e capacidade do carro: pelo código do fictício ou pelo cadastro de motoristas. Desconhecido → sem capacidade. */
function viagensVeiculos_() {
  var por = {};
  repoLerMotoristas_().forEach(function (m) {
    var k = placaChave(m.placa);
    if (k && !por[k]) por[k] = { tipo: m.tipoVeiculo || '', capacidade: m.capacidade || 0, motorista: m.nome || '' };
  });
  return function (placa) {
    var prefixo = /^([A-Z]{3})-\d{2}\(F\)$/.exec(viagensChave_(placa));
    var f = prefixo && CONFIG.LANCAMENTO.FICTICIOS.PREFIXOS[prefixo[1]];
    if (f) return { tipo: f.tipo + ' (fictício)', capacidade: f.capacidade };
    return por[placaChave(placa)] || { tipo: '', capacidade: 0 };
  };
}

/** O número do pedido. Há células com formato de data: nelas o número volta como data e é desfeito aqui. */
function viagensPedido_(v) {
  if (v instanceof Date) {
    var p = dataIsoDeDate_(v).split('-');
    return String(Math.round((Date.UTC(+p[0], +p[1] - 1, +p[2]) - Date.UTC(1899, 11, 30)) / 86400000));
  }
  return String(v == null ? '' : v).trim();
}

/** Todas as linhas preenchidas do cronograma. `data` vazia = data que não dá para entender (fica em `dataEscrita`). */
function viagensLer_(sh, col, anoAtual) {
  var n = sh.getLastRow() - col.linha;
  if (n < 1) return [];
  var larg = Math.max(col.data, col.pedido, col.peso, col.local, col.obs) + 1;
  var valores = sh.getRange(col.linha + 1, 1, n, larg).getValues(), linhas = [];
  valores.forEach(function (v, i) {
    var pedido = viagensPedido_(v[col.pedido]), bruto = v[col.peso];
    var local = viagensLocal_(v[col.local]);
    if (!pedido && (bruto === '' || bruto == null) && !local) return;
    var d = v[col.data], iso = '', escrita = '';
    if (d instanceof Date) iso = dataIsoDeDate_(d);
    else {
      escrita = String(d == null ? '' : d).trim();
      var lida = dataHoraBR(escrita);
      if (lida && !lida.invalida) iso = lida.iso;
    }
    // ano impossível é erro de digitação (0226, 2206…); o histórico antigo continua valendo
    if (iso && (Number(iso.slice(0, 4)) < CONFIG.VIAGENS.PRIMEIRO_ANO || Number(iso.slice(0, 4)) > anoAtual + 2)) { escrita = iso.split('-').reverse().join('/'); iso = ''; }
    var peso = bruto === '' || bruto == null ? 0 : numeroBR(bruto);
    var errado = peso === null || peso < 0 || peso > CONFIG.VIAGENS.PESO_MAXIMO_LINHA;
    linhas.push({
      linha: col.linha + 1 + i, data: iso, dataEscrita: iso ? '' : escrita, pedido: pedido, local: local,
      placa: String(v[col.placa] == null ? '' : v[col.placa]).trim().toUpperCase(),
      obs: col.obs < 0 ? '' : String(v[col.obs] == null ? '' : v[col.obs]).trim(),
      peso: errado ? 0 : arredondar2(peso), pesoErrado: errado ? String(bruto) : ''
    });
  });
  return linhas;
}

/** Soma um grupo de linhas: quantidade, peso (sem os errados) e destinos na ordem em que aparecem. */
function viagensSoma_(linhas) {
  var locais = [];
  linhas.forEach(function (l) { if (l.local && locais.indexOf(l.local) < 0) locais.push(l.local); });
  return { pedidos: linhas.length, peso: arredondar2(linhas.reduce(function (t, l) { return t + l.peso; }, 0)), locais: locais };
}

function viagensAgrupar_(linhas, chave) {
  var por = {}, ordem = [];
  linhas.forEach(function (l) {
    var k = chave(l);
    if (!Object.prototype.hasOwnProperty.call(por, k)) { por[k] = []; ordem.push(k); }
    por[k].push(l);
  });
  return ordem.map(function (k) { return { chave: k, linhas: por[k] }; });
}

function viagensDoDia_(data, linhas, veiculo) {
  var comPlaca = linhas.filter(function (l) { return l.placa; }), semPlaca = linhas.filter(function (l) { return !l.placa; });
  var limpar = function (l) { return { linha: l.linha, pedido: l.pedido, peso: l.peso, pesoErrado: l.pesoErrado, local: l.local, obs: l.obs, repetido: l.repetido }; };
  var viagens = viagensAgrupar_(comPlaca, function (l) { return placaChave(l.placa) || l.placa; }).map(function (g) {
    var s = viagensSoma_(g.linhas), v = veiculo(g.linhas[0].placa);
    return { placa: g.linhas[0].placa, tipo: v.tipo, capacidade: v.capacidade, motorista: v.motorista || '', pedidos: s.pedidos, peso: s.peso, locais: s.locais,
      acima: s.peso > (v.capacidade || CONFIG.VIAGENS.CAPACIDADE_MAXIMA), linhas: g.linhas.map(limpar) };
  });
  var semCarro = viagensAgrupar_(semPlaca, function (l) { return l.local; }).map(function (g) {
    var s = viagensSoma_(g.linhas);
    return { local: g.chave, pedidos: s.pedidos, peso: s.peso, linhas: g.linhas.map(limpar) };
  }).sort(function (a, b) { return b.peso - a.peso || b.pedidos - a.pedidos; });
  var total = viagensSoma_(linhas);
  return { d: data, pedidos: total.pedidos, peso: total.peso, semPlaca: semPlaca.length,
    conferir: linhas.filter(function (l) { return l.pesoErrado; }).length + viagens.filter(function (v) { return v.acima; }).length,
    viagens: viagens, semCarro: semCarro };
}

/**
 * Um mês do cronograma.
 * @param mes 'yyyy-MM'; vazio = o mês atual
 */
function lancViagens(mes) {
  return api_('lancViagens', function () { return viagensDoMes_(mes); });
}

function viagensDoMes_(mes) {
  var atual = agoraTexto_('yyyy-MM'), escolhido = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(mes || '')) ? String(mes) : atual;
  var sh = planilha_().getSheetByName(CONFIG.VIAGENS.ABA);
  var r = { mes: escolhido, primeiro: atual, ultimo: atual, hoje: agoraTexto_('yyyy-MM-dd'), dias: [], pesosErrados: [], datasErradas: [], totalDatasErradas: 0, repetidos: 0 };
  if (!sh) { r.indisponivel = 'A planilha não tem a aba "' + CONFIG.VIAGENS.ABA + '".'; return r; }
  var col = viagensColunas_(sh);
  if (!col) { r.indisponivel = 'Não achei o cabeçalho (Data, Pedidos da Viagem, Peso, Local) na aba "' + CONFIG.VIAGENS.ABA + '".'; return r; }
  var linhas = viagensLer_(sh, col, Number(atual.slice(0, 4)));

  // o mesmo pedido em mais de uma linha: diz em que outras datas ele está
  var porPedido = {};
  linhas.forEach(function (l) {
    var k = l.pedido.replace(/[.\s]/g, '');
    if (/^\d{5,}$/.test(k)) (porPedido[k] = porPedido[k] || []).push(l);
  });
  Object.keys(porPedido).forEach(function (k) {
    var todas = porPedido[k];
    if (todas.length < 2) return;
    todas.forEach(function (l) {
      l.repetido = todas.filter(function (o) { return o !== l; }).slice(-5).map(function (o) { return { data: o.data, placa: o.placa, linha: o.linha }; });
    });
  });

  var meses = linhas.filter(function (l) { return l.data; }).map(function (l) { return l.data.slice(0, 7); }).concat([atual]).sort();
  var doMes = linhas.filter(function (l) { return l.data.slice(0, 7) === escolhido; });
  var veiculo = viagensVeiculos_();
  var erradas = linhas.filter(function (l) { return !l.data; });
  // dá para abrir os dois meses seguintes mesmo vazios, para lançar neles
  var adiante = viagensSomarMes_(atual, 2);
  r.primeiro = meses[0]; r.ultimo = meses[meses.length - 1] > adiante ? meses[meses.length - 1] : adiante;
  r.veiculos = viagensListaDeVeiculos_().map(function (p) { var v = veiculo(p); return { placa: p, tipo: v.tipo, capacidade: v.capacidade }; });
  r.locais = viagensLocaisComuns_(linhas);
  r.limites = viagensLimites_();
  r.tituloDaPlaca = col.tituloDaPlaca;
  r.frota = progPlacasDaFrota_();
  r.dias = viagensAgrupar_(doMes, function (l) { return l.data; })
    .map(function (g) { return viagensDoDia_(g.chave, g.linhas, veiculo); })
    .sort(function (a, b) { return a.d < b.d ? -1 : 1; });
  r.pesosErrados = doMes.filter(function (l) { return l.pesoErrado; }).map(function (l) { return { linha: l.linha, data: l.data, pedido: l.pedido, peso: l.pesoErrado }; });
  r.totalDatasErradas = erradas.length;
  r.datasErradas = erradas.slice(-30).reverse().map(function (l) { return { linha: l.linha, data: l.dataEscrita, pedido: l.pedido }; });
  r.repetidos = doMes.filter(function (l) { return l.repetido; }).length;
  return r;
}

function viagensSomarMes_(ym, n) {
  var t = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5)) - 1 + n;
  return Math.floor(t / 12) + '-' + doisDig_(t % 12 + 1);
}

/** Os veículos que a lista suspensa da placa aceita (aba CONFIG), sem repetir. */
function viagensListaDeVeiculos_() {
  return repoLerListaDeVeiculos_().filter(function (v, i, l) { return v && l.indexOf(v) === i; });
}

/** Os destinos mais usados nas linhas de baixo da aba, para sugerir na hora de lançar. */
function viagensLocaisComuns_(linhas) {
  var vezes = {};
  linhas.slice(-2000).forEach(function (l) { if (l.local) vezes[l.local] = (vezes[l.local] || 0) + 1; });
  return Object.keys(vezes).sort(function (a, b) { return vezes[b] - vezes[a] || (a < b ? -1 : 1); }).slice(0, 40);
}

// ── limite de peso por destino ──────────────────────────────────────────────

/** {destino: kg por dia}. Sem a aba, não há limite nenhum. */
function viagensLimites_() {
  var por = {};
  if (!planilha_().getSheetByName(CONFIG.VIAGENS.ABA_LIMITES)) return por;
  lerAba_(CONFIG.VIAGENS.ABA_LIMITES, CAMPOS_LIMITE).objetos.forEach(function (o) {
    var k = viagensLocal_(o.local);
    if (k && o.limite > 0) por[k] = o.limite;
  });
  return por;
}

/** Grava, troca ou (com limite 0) tira o limite de um destino. @param envio {local, limite em kg} */
function lancViagensLimite(envio) {
  return api_('lancViagensLimite', function () {
    var usuario = lancExigirUsuario_(), e = envio || {}, local = viagensLocal_(String(e.local || '').slice(0, 60));
    var limite = typeof e.limite === 'number' && isFinite(e.limite) ? arredondar2(e.limite) : -1;
    if (!local) return { ok: false, problemas: ['Informe o destino.'] };
    if (limite < 0 || limite > CONFIG.VIAGENS.LIMITE_MAXIMO) return { ok: false, problemas: ['Informe o limite em quilos, até ' + CONFIG.VIAGENS.LIMITE_MAXIMO + ' kg.'] };
    return lancComTrava_(function () {
      var nome = CONFIG.VIAGENS.ABA_LIMITES;
      if (!planilha_().getSheetByName(nome)) criarAba_(nome, CAMPOS_LIMITE, true);
      var aba = lerAba_(nome, CAMPOS_LIMITE);
      var iguais = aba.objetos.filter(function (o) { return viagensLocal_(o.local) === local; });
      var linha = iguais.length ? iguais[0]._linha : 0;
      var apagar = function (n) { aba.sheet.getRange(n, 1, 1, aba.largura).setValues([new Array(aba.largura).fill('')]); };
      iguais.slice(1).forEach(function (o) { apagar(o._linha); });
      if (!limite) { if (linha) apagar(linha); }
      else if (linha) aba.sheet.getRange(linha, aba.mapa.limite).setValue(limite);
      else anexarLinhas_(aba.sheet, [linhaDeObjeto_({ local: textoSeguro(local, 60), limite: limite }, CAMPOS_LIMITE, aba.mapa, aba.largura)]);
      SpreadsheetApp.flush();
      registrarLog_('VIAGEM limite', usuario, local + ': ' + (limite ? limite + ' kg por dia' : 'sem limite'));
      return { ok: true, limites: viagensLimites_() };
    });
  });
}

// ── consulta (só leitura) ───────────────────────────────────────────────────

/** Todas as linhas do cronograma, ou o motivo de não dar para ler. */
function viagensParaConsulta_() {
  var sh = planilha_().getSheetByName(CONFIG.VIAGENS.ABA), col = sh && viagensColunas_(sh);
  if (!col) return { problema: 'Não achei a aba "' + CONFIG.VIAGENS.ABA + '" com o cabeçalho esperado.' };
  return { linhas: viagensTodas_({ sh: sh, col: col }) };
}

/** O que a consulta mostra de cada linha: sem o frete, que não é assunto de quem informa o cliente. */
function viagensMostrar_(linhas) {
  var veiculo = viagensVeiculos_();
  return linhas.map(function (l) {
    var v = l.placa ? veiculo(l.placa) : {};
    return { linha: l.linha, data: l.data, dataEscrita: l.dataEscrita, pedido: l.pedido.replace(/[.\s]/g, ''), local: l.local, placa: l.placa,
      tipo: v.tipo || '', motorista: v.motorista || '', peso: l.peso, obs: l.obs };
  });
}

/** Todas as linhas de um pedido, da data mais nova para a mais antiga. Repetições aparecem todas. */
function lancViagensConsultar(numero) {
  return api_('lancViagensConsultar', function () {
    var n = String(numero || '').replace(/[.\s]/g, '');
    if (!/^\d{5,9}$/.test(n)) return { ok: false, problemas: ['Digite o número do pedido, só com números.'] };
    var lido = viagensParaConsulta_();
    if (lido.problema) return { ok: false, problemas: [lido.problema] };
    var achadas = lido.linhas.filter(function (l) { return l.pedido.replace(/[.\s]/g, '') === n; })
      .sort(function (a, b) { return a.data === b.data ? b.linha - a.linha : a.data < b.data ? 1 : -1; });
    return { ok: true, pedido: n, linhas: viagensMostrar_(achadas) };
  });
}

// ── quem pode gravar ────────────────────────────────────────────────────────

function viagensPodeEditar_(conta) { return CONFIG.VIAGENS.EDITORES.indexOf(String(conta || '').trim().toLowerCase()) >= 0; }

/** A tela esconde os botões, mas quem recusa a gravação é o servidor. */
function viagensExigirEditor_() {
  var u = lancExigirUsuario_();
  if (!viagensPodeEditar_(u)) throw new Error('A sua conta só consulta as viagens. Cadastrar e editar é com a Logística.');
  return u;
}

/** Uma linha como está na aba, campo a campo: é o que o formulário mostra e o que se confere antes de gravar. */
function viagensRegistro_(a, linha) {
  var v = a.sh.getRange(linha, 1, 1, a.sh.getLastColumn()).getValues()[0];
  var texto = function (c) { return c < 0 || v[c] === null || v[c] === undefined ? '' : String(v[c]).trim(); };
  var d = v[a.col.data], bruto = v[a.col.peso], peso = bruto === '' || bruto === null ? '' : numeroBR(bruto), data = '';
  if (d instanceof Date) data = dataIsoDeDate_(d);
  else { var lida = dataHoraBR(texto(a.col.data)); data = lida && !lida.invalida ? lida.iso : texto(a.col.data); }
  return { data: data, pedido: viagensPedido_(v[a.col.pedido]), peso: typeof peso === 'number' ? peso : texto(a.col.peso), placa: texto(a.col.placa),
    local: texto(a.col.local), obs: texto(a.col.obs), retorno: a.col.retorno >= 0 && v[a.col.retorno] === true, frete: texto(a.col.frete) };
}
var VIAGENS_CAMPOS = ['data', 'pedido', 'peso', 'placa', 'local', 'obs', 'retorno', 'frete'];

var VIAGENS_SO_LOGISTICA = 'A sua conta só consulta este pedido: sem veículo, cadastrar e editar é com a Logística.';

/** O que o formulário precisa: as listas e, na edição, a linha como está agora. @param linha 0 = viagem nova */
function lancViagensFormulario(linha) {
  return api_('lancViagensFormulario', function () {
    var usuario = lancExigirUsuario_(), a = viagensAbrir_(), n = Number(linha) || 0, linhas = viagensTodas_(a);
    if (!n) viagensExigirEditor_();
    if (n && !linhas.some(function (l) { return l.linha === n; })) return { ok: false, problemas: ['A linha ' + n + ' não existe mais na planilha. Consulte de novo.'] };
    // pedido já gerado qualquer conta da empresa corrige
    if (n && !viagensPodeEditar_(usuario) && !linhas.some(function (l) { return l.linha === n && l.placa; })) return { ok: false, problemas: [VIAGENS_SO_LOGISTICA] };
    return { ok: true, veiculos: viagensListaDeVeiculos_(), locais: viagensLocaisComuns_(linhas), registro: n ? viagensRegistro_(a, n) : null };
  });
}

/**
 * Edita uma linha. Só os campos que mudaram são conferidos e escritos, e só se a linha continua como o formulário a
 * abriu. Trocar a placa marca ou desmarca a caixa "status", como ao gerar a viagem.
 * @param envio {linha, antes, novo, confirmado}
 */
function lancViagensEditar(envio) {
  return api_('lancViagensEditar', function () {
    var usuario = lancExigirUsuario_(), R = regrasLancamento_(), e = envio || {}, n = Number(e.linha), antes = e.antes || {}, novo = Object.assign({}, e.novo);
    var mudou = VIAGENS_CAMPOS.filter(function (c) { return novo[c] !== undefined && novo[c] !== antes[c]; }), problemas = [];
    var tem = function (c) { return mudou.indexOf(c) >= 0; };
    if (!mudou.length) return { ok: false, problemas: ['Nada foi alterado.'] };
    if (tem('data') && !viagensDataValida_(novo.data)) problemas.push('Data inválida.');
    if (tem('pedido')) {
      novo.pedido = String(novo.pedido).replace(/[.\s]/g, '');
      if (!new RegExp('^[1-9]\\d{' + (R.DIGITOS.pedido - 1) + '}$').test(novo.pedido)) problemas.push('O pedido tem ' + R.DIGITOS.pedido + ' dígitos.');
    }
    if (tem('peso') && !(typeof novo.peso === 'number' && novo.peso > 0 && novo.peso <= CONFIG.VIAGENS.PESO_MAXIMO_LINHA)) problemas.push('Informe o peso em quilos, até ' + CONFIG.VIAGENS.PESO_MAXIMO_LINHA + ' kg.');
    if (tem('local')) { novo.local = viagensLocal_(String(novo.local).slice(0, 60)); if (!novo.local) problemas.push('Informe o destino.'); }
    if (problemas.length) return { ok: false, problemas: problemas };
    return lancComTrava_(function () {
      var a = viagensAbrir_(), linhas = viagensTodas_(a);
      if (!linhas.some(function (l) { return l.linha === n; })) return { ok: false, problemas: ['A linha ' + n + ' não existe mais na planilha. Consulte de novo.'] };
      var agora = viagensRegistro_(a, n);
      if (!viagensPodeEditar_(usuario) && !agora.placa) return { ok: false, problemas: [VIAGENS_SO_LOGISTICA] };
      if (mudou.every(function (c) { return agora[c] === novo[c]; })) return { ok: true, repetido: true, linha: n };
      if (VIAGENS_CAMPOS.some(function (c) { return agora[c] !== antes[c]; })) return { ok: false, problemas: ['A planilha mudou na linha ' + n + '. Nada foi alterado: abra a edição de novo.'] };
      var colunas = { data: a.col.data, pedido: a.col.pedido, peso: a.col.peso, placa: a.col.placa, local: a.col.local, obs: a.col.obs, retorno: a.col.retorno, frete: a.col.frete };
      if (mudou.some(function (c) { return colunas[c] < 0; })) return { ok: false, problemas: ['A aba não tem uma das colunas alteradas.'] };
      if (tem('placa') && novo.placa) {
        var da = viagensListaDeVeiculos_().filter(function (v) { return viagensChave_(v) === viagensChave_(novo.placa); })[0];
        if (!da) return { ok: false, problemas: ['A placa ' + novo.placa + ' não está na lista da aba CONFIG.'] };
        novo.placa = da;
      }
      if (tem('pedido') || tem('data')) {
        var pedido = String(tem('pedido') ? novo.pedido : agora.pedido).replace(/[.\s]/g, ''), data = tem('data') ? novo.data : agora.data;
        var outra = linhas.filter(function (l) { return l.linha !== n && l.data === data && l.pedido.replace(/[.\s]/g, '') === pedido; })[0];
        if (outra) return { ok: false, problemas: ['O pedido ' + pedido + ' já está nesse dia (linha ' + outra.linha + ').'] };
      }
      mudou.forEach(function (c) {
        var cel = a.sh.getRange(n, colunas[c] + 1), valor = novo[c];
        if (c === 'data') { cel.setNumberFormats([['dd/mm/yyyy']]); valor = paraCelula_(valor, 'data'); }
        else if (c === 'pedido') valor = Number(valor);
        else if (c === 'retorno') valor = valor === true;
        else if (c === 'local' || c === 'obs' || c === 'frete') valor = textoSeguro(valor, c === 'frete' ? 200 : c === 'obs' ? 120 : 60);
        cel.setValue(valor);
      });
      if (tem('placa') && a.col.entregue >= 0) a.sh.getRange(n, a.col.entregue + 1).setValue(!!novo.placa);
      SpreadsheetApp.flush();
      registrarLog_('VIAGEM editada', usuario, 'linha ' + n + ': ' + mudou.map(function (c) { return c + ' "' + agora[c] + '" → "' + novo[c] + '"'; }).join('; '));
      return { ok: true, linha: n };
    });
  });
}

/**
 * Corrige o peso e/ou o destino de um pedido pelo quadro, por qualquer conta da empresa. Só as colunas que mudaram são
 * escritas, e só se a linha continua como a tela a mostrou.
 * @param envio {data, linha, pedido, local: o que a tela mostrou, antes: peso mostrado, peso: novo (sem = não muda), destino: novo (sem = não muda)}
 */
function lancViagensPeso(envio) {
  return api_('lancViagensPeso', function () {
    var usuario = lancExigirUsuario_(), e = envio || {}, data = viagensDataValida_(e.data), n = Number(e.linha);
    var temPeso = e.peso !== undefined && e.peso !== null, temDestino = e.destino !== undefined && e.destino !== null;
    var peso = typeof e.peso === 'number' && isFinite(e.peso) ? arredondar2(e.peso) : 0;
    var destino = temDestino ? viagensLocal_(String(e.destino).slice(0, 60)) : '';
    if (!data) throw new Error('Data inválida.');
    if (!temPeso && !temDestino) return { ok: false, problemas: ['Nada foi alterado.'] };
    if (temPeso && !(peso > 0 && peso <= CONFIG.VIAGENS.PESO_MAXIMO_LINHA)) return { ok: false, problemas: ['Informe o peso em quilos, até ' + CONFIG.VIAGENS.PESO_MAXIMO_LINHA + ' kg.'] };
    if (temDestino && !destino) return { ok: false, problemas: ['Informe o destino.'] };
    return lancComTrava_(function () {
      var a = viagensAbrir_(), l = viagensTodas_(a).filter(function (x) { return x.linha === n; })[0];
      var mesmoPedido = !!l && l.data === data && l.pedido.replace(/[.\s]/g, '') === String(e.pedido || '').replace(/[.\s]/g, '');
      var novoPeso = temPeso ? peso : l && l.peso, novoLocal = temDestino ? destino : l && l.local;
      if (mesmoPedido && l.peso === novoPeso && l.local === novoLocal) return { ok: true, repetido: true };
      if (!mesmoPedido || l.local !== String(e.local || '') || l.peso !== Number(e.antes)) return { ok: false, problemas: ['A planilha mudou na linha ' + n + '. Nada foi alterado: atualize o quadro.'] };
      var mudou = [];
      if (novoPeso !== l.peso) { a.sh.getRange(n, a.col.peso + 1).setValue(novoPeso); mudou.push('peso ' + l.peso + ' → ' + novoPeso + ' kg'); }
      if (novoLocal !== l.local) { a.sh.getRange(n, a.col.local + 1).setValue(textoSeguro(novoLocal, 60)); mudou.push('destino ' + l.local + ' → ' + novoLocal); }
      // pedido sem número é reconhecido também pelo peso e destino: a etapa em que ele está acompanha a correção
      if (!l.pedido) quadroTrocarChave_(data, quadroChave_(l), quadroChave_({ pedido: '', linha: n, peso: novoPeso, local: novoLocal }));
      SpreadsheetApp.flush();
      registrarLog_('VIAGEM corrigida', usuario, 'linha ' + n + ', pedido ' + (l.pedido || 'sem número') + ': ' + mudou.join('; '));
      return { ok: true };
    });
  });
}

/**
 * Desfaz um pedido gerado pelo quadro, por qualquer conta da empresa. 'veiculo' limpa a placa e a caixa "status", e o
 * pedido volta a ser gerado; 'excluir' esvazia a linha da Cronograma. O manifesto já lançado não muda.
 * @param envio {data, linha, pedido, local, placa: o que a tela mostrou, acao: 'veiculo' | 'excluir'}
 */
function lancViagensRemover(envio) {
  return api_('lancViagensRemover', function () {
    var usuario = lancExigirUsuario_(), e = envio || {}, data = viagensDataValida_(e.data), n = Number(e.linha);
    if (!data) throw new Error('Data inválida.');
    if (e.acao !== 'veiculo' && e.acao !== 'excluir') throw new Error('Ação inválida.');
    return lancComTrava_(function () {
      var a = viagensAbrir_(), l = viagensTodas_(a).filter(function (x) { return x.linha === n; })[0];
      var mesmo = !!l && l.data === data && l.pedido.replace(/[.\s]/g, '') === String(e.pedido || '').replace(/[.\s]/g, '') &&
        l.local === String(e.local || '') && !!l.placa && placaChave(l.placa) === placaChave(e.placa);
      if (!mesmo) return { ok: false, problemas: ['A planilha mudou na linha ' + n + '. Nada foi alterado: atualize o quadro.'] };
      var antes = viagensRegistro_(a, n);
      var escrever = function (col, v) { if (col >= 0) a.sh.getRange(n, col + 1).setValue(v); };
      escrever(a.col.placa, '');
      escrever(a.col.entregue, false);
      if (e.acao === 'excluir') {
        [a.col.data, a.col.pedido, a.col.peso, a.col.local, a.col.obs, a.col.frete].forEach(function (c) { escrever(c, ''); });
        escrever(a.col.retorno, false);
      }
      SpreadsheetApp.flush();
      // o log guarda a linha inteira: é por ele que se refaz um pedido excluído por engano
      registrarLog_(e.acao === 'excluir' ? 'VIAGEM excluída' : 'VIAGEM sem veículo', usuario,
        'linha ' + n + ': ' + VIAGENS_CAMPOS.map(function (c) { return c + ' "' + antes[c] + '"'; }).join('; '));
      return { ok: true };
    });
  });
}

/**
 * Manifesto gerado a partir do quadro: as linhas que foram para ele recebem a placa e a caixa "status". Só as que estão
 * na lista de pedidos gravada e continuam como o quadro mostrou. O manifesto já está salvo: falha aqui vira aviso.
 * @param viagem {data, linhas: [{linha, pedido, local}]}; @return {string[]} avisos
 */
function viagensMarcarGeradas_(viagem, placa, pedidos, usuario) {
  if (!viagem || !Array.isArray(viagem.linhas)) return [];
  var aMao = ' Registre o veículo à mão no quadro da tela Viagens.';
  try {
    var data = viagensDataValida_(viagem.data), a = viagensAbrir_(), por = {};
    viagensTodas_(a).forEach(function (l) { por[l.linha] = l; });
    var daLista = viagensListaDeVeiculos_().filter(function (v) { return placaChave(v) === placaChave(placa); })[0];
    if (!daLista) return ['A placa ' + placa + ' não está na lista da aba CONFIG: a Cronograma não foi marcada.'];
    var feitos = pedidos.map(String), marcadas = [], fora = 0;
    viagem.linhas.slice(0, CONFIG.PROGRAMACAO.MAX_ENTREGAS).forEach(function (m) {
      var l = por[Number(m && m.linha)], pedido = String(m && m.pedido || '').replace(/[.\s]/g, '');
      if (feitos.indexOf(pedido) < 0) return; // saiu do manifesto antes de salvar
      if (!l || l.data !== data || l.pedido.replace(/[.\s]/g, '') !== pedido || l.local !== String(m.local) || (l.placa && placaChave(l.placa) !== placaChave(daLista))) { fora++; return; }
      a.sh.getRange(l.linha, a.col.placa + 1).setValue(daLista);
      if (a.col.entregue >= 0) a.sh.getRange(l.linha, a.col.entregue + 1).setValue(true);
      marcadas.push('linha ' + l.linha + ' pedido ' + pedido);
    });
    SpreadsheetApp.flush();
    if (marcadas.length) registrarLog_('VIAGEM placa', usuario, viagensDataBR_(data) + ' → ' + daLista + ' (manifesto gerado): ' + marcadas.join('; '));
    return fora ? [fora + ' pedido(s) mudaram na Cronograma e não foram marcados.' + aMao] : [];
  } catch (e) {
    return ['O manifesto foi salvo, mas a Cronograma não foi marcada.' + aMao];
  }
}

// ── gravação na aba da equipe ───────────────────────────────────────────────

function viagensAbrir_() {
  lancExigirAba_();
  var sh = planilha_().getSheetByName(CONFIG.VIAGENS.ABA), col = sh && viagensColunas_(sh);
  if (!col) throw new Error('Não achei a aba "' + CONFIG.VIAGENS.ABA + '" com o cabeçalho esperado.');
  return { sh: sh, col: col };
}

function viagensTodas_(a) { return viagensLer_(a.sh, a.col, Number(agoraTexto_('yyyy'))); }

/** 'yyyy-MM-dd' de um dia que existe, no máximo um ano para trás ou para a frente. Senão, ''. */
function viagensDataValida_(v) {
  var s = String(v || ''), d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? dataHoraBR(s) : null;
  return d && !d.invalida && Math.abs(Number(s.slice(0, 4)) - Number(agoraTexto_('yyyy'))) <= 1 ? s : '';
}

function viagensDataBR_(iso) { return iso ? iso.split('-').reverse().join('/') : 'sem data'; }

/**
 * Passa linhas de um dia para outro. Só a coluna Data é escrita, e só se TODAS as linhas marcadas continuam como a
 * tela as mostrou (a equipe mexe na aba ao mesmo tempo).
 * @param envio {de, para, linhas: [{linha, pedido, peso, local}]}
 */
function lancViagensMudarData(envio) {
  return api_('lancViagensMudarData', function () {
    var usuario = viagensExigirEditor_(), e = envio || {}, de = viagensDataValida_(e.de), para = viagensDataValida_(e.para);
    var marcadas = Array.isArray(e.linhas) ? e.linhas.slice(0, CONFIG.PROGRAMACAO.MAX_ENTREGAS) : [];
    if (!de) throw new Error('Data de origem inválida.');
    if (!para) return { ok: false, problemas: ['Escolha a nova data.'] };
    if (para === de) return { ok: false, problemas: ['A nova data é a mesma de hoje na linha.'] };
    if (!marcadas.length) return { ok: false, problemas: ['Marque pelo menos um pedido.'] };
    return lancComTrava_(function () {
      var a = viagensAbrir_(), por = {};
      viagensTodas_(a).forEach(function (l) { por[l.linha] = l; });
      var igual = function (m, data) {
        var l = por[Number(m && m.linha)];
        return !!l && l.data === data && l.pedido === String(m.pedido) && l.peso === Number(m.peso) && l.local === String(m.local);
      };
      if (marcadas.every(function (m) { return igual(m, para); })) return { ok: true, repetido: true, mudadas: marcadas.length };
      var fora = marcadas.filter(function (m) { return !igual(m, de); });
      if (fora.length) return { ok: false, problemas: ['A planilha mudou (linha ' + fora.map(function (m) { return Number(m && m.linha); }).join(', ') + '). Nada foi alterado: atualize e marque de novo.'] };
      marcadas.forEach(function (m) { a.sh.getRange(Number(m.linha), a.col.data + 1).setValue(paraCelula_(para, 'data')); });
      SpreadsheetApp.flush();
      registrarLog_('VIAGEM data', usuario, viagensDataBR_(de) + ' → ' + viagensDataBR_(para) + ': ' + marcadas.map(function (m) { return 'linha ' + m.linha + ' pedido ' + m.pedido; }).join('; '));
      return { ok: true, mudadas: marcadas.length };
    });
  });
}

/** As linhas marcadas continuam como a tela as mostrou? Devolve os números das que não. */
function viagensMudaramNaPlanilha_(todas, marcadas, data, comPlaca) {
  var por = {};
  todas.forEach(function (l) { por[l.linha] = l; });
  return marcadas.filter(function (m) {
    var l = por[Number(m && m.linha)];
    return !(l && l.data === data && l.pedido === String(m.pedido) && l.peso === Number(m.peso) && l.local === String(m.local) && (!comPlaca || placaChave(l.placa) === placaChave(m.placa)));
  }).map(function (m) { return Number(m && m.linha); });
}

/**
 * Coloca (ou troca, ou tira) a placa de pedidos marcados: é como a equipe registra que a viagem foi gerada. São escritas
 * a coluna da placa e a caixa "status" (marcada com placa, desmarcada sem), e só se todas as linhas continuam como a tela
 * as mostrou.
 * @param envio {data, placa: '' para tirar, linhas: [{linha, pedido, peso, local, placa: a que a tela mostrou}]}
 */
function lancViagensPlaca(envio) {
  return api_('lancViagensPlaca', function () {
    var usuario = viagensExigirEditor_(), e = envio || {}, data = viagensDataValida_(e.data), placa = String(e.placa || '').trim();
    var marcadas = Array.isArray(e.linhas) ? e.linhas.slice(0, CONFIG.PROGRAMACAO.MAX_ENTREGAS) : [];
    if (!data) throw new Error('Data inválida.');
    if (!marcadas.length) return { ok: false, problemas: ['Marque pelo menos um pedido.'] };
    return lancComTrava_(function () {
      var a = viagensAbrir_(), todas = viagensTodas_(a);
      if (placa) {
        var da = viagensListaDeVeiculos_().filter(function (v) { return viagensChave_(v) === viagensChave_(placa); })[0];
        if (!da) return { ok: false, problemas: ['A placa ' + placa + ' não está na lista da aba CONFIG.'] };
        placa = da;
      }
      var jaFeito = marcadas.map(function (m) { return Object.assign({}, m, { placa: placa }); });
      if (!viagensMudaramNaPlanilha_(todas, jaFeito, data, true).length) return { ok: true, repetido: true, mudadas: marcadas.length, placa: placa };
      var fora = viagensMudaramNaPlanilha_(todas, marcadas, data, true);
      if (fora.length) return { ok: false, problemas: ['A planilha mudou (linha ' + fora.join(', ') + '). Nada foi alterado: atualize e marque de novo.'] };
      marcadas.forEach(function (m) {
        a.sh.getRange(Number(m.linha), a.col.placa + 1).setValue(placa);
        if (a.col.entregue >= 0) a.sh.getRange(Number(m.linha), a.col.entregue + 1).setValue(!!placa);
      });
      SpreadsheetApp.flush();
      registrarLog_('VIAGEM placa', usuario, viagensDataBR_(data) + ' → ' + (placa || 'sem placa') + ': ' + marcadas.map(function (m) { return 'linha ' + m.linha + ' pedido ' + m.pedido + (m.placa ? ' (era ' + m.placa + ')' : ''); }).join('; '));
      return { ok: true, mudadas: marcadas.length, placa: placa };
    });
  });
}

/**
 * Manda pedidos de um dia ao sistema de ligação, que mostra a separação na tela e espera alguém conferir ou liberar no
 * Santri. Nada é mudado na Cronograma. Vão só o número do pedido, a data, a hora e quem mandou, para a planilha
 * separada do bot. Linha sem um número de pedido válido fica de fora e é devolvida em `fora`.
 * @param envio {idEnvio, data, linhas: [{linha, pedido, peso, local}]}
 */
function lancViagensSeparacao(envio) {
  return api_('lancViagensSeparacao', function () {
    var usuario = viagensExigirEditor_(), R = regrasLancamento_(), e = envio || {}, data = viagensDataValida_(e.data), id = String(e.idEnvio || '');
    var marcadas = Array.isArray(e.linhas) ? e.linhas.slice(0, CONFIG.PROGRAMACAO.MAX_ENTREGAS) : [];
    if (!data || !/^lf-[a-z0-9-]{6,40}$/.test(id)) throw new Error('Dados do envio inválidos.');
    if (data < agoraTexto_('yyyy-MM-dd')) return { ok: false, problemas: ['A data ' + viagensDataBR_(data) + ' já passou: o sistema de ligação não separa datas passadas.'] };
    if (!marcadas.length) return { ok: false, problemas: ['Não há pedido para enviar.'] };
    return lancComTrava_(function () {
      var mudaram = viagensMudaramNaPlanilha_(viagensTodas_(viagensAbrir_()), marcadas, data, false);
      if (mudaram.length) return { ok: false, problemas: ['A planilha mudou (linha ' + mudaram.join(', ') + '). Nada foi enviado: atualize e envie de novo.'] };
      var valido = new RegExp('^[1-9]\\d{' + (R.DIGITOS.pedido - 1) + '}$'), numeros = [], fora = [];
      marcadas.forEach(function (m) {
        var n = String(m.pedido).replace(/[.\s]/g, '');
        if (!valido.test(n)) fora.push({ linha: Number(m.linha), pedido: String(m.pedido) });
        else if (numeros.indexOf(n) < 0) numeros.push(n);
      });
      if (!numeros.length) return { ok: false, problemas: ['Nenhuma das linhas tem um número de pedido válido.'] };
      var agora = agoraTexto_();
      var novo = repoAnexarSeparacao_(id, numeros.map(function (n) { return { envio: id, pedido: n, dataEntrega: data, enviadoEm: agora, enviadoPor: usuario }; }));
      if (novo) registrarLog_('VIAGEM separação', usuario, viagensDataBR_(data) + ': ' + numeros.length + ' pedido(s) enviados ao sistema de ligação: ' + numeros.join(', '));
      return { ok: true, repetido: !novo, enviados: numeros.length, fora: fora };
    });
  });
}

/**
 * O que já foi para a separação numa data: por pedido, quando e quem enviou e a situação devolvida pelo sistema de
 * ligação ('enviado' enquanto ele não responde). Só lê.
 */
function lancViagensSeparacaoSituacao(data) {
  return api_('lancViagensSeparacaoSituacao', function () {
    var dia = viagensDataValida_(data);
    if (!dia) throw new Error('Data inválida.');
    if (!propriedade_('PEDIDOS_PLANILHA_ID')) return { data: dia, desligado: true, pedidos: {} };
    var lido = repoLerSeparacao_(dia), pedidos = {};
    lido.envios.forEach(function (e) {   // vale o envio mais recente (o de baixo)
      pedidos[String(e.pedido)] = { situacao: 'enviado', em: '', enviadoEm: String(e.enviadoEm), enviadoPor: String(e.enviadoPor) };
    });
    lido.situacoes.forEach(function (s) {
      var p = pedidos[String(s.pedido)];
      if (p) { p.situacao = String(s.situacao); p.em = String(s.atualizadoEm); }
    });
    return { data: dia, pedidos: pedidos };
  });
}

/** A primeira linha livre depois do último pedido, peso ou local: as de baixo já vêm com caixas de marcar e fórmulas. */
function viagensLinhaLivre_(a, linhas) {
  var linha = (linhas.length ? linhas[linhas.length - 1].linha : a.col.linha) + 1;
  // as caixas Retorno e status já vêm desmarcadas nas linhas vazias, por isso não contam
  var colunas = [a.col.pedido, a.col.peso, a.col.placa, a.col.local, a.col.obs, a.col.frete].filter(function (c) { return c >= 0; });
  var larg = Math.max.apply(null, colunas) + 1;
  while (linha <= a.sh.getMaxRows()) {
    var v = a.sh.getRange(linha, 1, 1, larg).getValues()[0];
    if (colunas.every(function (c) { return v[c] === ''; })) return linha;
    linha++;
  }
  a.sh.insertRowsAfter(a.sh.getMaxRows(), 20);
  return linha;
}

/**
 * Pedido novo num dia: uma linha no fim da aba. O mesmo pedido não entra duas vezes no dia; se está em outra data,
 * pede confirmação.
 * @param envio {data, pedido, peso, local, placa, obs: coluna Pedagio/Lancher, retorno, frete: coluna Frete do pedido, confirmado}
 */
function lancViagensAdicionar(envio) {
  return api_('lancViagensAdicionar', function () {
    var e = envio || {};
    // o pedido simples (dia, peso, local e número) é de qualquer conta; a viagem completa continua só da Logística
    var completa = !!(e.placa || e.obs || e.frete || e.retorno);
    var usuario = completa ? viagensExigirEditor_() : lancExigirUsuario_(), R = regrasLancamento_(), data = viagensDataValida_(e.data), problemas = [];
    var pedido = String(e.pedido || '').replace(/[.\s]/g, ''), local = viagensLocal_(String(e.local || '').slice(0, 60));
    var peso = typeof e.peso === 'number' && isFinite(e.peso) ? arredondar2(e.peso) : 0;
    var obs = String(e.obs || '').trim().slice(0, 120), placa = String(e.placa || '').trim(), frete = String(e.frete || '').trim().slice(0, 200);
    var retorno = e.retorno === true, entregue = !!placa; // com placa a viagem está gerada
    if (!data) problemas.push('Data inválida.');
    // o pedido novo pode entrar só com dia, peso e destino; o número, se vier, é conferido
    if (pedido && !new RegExp('^[1-9]\\d{' + (R.DIGITOS.pedido - 1) + '}$').test(pedido)) problemas.push('O pedido tem ' + R.DIGITOS.pedido + ' dígitos.');
    if (!(peso > 0)) problemas.push('Informe o peso em quilos.');
    else if (peso > CONFIG.VIAGENS.PESO_MAXIMO_LINHA) problemas.push('O peso de um pedido não passa de ' + CONFIG.VIAGENS.PESO_MAXIMO_LINHA + ' kg. Confira.');
    if (!local) problemas.push('Informe o destino.');
    if (problemas.length) return { ok: false, problemas: problemas };
    return lancComTrava_(function () {
      var a = viagensAbrir_(), linhas = viagensTodas_(a);
      var semColuna = [[obs, a.col.obs, 'Pedagio/Lancher'], [retorno, a.col.retorno, 'Retorno'], [frete, a.col.frete, 'Frete do pedido']]
        .filter(function (x) { return x[0] && x[1] < 0; }).map(function (x) { return x[2]; });
      if (semColuna.length) return { ok: false, problemas: ['A aba não tem a coluna ' + semColuna.join(', ') + '.'] };
      if (placa) {
        var da = viagensListaDeVeiculos_().filter(function (v) { return viagensChave_(v) === viagensChave_(placa); })[0];
        if (!da) return { ok: false, problemas: ['A placa ' + placa + ' não está na lista da aba CONFIG.'] };
        placa = da;
      }
      var mesmos = pedido ? linhas.filter(function (l) { return l.pedido.replace(/[.\s]/g, '') === pedido; }) : [];
      var noDia = mesmos.filter(function (l) { return l.data === data; })[0];
      if (noDia) {
        // reenvio do mesmo lançamento (a resposta se perdeu): não repete a linha
        if (noDia.peso === peso && noDia.local === local && placaChave(noDia.placa) === placaChave(placa)) return { ok: true, repetido: true, linha: noDia.linha };
        return { ok: false, problemas: ['O pedido ' + pedido + ' já está neste dia (linha ' + noDia.linha + ').'] };
      }
      if (!e.confirmado) {
        var avisos = [], doDia = linhas.filter(function (l) { return l.data === data && l.local === local; });
        if (mesmos.length) avisos.push('O pedido ' + pedido + ' também está em ' + mesmos.slice(-5).map(function (l) { return viagensDataBR_(l.data) + ' (linha ' + l.linha + ')'; }).join(', ') + '.');
        var gemea = !pedido && doDia.filter(function (l) { return !l.pedido && l.peso === peso && placaChave(l.placa) === placaChave(placa); })[0];
        if (gemea) avisos.push('Já existe um pedido sem número com esse peso para ' + local + ' neste dia (linha ' + gemea.linha + ').');
        var limite = viagensLimites_()[local], total = arredondar2(viagensSoma_(doDia).peso + peso);
        if (limite && total > limite) avisos.push(local + ' em ' + viagensDataBR_(data) + ' ficará com ' + total + ' kg, acima do limite de ' + limite + ' kg por dia.');
        if (avisos.length) return { ok: false, problemas: [], confirmar: avisos.join(' ') };
      }
      var linha = viagensLinhaLivre_(a, linhas);
      var escrever = function (c, v) { if (c >= 0 && v !== '') a.sh.getRange(linha, c + 1).setValue(v); };
      a.sh.getRange(linha, a.col.data + 1).setNumberFormats([['dd/mm/yyyy']]);
      escrever(a.col.data, paraCelula_(data, 'data'));
      escrever(a.col.pedido, pedido ? Number(pedido) : '');
      escrever(a.col.peso, peso);
      escrever(a.col.placa, placa);
      escrever(a.col.local, textoSeguro(local, 60));
      escrever(a.col.obs, textoSeguro(obs, 120));
      escrever(a.col.frete, textoSeguro(frete, 200));
      // a coluna "[Filtro] Status" é uma fórmula da planilha: sai da caixa "status" e não é escrita
      if (retorno) escrever(a.col.retorno, true);
      if (entregue) escrever(a.col.entregue, true);
      SpreadsheetApp.flush();
      registrarLog_('VIAGEM pedido novo', usuario, 'linha ' + linha + ', ' + viagensDataBR_(data) + ', pedido ' + (pedido || 'sem número') + ', ' + peso + ' kg, ' + local + (placa ? ', ' + placa : '') + (retorno ? ', retorno' : '') + (entregue ? ', entregue' : ''));
      return { ok: true, linha: linha };
    });
  });
}
