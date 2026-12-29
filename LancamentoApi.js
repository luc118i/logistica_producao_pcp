/**
 * Funções chamadas pela tela "Lançar frete".
 * Nada que decide pagamento vem pronto da tela: a conta é a da sessão, o tipo de veículo é o do cadastro e os
 * valores, totais, liberações, pagamento e repetição são conferidos de novo aqui, sob trava, antes de gravar.
 * Recusa de regra volta como {ok: false, problemas}; falha de verdade vira erro (api_).
 *
 * Gravação em duas fases: a versão entra na APP_LANCAMENTOS como "Pendente", as linhas vão para a
 * ENTREGA & TONELADA 2 e só então a versão vira "Gravado" (ou "Falhou"). Só "Gravado" conta.
 */

function lancExigirAba_() {
  if (!repoAppPronto_()) throw new Error('As abas do sistema ainda não existem. Rode a função "setup" no editor do Apps Script.');
}

function lancComTrava_(fn) {
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(25000)) throw new Error('Outra gravação está em andamento. Aguarde alguns segundos e tente de novo.');
  repoGuardarLeituras_(true);
  try { return fn(); } finally { repoGuardarLeituras_(false); trava.releaseLock(); }
}

/** Só grava quem o Google identifica: sem e-mail não há como saber quem lançou nem o que a conta pode fazer. */
function lancExigirUsuario_() {
  var u = usuario_();
  if (!u) throw new Error('Não consegui identificar a sua conta Google. Entre com a conta do domínio e abra o endereço de novo.');
  return u;
}

/** O "motorista" de quem ainda não tem terceiro definido (compara sem acento e sem maiúsculas). */
function ehProvisorio_(nome) { return normalizar(nome) === normalizar(CONFIG.LANCAMENTO.MOTORISTA_PROVISORIO); }

// ── leitura ─────────────────────────────────────────────────────────────────

/** Tipo de veículo do cadastro → o nome que as regras usam. O que não for reconhecido fica como está (sem piso). */
function lancTipoVeiculo_(tipo, nome) {
  var t = normalizar(tipo).replace(/ /g, '');
  if (t === 'MOTO' || t === 'MOTOBOY' || normalizar(nome) === 'MOTOBOY') return 'MOTO';
  var conhecidos = { TOCO: 'TOCO', TRUCK: 'TRUCK', HR: 'HR', F4000: 'F4000', PICKUP: 'Pick-up' };
  return conhecidos[t] || String(tipo || '').trim();
}

/** Os fictícios: os códigos "(F)" da aba CONFIG. O código ocupa o lugar da placa, e o começo dele diz o veículo. */
function lancFicticios_() {
  var prefixos = CONFIG.LANCAMENTO.FICTICIOS.PREFIXOS, vistos = {};
  return repoLerListaDeVeiculos_().map(function (v) { return v.toUpperCase().replace(/\s+/g, ''); })
    .filter(function (v) { var ok = /^[A-Z]+-\d+\(F\)$/.test(v) && !vistos[v]; vistos[v] = true; return ok; })
    .map(function (codigo) {
      var prefixo = codigo.split('-')[0], p = prefixos[prefixo];
      return { nome: CONFIG.LANCAMENTO.MOTORISTA_PROVISORIO, placa: codigo, tipoVeiculo: p ? p.tipo : prefixo, capacidade: p ? p.capacidade : null };
    });
}

/** Um motorista por linha da APP_MOTORISTAS com "Ativo = Sim", mais os fictícios da CONFIG. */
function lancMotoristas_(linhas) {
  var R = regrasLancamento_(), lista = [], vistos = {};
  // uma linha "Ficticio" na APP_MOTORISTAS é ignorada: os fictícios vêm da CONFIG
  linhas.filter(function (m) { return m.nome && normalizar(m.ativo) === 'SIM' && !ehProvisorio_(m.nome); }).forEach(function (t) {
    var p = String(t.placa || '').trim();
    var m = { nome: String(t.nome).trim(), placa: R.normalizarPlaca(p) || p.toUpperCase(), tipoVeiculo: lancTipoVeiculo_(t.tipoVeiculo, t.nome), capacidade: t.capacidade || null };
    var chave = m.nome + '|' + m.placa;
    if (!vistos[chave]) { vistos[chave] = true; lista.push(m); }
  });
  return lista.concat(lancFicticios_()).sort(function (a, b) { return a.nome.localeCompare(b.nome, 'pt-BR') || a.placa.localeCompare(b.placa, 'pt-BR', { numeric: true }); });
}

/** O manifesto ativo que já usa este código fictício nesta data, fora o que está sendo gravado; 0 = livre. */
function lancFicticioEmUso_(grupos, codigo, data, numero) {
  return Object.keys(grupos).map(Number).filter(function (n) {
    var a = grupos[n].atual;
    return n !== numero && a.situacao !== 'Cancelado' && ehProvisorio_(a.motorista) && a.placa === codigo && a.data === data;
  })[0] || 0;
}

function lancJson_(linha, campo) {
  try { return JSON.parse(linha[campo] || '[]'); }
  catch (e) { throw new Error('Os dados do manifesto ' + linha.manifesto + ' estão ilegíveis na linha ' + linha._linha + ' da ' + CONFIG.ABA_LANCAMENTOS + '.'); }
}
function lancItens_(linha) { return lancJson_(linha, 'itens'); }

/** Agrupa as versões gravadas por manifesto: {numero: {versoes, primeira, atual}}. */
function lancAgrupar_(linhas) {
  var por = {};
  linhas.filter(function (l) { return l.gravacao === 'Gravado'; }).forEach(function (l) { (por[l.manifesto] = por[l.manifesto] || []).push(l); });
  Object.keys(por).forEach(function (n) {
    var v = por[n].sort(function (a, b) { return a.versao - b.versao || a._linha - b._linha; });
    por[n] = { versoes: v, primeira: v[0], atual: v[v.length - 1] };
  });
  return por;
}

/** O que a planilha deve mostrar de um manifesto, segundo a última versão gravada (cancelado = nada). */
function lancEsperado_(grupo) {
  return !grupo || grupo.atual.situacao === 'Cancelado' ? [] : lancJson_(grupo.atual, 'linhas');
}

/**
 * Pagamentos lidos do controle. Se não der para ler, a edição e o cancelamento ficam bloqueados: sem saber se o
 * manifesto foi pago, não se mexe nele. Lançamento novo não depende disto.
 */
function lancPagamentos_() {
  try { return estadoPagamentos(repoLerPagamentos_()); }
  catch (e) {
    console.error('Pagamentos indisponíveis: ' + e);
    return { porManifesto: {}, porNota: {}, indisponivel: String(e && e.message || e) };
  }
}

/**
 * Só para LISTAR manifestos: abrir a planilha do controle a cada tela é o que mais demora. O resultado vale por 60 s.
 * Quem grava (e confere se o manifesto já foi pago) continua usando lancPagamentos_, sempre atual. Falha no cache é ignorada.
 */
function lancPagamentosRapido_() {
  var cache = null, chave = 'pagamentos:' + propriedade_('CONTROLE_PLANILHA_ID');
  try {
    cache = CacheService.getScriptCache();
    var texto = cache.get(chave);
    if (texto) return { porManifesto: JSON.parse(texto) };
  } catch (e) { cache = null; }
  var p = lancPagamentos_();
  if (cache && !p.indisponivel) { try { cache.put(chave, JSON.stringify(p.porManifesto), 60); } catch (e) { /* grande demais: lê de novo da próxima vez */ } }
  return p;
}

function estadoPagamentos(linhas) {
  var porManifesto = {};
  (linhas || []).forEach(function (l) {
    var n = Number(l.manifesto);
    if (n) porManifesto[n] = { pago: l.pago === 'Sim', numeroNf: l.numeroNf || '' };
  });
  return { porManifesto: porManifesto };
}

/** O manifesto como a tela e as regras o conhecem: a última versão, o histórico e a situação de pagamento. */
function lancRegistro_(g, pagamentos) {
  var R = regrasLancamento_(), a = g.atual, pg = pagamentos.porManifesto[a.manifesto] || {};
  var reg = {
    numero: a.manifesto, versao: a.versao, ordem: g.primeira._linha, data: a.data, responsavel: a.responsavel,
    motorista: { nome: a.motorista, placa: a.placa, tipoVeiculo: a.tipoVeiculo }, itens: lancItens_(a),
    soma: a.soma || 0, frete: a.frete || 0, motivoViagem: a.motivoFrete || '', contaViagem: a.contaFrete || '',
    registradoEm: a.registradoEm, usuario: a.usuario,
    pago: !!pg.pago, nota: pg.pago && pg.numeroNf ? pg.numeroNf : null,
    cancelado: a.situacao === 'Cancelado' ? { quando: a.registradoEm, conta: a.usuario, nome: a.alteradoPor, motivo: a.motivoAlteracao } : null,
    responsavelDoLancamento: g.primeira.responsavel,
    alteracoes: g.versoes.slice(1).map(function (v) {
      return { quando: v.registradoEm, conta: v.usuario, nome: v.alteradoPor, categoria: v.categoria, motivo: v.motivoAlteracao, linhas: String(v.mudancas || '').split('\n').filter(String) };
    })
  };
  reg.bloqueio = R.bloqueioDeEdicao(reg) ||
    (pagamentos.indisponivel ? 'Edição bloqueada: não consegui conferir no controle se este manifesto já foi pago (' + pagamentos.indisponivel + ').' : null);
  return reg;
}

function lancLer_() {
  var linhas = repoLerLancamentos_();
  return { linhas: linhas, grupos: lancAgrupar_(linhas) };
}

/**
 * Onde cada pedido já apareceu: nos lançamentos da tela (inclusive o que saiu numa edição ou foi cancelado) e nas
 * outras linhas da ENTREGA & TONELADA 2 (o que foi digitado à mão).
 */
function lancHistoricoDe_(pedidos, grupos, entregas) {
  var quer = {}, lista = [];
  pedidos.forEach(function (p) { quer[p] = true; });
  Object.keys(grupos).forEach(function (n) {
    var g = grupos[n], atual = g.atual, cancelado = atual.situacao === 'Cancelado', presentes = {}, antes = {};
    lancItens_(atual).forEach(function (i) {
      presentes[i.pedido] = true;
      if (quer[i.pedido]) lista.push({ pedido: i.pedido, manifesto: atual.manifesto, data: isoParaBR(atual.data), motorista: atual.motorista, valor: cancelado ? null : i.valor, ordem: g.primeira._linha, saiu: cancelado, cancelado: cancelado });
    });
    g.versoes.slice(0, -1).forEach(function (v) {
      lancItens_(v).forEach(function (i) { if (quer[i.pedido] && !presentes[i.pedido]) antes[i.pedido] = v; });
    });
    Object.keys(antes).forEach(function (p) {
      lista.push({ pedido: Number(p), manifesto: atual.manifesto, data: isoParaBR(antes[p].data), valor: null, ordem: g.primeira._linha, saiu: true, cancelado: false });
    });
  });
  var vistos = {};
  entregas.filter(function (l) { return l._pedido; }).forEach(function (l) {
    var p = Number(l.pedido), chave = p + '|' + l.manifesto;
    // manifesto da tela já foi contado acima; o cancelado não deixa linhas, então o que houver com o número dele foi digitado
    var daTela = grupos[l.manifesto] && grupos[l.manifesto].atual.situacao !== 'Cancelado';
    if (!quer[p] || daTela || vistos[chave]) return;
    vistos[chave] = true;
    lista.push({ pedido: p, manifesto: l.manifesto, data: /^\d{4}-/.test(l.data) ? isoParaBR(l.data) : 'data não informada', motorista: l.motorista, valor: null, ordem: 0, saiu: false, cancelado: false });
  });
  return lista;
}

/** Os mais recentes primeiro. */
function lancRecentes_(lido, pagamentos, filtro, previo) {
  var nums = Object.keys(lido.grupos).sort(function (a, b) { return lido.grupos[b].atual._linha - lido.grupos[a].atual._linha; });
  var saida = [];
  for (var i = 0; i < nums.length && saida.length < CONFIG.LANCAMENTO.MAX_LISTA; i++) {
    // `previo` descarta pelo grupo cru, sem montar o registro (e a regra de edição) de manifestos que o filtro não quer
    if (previo && !previo(lido.grupos[nums[i]])) continue;
    var r = lancRegistro_(lido.grupos[nums[i]], pagamentos);
    if (!filtro || filtro(r)) saida.push(r);
  }
  return saida;
}

/** Marca os manifestos ativos que não têm mais nenhuma linha na planilha (apagados à mão). A gravação confere de novo. */
function lancMarcarSemLinhas_(registros, lida) {
  var presentes = {};
  lida.linhas.forEach(function (l) { if (l._pedido) presentes[l.manifesto] = true; });
  registros.forEach(function (r) { r.semLinhas = !r.cancelado && !presentes[r.numero]; });
  return registros;
}

/** Nomes aceitos em "Responsável": os da lista suspensa da coluna; sem ela, os já usados. */
function lancResponsaveis_(lida) {
  var pedidos = lida.linhas.filter(function (l) { return l._pedido; });
  var modelo = pedidos.length ? pedidos[pedidos.length - 1]._linha : CONFIG.PRIMEIRA_LINHA;
  var regra = lida.sheet.getRange(modelo, lida.mapa.responsavel).getDataValidation(), nomes = [];
  if (regra && String(regra.getCriteriaType()) === 'VALUE_IN_LIST') nomes = regra.getCriteriaValues()[0] || [];
  if (!nomes.length) nomes = pedidos.slice(-2000).map(function (l) { return l.responsavel; });
  return nomes.map(function (n) { return String(n).trim(); })
    .filter(function (n, i, l) { return n && l.indexOf(n) === i; })
    .sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });
}

/** Cadastro e manifestos recentes. A tela abre sem esperar por isto: chama em segundo plano e guarda no navegador. */
function lancDadosIniciais() {
  return api_('lancDadosIniciais', function () {
    lancExigirAba_();
    var lida = repoLerEntregas_();
    return {
      usuario: usuario_(), hoje: agoraTexto_('yyyy-MM-dd'), motoristas: lancMotoristas_(repoLerMotoristas_()),
      frota: progPlacasDaFrota_(), rotasFrota: progRotasDaFrota_(), responsaveis: lancResponsaveis_(lida),
      lancamentos: lancMarcarSemLinhas_(lancRecentes_(lancLer_(), lancPagamentos_()), lida), historicoPlanilha: true
    };
  });
}

/** Os manifestos de uma data de viagem, mesmo que já não estejam entre os recentes. */
function lancDaData(data) {
  return api_('lancDaData', function () {
    lancExigirAba_();
    var d = String(data || '');
    if (!/^20\d\d-\d\d-\d\d$/.test(d)) throw new Error('Data inválida.');
    return lancMarcarSemLinhas_(lancRecentes_(lancLer_(), lancPagamentosRapido_(), function (r) { return r.data === d; }, function (g) { return g.atual.data === d; }), repoManifestosComLinhas_());
  });
}

/**
 * Manifestos de uma data digitados direto na ENTREGA & TONELADA 2: têm linhas na aba e nenhum lançamento ativo desta
 * tela. Para editar ou excluir, lancAssumir. Número com gravação pendente fica de fora: as linhas dele podem ser da própria tela.
 */
function lancDaPlanilha(data) {
  return api_('lancDaPlanilha', function () {
    lancExigirAba_();
    var d = String(data || '');
    if (!/^20\d\d-\d\d-\d\d$/.test(d)) throw new Error('Data inválida.');
    var lido = lancLer_(), daTela = {}, por = {};
    Object.keys(lido.grupos).forEach(function (n) { if (lido.grupos[n].atual.situacao !== 'Cancelado') daTela[n] = true; });
    lido.linhas.forEach(function (l) { if (l.gravacao === 'Pendente') daTela[l.manifesto] = true; });
    repoLerEntregas_().linhas.forEach(function (l) {
      if (!l._pedido || l.data !== d || typeof l.manifesto !== 'number' || daTela[l.manifesto]) return;
      var m = por[l.manifesto] || (por[l.manifesto] = { numero: l.manifesto, data: d, motorista: '', responsavel: '', peso: 0, frete: 0, pedidos: [] });
      m.motorista = m.motorista || String(l.motorista);
      m.responsavel = m.responsavel || String(l.responsavel);
      if (typeof l.peso === 'number') m.peso = arredondar2(m.peso + l.peso);
      if (typeof l.valorPago === 'number') m.frete += l.valorPago;
      if (l.pedido !== '') m.pedidos.push(l.pedido);
    });
    return Object.keys(por).map(function (n) { return por[n]; });
  });
}

/**
 * As linhas digitadas à mão como um lançamento desta tela: os itens e os totais. Recusa o que a tela não saberia
 * regravar sem perder informação.
 * @return {{problema: string}} ou {{itens, linhas, data, responsavel, motorista, peso, soma, frete}}
 */
function lancDeLinhas_(numero, lida, motoristas) {
  var R = regrasLancamento_(), naPlanilha = entregasDoManifesto_(lida, numero), nao = function (t) {
    return { problema: 'Manifesto ' + R.milhar(numero) + ': ' + t + ' Altere direto na planilha, na aba ' + CONFIG.ABA_ENTREGAS + '.' };
  };
  if (!naPlanilha.length) return nao('não há linhas dele na planilha.');
  if (!entregasContiguas_(naPlanilha)) return nao('as linhas dele estão separadas.');
  var data = naPlanilha[0].data, digitos = new RegExp('^[1-9]\\d{' + (R.DIGITOS.pedido - 1) + '}$');
  if (!/^20\d\d-\d\d-\d\d$/.test(data) || naPlanilha.some(function (l) { return l.data !== data; })) return nao('as linhas dele não têm a mesma data.');
  if (naPlanilha.length > CONFIG.LANCAMENTO.MAX_PEDIDOS) return nao('tem pedidos demais.');
  if (naPlanilha.some(function (l) { return !digitos.test(String(l.pedido)); })) return nao('há linha sem um número de pedido válido.');
  if (naPlanilha.some(function (l) { return l.extra !== ''; })) return nao('há valor em Extra Manual, que a tela não regrava.');
  var numeroDe = function (v) { return typeof v === 'number' ? v : 0; };
  var primeiro = function (campo) { return naPlanilha.map(function (l) { return String(l[campo]); }).filter(String)[0] || ''; };
  var nome = primeiro('motorista'), alvo = normalizar(nome);
  var achado = motoristas.filter(function (m) { return normalizar(m.nome) === alvo; })[0] || motoristas.filter(function (m) { return ehNomeCurtoDe_(nome, m.nome); })[0];
  var motorista = achado ? { nome: achado.nome, placa: achado.placa, tipoVeiculo: achado.tipoVeiculo } : { nome: nome, placa: '', tipoVeiculo: '' };
  var itens = naPlanilha.map(function (l) {
    var peso = numeroDe(l.peso), custo = numeroDe(l.custo);
    var tipo = R.TIPOS.indexOf(l.tipo) >= 0 ? l.tipo : R.sugerirTipo(peso, motorista.tipoVeiculo === 'MOTO');
    // o que já está na planilha vale como liberado: não é barrado numa edição que não mexe no valor
    return { pedido: Number(l.pedido), peso: peso, tipo: tipo, custo: custo, valor: R.valorDoItem(tipo, peso, custo) || 0, conta: R.REGRAS.contaAcimaDoMaximo,
      obs: '', categoria: '', solicitante: '', repeticaoCategoria: '', repeticaoTexto: '', junto: 0, motivoPlanilha: String(l.motivo) };
  });
  var somar = function (lista, campo) { return arredondar2(lista.reduce(function (s, x) { return s + numeroDe(x[campo]); }, 0)); };
  var linhas = naPlanilha.map(function (l) {
    var linha = {};
    Object.keys(CONFIG.COLUNAS_ESCRITAS).forEach(function (c) { linha[c] = l[c]; });
    return linha;
  });
  return { itens: itens, linhas: linhas, data: data, responsavel: primeiro('responsavel'), motorista: motorista,
    peso: somar(itens, 'peso'), soma: somar(itens, 'valor'), frete: somar(naPlanilha, 'valorPago') };
}

/**
 * Passa um manifesto digitado direto na planilha a ser um lançamento desta tela, para poder editar e excluir.
 * A ENTREGA & TONELADA 2 não é tocada: só entra a primeira versão na APP_LANCAMENTOS, com as linhas como estão.
 */
function lancAssumir(numero) {
  return api_('lancAssumir', function () {
    lancExigirAba_();
    var usuario = lancExigirUsuario_(), n = Number(numero) || 0;
    return lancComTrava_(function () {
      var estado = lancReconciliar_(), grupo = estado.lido.grupos[n], pagamentos = lancPagamentos_();
      if (estado.pendentes[n]) return { ok: false, problemas: [lancMensagemPendente_(n)] };
      if (grupo && grupo.atual.situacao !== 'Cancelado') return { ok: true, registro: lancRegistro_(grupo, pagamentos) };
      if (grupo) return { ok: false, problemas: ['O manifesto ' + n + ' já foi excluído nesta tela e voltou a ser digitado. Altere direto na planilha.'] };
      var daFrota = repoProgramacaoPronta_() ? lancFrotaComManifesto_(n) : [];
      if (daFrota.length) return { ok: false, problemas: [lancMensagemFrota_(daFrota[0])] };
      var d = lancDeLinhas_(n, estado.entregas, lancMotoristas_(repoLerMotoristas_()));
      if (d.problema) return { ok: false, problemas: [d.problema] };
      var versao = {
        idEnvio: 'planilha-' + n, manifesto: n, versao: 1, situacao: 'Ativo', data: d.data, responsavel: d.responsavel,
        motorista: d.motorista.nome, placa: d.motorista.placa, tipoVeiculo: d.motorista.tipoVeiculo, pedidos: d.itens.length, peso: d.peso, soma: d.soma, frete: d.frete,
        motivoFrete: '', contaFrete: regrasLancamento_().REGRAS.contaAcimaDoMaximo, registradoEm: agoraTexto_(), usuario: usuario, motivoAlteracao: '', mudancas: '',
        itens: d.itens, linhas: d.linhas, categoria: '', alteradoPor: ''
      };
      // pago ou em nota: nada é registrado, ele continua como está
      var cru = Object.assign({ _linha: 0 }, versao, { itens: JSON.stringify(d.itens) });
      var bloqueio = lancRegistro_({ versoes: [cru], primeira: cru, atual: cru }, pagamentos).bloqueio;
      if (bloqueio) return { ok: false, problemas: [bloqueio] };
      lancGravarVersao_(versao, function () {});
      registrarLog_('MANIFESTO DA PLANILHA', usuario, JSON.stringify({ manifesto: n, frete: d.frete, pedidos: d.itens.length }));
      return { ok: true, registro: lancRegistro_(lancLer_().grupos[n], pagamentos) };
    });
  });
}

/** O que alguém escreveu à mão na coluna Motivo continua na linha do pedido quando a tela a regrava. */
function lancManterMotivos_(avaliados, anterior) {
  (anterior ? anterior.itens : []).forEach(function (antigo) {
    if (antigo.motivoPlanilha === undefined) return;
    var a = avaliados.filter(function (x) { return x.item.pedido === antigo.pedido && x.item.motivoPlanilha === undefined; })[0];
    if (a) a.item.motivoPlanilha = antigo.motivoPlanilha;
  });
}

/** Entregas da frota ativas na Programação com este número de manifesto (elas não vão para Editar lançado). */
function lancFrotaComManifesto_(numero, linhas) {
  return progFrotaAtiva_(linhas || repoLerProgramacao_()).filter(function (l) { return l.manifesto === numero; })
    .map(function (l) { return { manifesto: l.manifesto, data: l.data, placa: l.placa }; });
}

/** "O manifesto 175.700 já é da entrega da frota JHV-9H16 de 05/12/2026 …" */
function lancMensagemFrota_(f) {
  var dia = isoParaBR(f.data);
  return 'O manifesto ' + regrasLancamento_().milhar(f.manifesto) + ' já é da entrega da frota ' + (f.placa || 'sem placa') + ' de ' + dia +
    '. Se este manifesto é de outro número, toque em Corrigir. Se o número daquela entrega está errado, corrija ou exclua a entrega na Programação de ' + dia + '.';
}

/** Busca, em Editar lançado, o número de manifesto entre as entregas da frota de qualquer data. */
function lancBuscarFrota(texto) {
  return api_('lancBuscarFrota', function () {
    lancExigirAba_();
    var n = Number(String(texto || '').replace(/\D/g, '').slice(0, 14));
    if (!n || !repoProgramacaoPronta_()) return [];
    return lancFrotaComManifesto_(n);
  });
}

/** Busca para editar um manifesto que não está entre os recentes: número, pedido, motorista ou placa. */
function lancBuscar(texto) {
  return api_('lancBuscar', function () {
    lancExigirAba_();
    var q = String(texto || '').trim().toLowerCase().slice(0, 80);
    if (q.length < 3) return [];
    return lancMarcarSemLinhas_(lancRecentes_(lancLer_(), lancPagamentosRapido_(), function (r) {
      return [r.numero, r.motorista.nome, r.motorista.placa].concat(r.itens.map(function (i) { return i.pedido; })).join(' ').toLowerCase().indexOf(q) >= 0;
    }), repoManifestosComLinhas_());
  });
}

/**
 * Envios anteriores dos pedidos digitados e se o número do manifesto já existe. Só escreve para resolver um envio
 * deste número que ficou "Pendente".
 */
function lancHistorico(pedidos, manifesto) {
  return api_('lancHistorico', function () {
    lancExigirAba_();
    var lista = (Array.isArray(pedidos) ? pedidos : []).map(Number).filter(function (n) { return n > 0; }).slice(0, CONFIG.LANCAMENTO.MAX_PEDIDOS);
    var lido = lancLer_(), n = Number(manifesto) || 0;
    // envio deste número gravando agora, ou que caiu antes de confirmar: sem resolver, as linhas dele pareceriam digitadas à mão
    if (lido.linhas.some(function (l) { return l.manifesto === n && l.gravacao === 'Pendente'; })) lido = lancComTrava_(function () { return lancReconciliar_().lido; });
    var entregas = repoLerEntregas_();
    var naTela = !!lido.grupos[n];
    return {
      pedidos: lista, historico: lista.length ? lancHistoricoDe_(lista, lido.grupos, entregas.linhas) : [], manifesto: n,
      noApp: naTela, naPlanilha: !naTela && !!entregasDoManifesto_(entregas, n).length, historicoPlanilha: true
    };
  });
}

// ── gravação ────────────────────────────────────────────────────────────────

function lancAdicionarMotorista(bruto) {
  return api_('lancAdicionarMotorista', function () {
    lancExigirAba_();
    var usuario = lancExigirUsuario_(), R = regrasLancamento_(), b = bruto || {};
    var m = { nome: String(b.nome || '').trim().replace(/\s+/g, ' ').slice(0, 80), placa: String(b.placa || '').slice(0, 10), tipoVeiculo: String(b.tipoVeiculo || '') };
    return lancComTrava_(function () {
      var linhas = repoLerMotoristas_(), cadastro = lancMotoristas_(linhas), placa = R.normalizarPlaca(m.placa);
      // repetir o mesmo envio (falha de rede depois de gravar) devolve o que já está lá
      var igual = cadastro.filter(function (x) { return x.nome === m.nome && x.placa === placa && x.tipoVeiculo === m.tipoVeiculo; })[0];
      if (igual) return { ok: true, motorista: igual, motoristas: cadastro };
      var problemas = R.validarMotorista(m, cadastro);
      if (problemas.length) return { ok: false, problemas: problemas.map(function (p) { return p.texto; }) };
      repoAnexarMotoristas_([{ nome: textoSeguro(m.nome, 80), placa: placa, tipoVeiculo: m.tipoVeiculo, capacidade: '', ativo: 'Sim', nomeCadastro: '', origem: 'Lançar frete · ' + usuario + ' · ' + agoraTexto_() }]);
      registrarLog_('MOTORISTA NOVO', usuario, JSON.stringify({ nome: m.nome, placa: placa, tipo: m.tipoVeiculo }));
      return { ok: true, motorista: { nome: m.nome, placa: placa, tipoVeiculo: m.tipoVeiculo, capacidade: null }, motoristas: lancMotoristas_(repoLerMotoristas_()) };
    });
  });
}

/** Aceita da tela só o que o colaborador digita, nos tipos e tamanhos esperados. */
function lancItensDigitados_(brutos) {
  var R = regrasLancamento_(), max = CONFIG.LANCAMENTO.MAX_PEDIDOS;
  if (!Array.isArray(brutos)) throw new Error('Lista de pedidos inválida.');
  if (brutos.length > max) throw new Error('Um manifesto aceita até ' + max + ' pedidos.');
  var texto = function (v) { return textoSeguro(v, 300); };
  var numero = function (v, teto) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= teto ? arredondar2(v) : null; };
  return brutos.map(function (b) {
    b = b || {};
    var pedido = Number(b.pedido);
    if (!new RegExp('^[1-9]\\d{' + (R.DIGITOS.pedido - 1) + '}$').test(String(pedido))) throw new Error('Número de pedido inválido: ' + texto(b.pedido) + '.');
    return {
      pedido: pedido, peso: numero(b.peso, 100000) || 0, tipo: R.TIPOS.indexOf(b.tipo) >= 0 ? b.tipo : '', custo: numero(b.custo, 1000000),
      obs: texto(b.obs), categoria: texto(b.categoria), solicitante: texto(b.solicitante),
      repeticaoCategoria: texto(b.repeticaoCategoria), repeticaoTexto: texto(b.repeticaoTexto), retirarErro: texto(b.retirarErro), junto: Number(b.junto) > 0 ? Number(b.junto) : 0
    };
  });
}

function lancIdEnvio_(v) {
  var id = String(v || '');
  if (!/^[\w-]{8,64}$/.test(id)) throw new Error('Envio sem identificação. Atualize a página.');
  return id;
}

/**
 * "Reenvio, 2ª viagem (anterior: manifesto 175.503, 28/11/2026, Arthur): Reentrega, cliente não estava no local".
 * Só contam como viagem os envios que continuam valendo: o que saiu numa edição ou foi excluído é citado, mas não conta.
 */
function lancTextoReenvio_(a) {
  var i = a.item, milhar = regrasLancamento_().milhar;
  var quando = function (x) { var p = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(x.data); return p ? p[3] + p[2] + p[1] : ''; };
  var maisRecente = function (lista) { return lista.slice().sort(function (x, y) { return quando(y).localeCompare(quando(x)) || y.manifesto - x.manifesto; })[0]; };
  var feitas = a.anteriores.filter(function (x) { return !x.saiu && !x.cancelado; });
  var viagens = feitas.map(function (x) { return x.manifesto; }).filter(function (m, k, l) { return l.indexOf(m) === k; }).length;
  var motivo = i.repeticaoCategoria + ', ' + i.repeticaoTexto;
  if (feitas.length) {
    var x = maisRecente(feitas);
    var anterior = x.nesteLancamento ? 'já está neste mesmo manifesto' : 'anterior: manifesto ' + milhar(x.manifesto) + ', ' + x.data + (x.motorista ? ', ' + x.motorista : '');
    return 'Reenvio, ' + (viagens + 1) + 'ª entrega (' + anterior + '): ' + motivo;
  }
  var y = maisRecente(a.anteriores);
  return 'Reenvio (' + (y.cancelado ? 'estava no manifesto ' + milhar(y.manifesto) + ', excluído' : 'saiu do manifesto ' + milhar(y.manifesto) + ' numa edição') + '): ' + motivo;
}

/** O que vai na coluna Motivo de cada pedido: o motivo do frete (na primeira linha) e as justificativas do pedido. */
function lancMotivoDaLinha_(a, motivoViagem) {
  var i = a.item, partes = [];
  if (i.motivoPlanilha) partes.push(i.motivoPlanilha);
  if (motivoViagem) partes.push('Frete: ' + motivoViagem);
  if (a.juntoCom) partes.push('Mesma entrega do pedido ' + regrasLancamento_().milhar(a.juntoCom) + ' (mesmo cliente e endereço)');
  if (a.trocaParaTonelada !== null) partes.push(regrasLancamento_().textoTrocaParaTonelada(a.trocaParaTonelada));
  if (a.pedeObs && i.obs) partes.push(i.obs + (a.acimaDoMaximo ? ' (' + i.categoria + ', solicitado por ' + i.solicitante + ')' : ''));
  if (a.repetido) partes.push(lancTextoReenvio_(a));
  return partes.join(' | ');
}

/** As linhas como vão para a ENTREGA & TONELADA 2. Responsável, Valor Pago (o frete da viagem) e alertas vão na primeira. */
function lancLinhasDaPlanilha_(r, motorista, data, responsavel, motivoViagem, entregas) {
  var naColuna = nomeNaColuna_(entregas, motorista.nome);
  // os alertas são da viagem: vão na primeira linha, depois das justificativas escritas
  var alertas = regrasLancamento_().textosDosAlertas(r.viagem, motorista.tipoVeiculo, r.peso, r.frete);
  return r.avaliados.map(function (a, n) {
    var linha = {
      responsavel: n ? '' : responsavel, data: data, pedido: a.item.pedido, peso: a.item.peso, custo: a.item.custo, tipo: a.item.tipo,
      manifesto: r.manifesto.numero, motorista: naColuna, valorPago: n ? '' : r.frete,
      motivo: textoSeguro([lancMotivoDaLinha_(a, n ? '' : motivoViagem)].concat(n ? [] : alertas).filter(String).join(' | '), 1000)
    };
    Object.keys(linha).forEach(function (c) { linha[c] = valorDaEntrega_(linha[c], c); });
    return linha;
  });
}

/**
 * Resolve o que ficou "Pendente" (a execução caiu entre escrever e confirmar) olhando a planilha: se as linhas
 * novas estão lá, vale "Gravado"; se a planilha continua como antes, "Falhou". Fora disso, fica pendente.
 * Chamada sempre sob a trava. @return {{lido, entregas, pendentes: {manifesto: true}}}
 */
function lancReconciliar_() {
  var lido = lancLer_(), entregas = repoLerEntregas_(), pendentes = {}, mudou = false;
  lido.linhas.filter(function (l) { return l.gravacao === 'Pendente'; }).forEach(function (p) {
    var naPlanilha = entregasDoManifesto_(entregas, p.manifesto);
    var depois = p.situacao === 'Cancelado' ? [] : lancJson_(p, 'linhas');
    var antes = lancEsperado_(lido.grupos[p.manifesto]);
    var resultado = entregasIguais_(naPlanilha, depois) ? 'Gravado' : entregasIguais_(naPlanilha, antes) ? 'Falhou' : '';
    if (!resultado) { pendentes[p.manifesto] = true; return; }
    repoMarcarGravacao_(p.idEnvio, resultado);
    mudou = true;
  });
  return { lido: mudou ? lancLer_() : lido, entregas: entregas, pendentes: pendentes };
}

/** O mesmo envio já foi gravado? (clique repetido ou falha de rede depois de gravar) */
function lancJaGravado_(lido, idEnvio, pagamentos) {
  var nums = Object.keys(lido.grupos);
  for (var i = 0; i < nums.length; i++) {
    if (lido.grupos[nums[i]].versoes.some(function (v) { return v.idEnvio === idEnvio; })) return { ok: true, repetido: true, registro: lancRegistro_(lido.grupos[nums[i]], pagamentos) };
  }
  return null;
}

function lancConflito_(anterior) {
  return { ok: false, conflito: true, registro: anterior, problemas: ['O manifesto ' + anterior.numero + ' foi alterado por ' + (anterior.usuario || 'outra pessoa') + ' em ' + anterior.registradoEm + '. Saia sem salvar e abra de novo.'] };
}

function lancMensagemPendente_(numero) {
  return 'Uma gravação anterior do manifesto ' + numero + ' ficou pela metade na ' + CONFIG.ABA_ENTREGAS + '. Confira as linhas dele na planilha antes de continuar.';
}

/** O nome veio da lista (quando há lista)? A conta pode ser compartilhada, então é o nome que diz quem fez. */
function lancNomeAceito_(nome, aceitos) { return !!nome && (!aceitos.length || aceitos.indexOf(nome) >= 0); }

/** Registra a versão como pendente, mexe na ENTREGA & TONELADA 2 e confirma. Se a planilha recusar, a versão vira "Falhou". */
function lancGravarVersao_(versao, escrever) {
  var itens = JSON.stringify(versao.itens), linhas = JSON.stringify(versao.linhas);
  if (itens.length > 45000 || linhas.length > 45000) throw new Error('As observações deste manifesto ficaram grandes demais para gravar. Encurte os textos.');
  repoGravarLancamento_(Object.assign({}, versao, { gravacao: 'Pendente', itens: itens, linhas: linhas }));
  try { escrever(); }
  catch (e) {
    // se a restauração também falhou, o pendente é resolvido (ou denunciado) na próxima gravação
    try {
      var lido = lancLer_(), agora = entregasDoManifesto_(repoLerEntregas_(), versao.manifesto);
      if (entregasIguais_(agora, lancEsperado_(lido.grupos[versao.manifesto]))) repoMarcarGravacao_(versao.idEnvio, 'Falhou');
    } catch (e2) { console.error('Falha ao marcar o envio: ' + e2); }
    throw e;
  }
  repoMarcarGravacao_(versao.idEnvio, 'Gravado');
}

/**
 * Tira do manifesto antigo os pedidos que vão para outro. Só confere: a gravação fica em `gravar`, para nada ser mexido
 * antes de o manifesto novo e todos os antigos passarem na conferência.
 * @return {{problemas: string[]}} ou {{gravar, espelhar, desfazer: function, numero: number, aviso: string}}
 */
function lancPrepararRetirada_(numero, saindo, ctx) {
  var R = regrasLancamento_(), grupo = ctx.lido.grupos[numero], nomes = saindo.map(function (s) { return R.milhar(s.pedido); }).join(', ');
  var recusa = function (t) { return { problemas: ['Manifesto antigo ' + R.milhar(numero) + ': ' + t] }; };
  if (ctx.pendentes[numero]) return recusa(lancMensagemPendente_(numero));
  var reg = lancRegistro_(grupo, ctx.pagamentos);
  if (reg.bloqueio) return recusa(reg.bloqueio + ' Escolha outro motivo ou remova o pedido ' + nomes + '.');
  var naPlanilha = entregasDoManifesto_(ctx.entregas, numero), esperado = lancEsperado_(grupo);
  if (!(entregasIguais_(naPlanilha, esperado) && entregasContiguas_(naPlanilha))) return recusa(naPlanilha.length ? mensagemAlteradoNaPlanilha_(numero) : mensagemApagadoNaPlanilha_(numero));
  var pedidos = saindo.map(function (s) { return s.pedido; });
  var motivo = textoSeguro((pedidos.length > 1 ? 'Pedidos ' + nomes + ' passaram' : 'Pedido ' + nomes + ' passou') + ' para o manifesto ' + R.milhar(ctx.destino) + ': ' +
    saindo.map(function (s) { return s.texto; }).join('; '), 300);
  var dosPedidos = reg.itens.map(function (i) { return i.pedido; });
  var r = R.retirarPedidos(reg, pedidos, { conta: ctx.usuario, hoje: agoraTexto_('yyyy-MM-dd'), motivo: motivo,
    historico: lancHistoricoDe_(dosPedidos, ctx.lido.grupos, ctx.entregas.linhas), juntos: progJuntos_(dosPedidos, progInfoPedidos_()) });
  if (!r) return recusa('o pedido ' + nomes + ' é o único dele. Exclua esse manifesto em Editar lançado.');
  var problemas = r.viagem.problemas.concat(r.errosEdicao, r.errosManifesto.filter(function (p) { return p.campo !== 'data' && p.campo !== 'manifesto'; }));
  if (problemas.length) return recusa(problemas.map(function (p) { return p.texto; }).join(' ') + ' Acerte esse manifesto em Editar lançado.');
  lancManterMotivos_(r.avaliados, reg);
  var motivoViagem = r.viagem.pedeMotivo ? r.motivoViagem : '';
  var linhas = lancLinhasDaPlanilha_(r, reg.motorista, reg.data, reg.responsavel, motivoViagem, ctx.entregas);
  return {
    numero: numero,
    aviso: 'Saiu do manifesto ' + R.milhar(numero) + ': pedido ' + nomes + '. Frete dele: de ' + R.moeda(reg.frete) + ' para ' + R.moeda(r.frete) + '.',
    gravar: function () {
      lancGravarVersao_({
        idEnvio: ctx.idEnvio + '-r' + numero, manifesto: numero, versao: reg.versao + 1, situacao: 'Ativo', data: reg.data, responsavel: reg.responsavel,
        motorista: reg.motorista.nome, placa: reg.motorista.placa, tipoVeiculo: reg.motorista.tipoVeiculo, pedidos: r.avaliados.length, peso: r.peso, soma: r.soma, frete: r.frete,
        motivoFrete: motivoViagem, contaFrete: r.contaViagem, registradoEm: agoraTexto_(), usuario: ctx.usuario, motivoAlteracao: motivo,
        mudancas: R.descreverMudancas(r.mudancas).join('\n'), itens: lancItensGravados_(r.avaliados), linhas: linhas, categoria: saindo[0].categoria, alteradoPor: ctx.quem
      }, function () { repoSubstituirEntregas_(numero, esperado, linhas); });
    },
    espelhar: function () {
      registrarLog_('FRETE ALTERADO', ctx.usuario, JSON.stringify({ manifesto: numero, frete: r.frete, pedidos: r.avaliados.length, para: ctx.destino }));
      return espelharViagem_(numero, ctx.usuario);
    },
    // a versão vira "Falhou": some do histórico e não conta como erro, porque nada chegou a mudar
    desfazer: function () {
      repoSubstituirEntregas_(numero, linhas, esperado);
      repoMarcarGravacao_(ctx.idEnvio + '-r' + numero, 'Falhou');
      espelharViagem_(numero, ctx.usuario);
    }
  };
}

/**
 * O manifesto novo não foi gravado: os antigos, já alterados, voltam como estavam, para o pedido não ficar fora dos dois.
 * Se as linhas do novo chegaram à planilha, nada é desfeito (o pedido contaria duas vezes).
 * @return o que dizer a quem salvou
 */
function lancDesfazerRetiradas_(aplicadas, destino, antesNoDestino, usuario) {
  if (!aplicadas.length) return '';
  var presos = [];
  try {
    if (!entregasIguais_(entregasDoManifesto_(repoLerEntregas_(), destino), antesNoDestino)) return '';
  } catch (e) { presos = aplicadas.map(function (x) { return x.numero; }); }
  if (!presos.length) aplicadas.slice().reverse().forEach(function (x) {
    try { x.desfazer(); }
    catch (e) { console.error('Falha ao devolver o manifesto ' + x.numero + ': ' + e); presos.push(x.numero); }
  });
  if (!presos.length) return ' Nada mudou: o manifesto antigo voltou como estava.';
  registrarLog_('RETIRADA SEM DESFAZER', usuario, JSON.stringify({ manifestos: presos, destino: destino }));
  return ' ATENÇÃO: o manifesto ' + presos.join(', ') + ' já está sem o pedido. Toque em "Tentar de novo" e não descarte.';
}

/** Os itens como ficam guardados na base do lançamento. */
function lancItensGravados_(avaliados) {
  return avaliados.map(function (a) {
    var i = a.item;
    return { pedido: i.pedido, peso: i.peso, tipo: i.tipo, custo: i.custo, valor: a.valor, conta: a.contaDoItem, obs: i.obs, categoria: i.categoria,
      solicitante: i.solicitante, repeticaoCategoria: i.repeticaoCategoria, repeticaoTexto: i.repeticaoTexto, junto: i.junto || 0,
      motivoPlanilha: i.motivoPlanilha };
  });
}

/**
 * Lança um manifesto novo ou grava a edição de um lançado.
 * @param {{idEnvio, numero, data, responsavel, motorista: {nome, placa}, itens, frete: number|null (null = o padrão), motivoViagem, motivoAlteracao, versaoBase}} envio
 */
function lancSalvar(envio) {
  return api_('lancSalvar', function () {
    lancExigirAba_();
    var usuario = lancExigirUsuario_(), R = regrasLancamento_(), e = envio || {};
    var idEnvio = lancIdEnvio_(e.idEnvio), numero = Number(e.numero) || 0, itens = lancItensDigitados_(e.itens), base = Number(e.versaoBase) || 0;
    return lancComTrava_(function () {
      var estado = lancReconciliar_(), lido = estado.lido;
      var pagamentos = base ? lancPagamentos_() : { porManifesto: {} };
      var repetido = lancJaGravado_(lido, idEnvio, pagamentos);
      if (repetido) return repetido;
      if (estado.pendentes[numero]) return { ok: false, problemas: [lancMensagemPendente_(numero)] };
      var grupo = lido.grupos[numero];
      // um manifesto novo pode reusar nada: o número de um cancelado continua ocupado
      var anterior = grupo ? lancRegistro_(grupo, pagamentos) : null;
      if (base && !anterior) return { ok: false, problemas: ['O manifesto ' + numero + ' não foi lançado por esta tela.'] };
      if (!base && anterior) return { ok: false, problemas: ['O manifesto ' + numero + ' já foi lançado.'] };
      var daFrota = !base && repoProgramacaoPronta_() ? lancFrotaComManifesto_(numero) : [];
      if (daFrota.length) return { ok: false, problemas: [lancMensagemFrota_(daFrota[0])] };
      if (anterior && anterior.bloqueio) return { ok: false, registro: anterior, problemas: [anterior.bloqueio] };
      if (anterior && anterior.versao !== base) return lancConflito_(anterior);

      var naPlanilha = entregasDoManifesto_(estado.entregas, numero), esperado = lancEsperado_(grupo);
      if (!anterior && naPlanilha.length) {
        return { ok: false, problemas: ['O manifesto ' + numero + ' já está na ' + CONFIG.ABA_ENTREGAS + ' (linha ' + naPlanilha[0]._linha + '). Lançá-lo aqui contaria o frete duas vezes.'] };
      }
      if (anterior && !(entregasIguais_(naPlanilha, esperado) && entregasContiguas_(naPlanilha))) {
        return { ok: false, registro: anterior, problemas: [naPlanilha.length ? mensagemAlteradoNaPlanilha_(numero) : mensagemApagadoNaPlanilha_(numero)] };
      }

      var responsavel = String(e.responsavel || '').trim().slice(0, 80);
      var aceitos = lancResponsaveis_(estado.entregas);
      if (!lancNomeAceito_(responsavel, aceitos)) return { ok: false, problemas: ['Escolha o responsável na lista.'] };
      var alteradoPor = anterior ? String(e.alteradoPor || '').trim().slice(0, 80) : '';
      if (anterior && !lancNomeAceito_(alteradoPor, aceitos)) return { ok: false, problemas: ['Escolha quem está alterando.'] };

      // o motorista e o tipo de veículo vêm do cadastro; numa edição sem troca, vale o que foi gravado
      var pedidoM = e.motorista || {};
      var mesmo = function (m) { return m.nome === pedidoM.nome && m.placa === pedidoM.placa; };
      var motorista = anterior && mesmo(anterior.motorista) ? anterior.motorista : lancMotoristas_(repoLerMotoristas_()).filter(mesmo)[0];
      if (!motorista) return { ok: false, problemas: ['O motorista escolhido não está no cadastro. Atualize a página.'] };

      var usadoEm = ehProvisorio_(motorista.nome) ? lancFicticioEmUso_(lido.grupos, motorista.placa, String(e.data || ''), numero) : 0;
      if (usadoEm) return { ok: false, problemas: [motorista.placa + ' já está no manifesto ' + usadoEm + ' nesta data. Troque o motorista dele ou escolha outro código.'] };

      var historico = lancHistoricoDe_(itens.map(function (i) { return i.pedido; }), lido.grupos, estado.entregas.linhas);
      var r = R.avaliarLancamento({
        numero: numero, data: String(e.data || ''), motorista: motorista, itens: itens,
        frete: e.frete === null || e.frete === undefined ? undefined : (typeof e.frete === 'number' && isFinite(e.frete) ? arredondar2(e.frete) : null),
        motivoViagem: textoSeguro(e.motivoViagem, 300), motivoAlteracao: textoSeguro(e.motivoAlteracao, 300)
      }, { conta: usuario, hoje: agoraTexto_('yyyy-MM-dd'), anterior: anterior, historico: historico, numerosUsados: Object.keys(lido.grupos).map(Number),
        juntos: progJuntos_(itens.map(function (i) { return i.pedido; }), progInfoPedidos_()) });

      var problemas = r.errosManifesto.concat(r.viagem.problemas, r.errosEdicao);
      // trocar só o responsável também é uma alteração
      if (anterior && responsavel !== anterior.responsavel && R.explicacaoValida(e.motivoAlteracao, 'simples')) problemas = problemas.filter(function (p) { return p.texto !== 'Nada foi alterado neste manifesto.'; });
      if (problemas.length) return { ok: false, problemas: problemas.map(function (p) { return p.texto; }), historico: historico };

      var categoria = '';
      if (anterior) {
        if (R.soTrocaDeProvisorio(anterior, r, motorista, responsavel)) categoria = OCORRENCIA_TROCA;
        else if (R.problemaDoTipoDeErro(e.categoriaErro).length) return { ok: false, problemas: [R.problemaDoTipoDeErro(e.categoriaErro)[0].texto] };
        else categoria = String(e.categoriaErro);
      }

      // pedidos marcados como "removido do manifesto antigo"
      var saindo = {};
      r.avaliados.forEach(function (a) {
        var i = a.item;
        if (a.original || !a.retirarDe || i.repeticaoCategoria !== R.MOTIVO_RETIRADA) return;
        var tipoErro = R.problemaDoTipoDeErro(i.retirarErro);
        (saindo[a.retirarDe] = saindo[a.retirarDe] || []).push({ pedido: i.pedido, texto: i.repeticaoTexto, categoria: tipoErro.length ? '' : i.retirarErro });
        // o texto do reenvio passa a dizer que o pedido saiu de lá
        a.anteriores.forEach(function (x) { if (x.manifesto === a.retirarDe) { x.saiu = true; x.valor = null; } });
      });
      var retiradas = Object.keys(saindo).map(Number).map(function (n) {
        if (saindo[n].some(function (s) { return !s.categoria; })) return { problemas: ['Escolha o que aconteceu no manifesto antigo.'] };
        return lancPrepararRetirada_(n, saindo[n], { lido: lido, pendentes: estado.pendentes, entregas: estado.entregas, pagamentos: lancPagamentos_(),
          usuario: usuario, quem: alteradoPor || responsavel, destino: numero, idEnvio: idEnvio });
      });
      var recusadas = retiradas.filter(function (x) { return x.problemas; });
      if (recusadas.length) return { ok: false, problemas: recusadas.reduce(function (l, x) { return l.concat(x.problemas); }, []) };

      lancManterMotivos_(r.avaliados, anterior);
      var motivoViagem = r.viagem.pedeMotivo ? r.motivoViagem : '';
      var linhas = lancLinhasDaPlanilha_(r, motorista, String(e.data), responsavel, motivoViagem, estado.entregas);
      var aplicadas = [], avisosDaRetirada = [];
      try {
        retiradas.forEach(function (x) { x.gravar(); aplicadas.push(x); avisosDaRetirada = avisosDaRetirada.concat(x.aviso, x.espelhar()); });
        lancGravarVersao_({
          idEnvio: idEnvio, manifesto: r.manifesto.numero, versao: anterior ? anterior.versao + 1 : 1, situacao: 'Ativo', data: String(e.data), responsavel: responsavel,
          motorista: motorista.nome, placa: motorista.placa, tipoVeiculo: motorista.tipoVeiculo, pedidos: r.avaliados.length, peso: r.peso, soma: r.soma, frete: r.frete,
          motivoFrete: motivoViagem, contaFrete: r.contaViagem, registradoEm: agoraTexto_(), usuario: usuario,
          motivoAlteracao: anterior ? textoSeguro(e.motivoAlteracao, 300) : '', mudancas: anterior ? R.descreverMudancas(r.mudancas).join('\n') : '',
          itens: lancItensGravados_(r.avaliados),
          linhas: linhas, categoria: categoria, alteradoPor: alteradoPor
        }, function () {
          if (anterior) repoSubstituirEntregas_(numero, esperado, linhas);
          else repoIncluirEntregas_(linhas);
        });
      } catch (e) {
        var desfeito = lancDesfazerRetiradas_(aplicadas, numero, esperado, usuario);
        if (desfeito) throw new Error((e && e.message || e) + desfeito);
        throw e;
      }
      // a fila acompanha quem fica com a viagem: numa edição que troca o motorista ou a data, quem ficou sem ela volta,
      // e quem recebeu sai (num lançamento novo, só a saída)
      var trocou = !!anterior && (anterior.motorista.nome !== motorista.nome || anterior.motorista.placa !== motorista.placa || anterior.data !== String(e.data));
      if (trocou) filaDevolver_(usuario);
      if (!anterior || trocou) filaRoteirizar_(String(e.data), motorista, r.manifesto.numero, usuario);
      if (anterior || retiradas.length) registrarOcorrencias_(usuario);
      // numa edição, rota e observação são mudadas na própria Programação
      if (!anterior) progComplementarLancamento_(r.manifesto.numero, e.programacao, usuario);
      var avisos = avisosDaRetirada.concat(espelharViagem_(r.manifesto.numero, usuario));
      if (!anterior) avisos = avisos.concat(viagensMarcarGeradas_(e.viagem, motorista.placa, r.avaliados.map(function (a) { return a.item.pedido; }), usuario));
      registrarLog_(anterior ? 'FRETE ALTERADO' : 'FRETE LANÇADO', usuario, JSON.stringify({ manifesto: numero, frete: r.frete, pedidos: r.avaliados.length }));
      var depois = lancLer_().grupos;
      return { ok: true, registro: lancRegistro_(depois[numero], pagamentos), avisos: avisos,
        outros: Object.keys(saindo).map(function (n) { return lancRegistro_(depois[n], lancPagamentos_()); }) };
    });
  });
}

/** Cancela: as linhas saem da ENTREGA & TONELADA 2 (para não contarem como frete) e ficam no histórico. */
function lancCancelar(envio) {
  return api_('lancCancelar', function () {
    lancExigirAba_();
    var usuario = lancExigirUsuario_(), R = regrasLancamento_(), e = envio || {};
    var idEnvio = lancIdEnvio_(e.idEnvio), numero = Number(e.numero) || 0, motivo = textoSeguro(e.motivo, 300);
    return lancComTrava_(function () {
      var estado = lancReconciliar_(), lido = estado.lido, pagamentos = lancPagamentos_();
      var repetido = lancJaGravado_(lido, idEnvio, pagamentos);
      if (repetido) return repetido;
      if (estado.pendentes[numero]) return { ok: false, problemas: [lancMensagemPendente_(numero)] };
      var grupo = lido.grupos[numero];
      if (!grupo) return { ok: false, problemas: ['O manifesto ' + numero + ' não foi lançado por esta tela.'] };
      var reg = lancRegistro_(grupo, pagamentos);
      var problemas = reg.bloqueio ? [{ texto: reg.bloqueio }] : R.validarCancelamento(reg, motivo).concat(R.problemaDoTipoDeErro(e.categoriaErro));
      if (problemas.length) return { ok: false, registro: reg, problemas: problemas.map(function (p) { return p.texto; }) };
      if (reg.versao !== Number(e.versaoBase)) return lancConflito_(reg);
      var quem = String(e.alteradoPor || '').trim().slice(0, 80);
      if (!lancNomeAceito_(quem, lancResponsaveis_(estado.entregas))) return { ok: false, registro: reg, problemas: ['Escolha quem está excluindo.'] };
      var esperado = lancEsperado_(grupo), naPlanilha = entregasDoManifesto_(estado.entregas, numero);
      // todas as linhas apagadas à mão: não há o que tirar da planilha, só registrar. Sobrando qualquer uma, continua bloqueado.
      var jaApagadas = !naPlanilha.length;
      if (jaApagadas) {
        var outra = entregaRenumerada_(estado.entregas, esperado);
        if (outra) return { ok: false, registro: reg, problemas: ['O pedido ' + outra.pedido + ' do manifesto ' + numero + ' continua na ' + CONFIG.ABA_ENTREGAS + ' (linha ' + outra._linha + ', manifesto ' + (outra.manifesto || 'em branco') + '). Parece que só o número foi trocado: confira na planilha antes de excluir.'] };
      } else if (!(entregasIguais_(naPlanilha, esperado) && entregasContiguas_(naPlanilha))) {
        return { ok: false, registro: reg, problemas: [mensagemAlteradoNaPlanilha_(numero)] };
      }
      var atual = grupo.atual;
      lancGravarVersao_({
        idEnvio: idEnvio, manifesto: numero, versao: reg.versao + 1, situacao: 'Cancelado', data: reg.data, responsavel: reg.responsavel, motorista: atual.motorista, placa: atual.placa,
        tipoVeiculo: atual.tipoVeiculo, pedidos: reg.itens.length, peso: atual.peso, soma: reg.soma, frete: 0, motivoFrete: '', contaFrete: usuario,
        registradoEm: agoraTexto_(), usuario: usuario, motivoAlteracao: motivo,
        mudancas: 'Manifesto excluído. ' + (jaApagadas ? 'As linhas já tinham sido apagadas direto na ' + CONFIG.ABA_ENTREGAS + '. ' : '') + 'Frete: de ' + R.moeda(reg.frete) + ' para ' + R.moeda(0) + '.', itens: reg.itens,
        linhas: esperado,   // a cópia do que saiu da planilha
        categoria: String(e.categoriaErro), alteradoPor: quem
      }, function () {
        if (!jaApagadas) { repoSubstituirEntregas_(numero, esperado, []); return; }
        // confere de novo na hora de confirmar: alguém pode ter desfeito a exclusão na planilha
        if (entregasDoManifesto_(repoLerEntregas_(), numero).length) throw new Error('As linhas do manifesto ' + numero + ' voltaram à planilha. Nada foi gravado.');
      });
      filaDevolver_(usuario);
      registrarOcorrencias_(usuario);
      var avisos = espelharViagem_(numero, usuario);
      registrarLog_('FRETE CANCELADO', usuario, JSON.stringify({ manifesto: numero, freteAnterior: reg.frete }));
      return { ok: true, registro: lancRegistro_(lancLer_().grupos[numero], pagamentos), avisos: avisos };
    });
  });
}
