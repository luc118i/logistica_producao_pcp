/**
 * Fila de chegada do "Lançar frete": a ordem em que os motoristas chegaram em cada data de roteirização.
 * Fica na aba APP_FILA_CHEGADA, igual para todos. O motorista sai da fila quando o frete dele é salvo;
 * se chegar de novo na mesma data, ganha uma linha nova no fim. Nenhuma linha é apagada.
 */

var FILA_NA_FILA = 'Na fila', FILA_ROTEIRIZADO = 'Roteirizado', FILA_RETIRADO = 'Retirado';

function filaExigirAba_() {
  if (!repoFilaPronto_()) throw new Error('A aba ' + CONFIG.ABA_FILA + ' ainda não existe. Rode a função "setup" no editor do Apps Script.');
}

/** Datas aceitas: qualquer uma passada e até DIAS_A_FRENTE depois de hoje. */
function filaData_(data) {
  var d = String(data || ''), R = regrasLancamento_();
  if (!/^20\d\d-\d\d-\d\d$/.test(d) || d > R.dataLimite(agoraTexto_('yyyy-MM-dd'))) throw new Error('Data de roteirização inválida.');
  return d;
}

/** Linhas de uma data, na ordem da fila. */
function filaDaData_(data) {
  return repoLerFila_().filter(function (l) { return l.data === data; })
    .sort(function (a, b) { return a.ordem - b.ordem || a._linha - b._linha; });
}

/** O que a tela mostra de uma data. `lidas`: as linhas que acabaram de ser lidas e alteradas, para não ler a aba de novo. */
function filaResposta_(data, lidas) {
  var linhas = lidas ? lidas.slice().sort(function (a, b) { return a.ordem - b.ordem; }) : filaDaData_(data);
  var item = function (l) {
    return { id: l.id, nome: l.motorista, placa: l.placa, tipoVeiculo: l.tipoVeiculo, chegada: l.chegada, marcadoPor: l.marcadoPor, manifesto: l.manifesto || null };
  };
  var com = function (situacao) { return linhas.filter(function (l) { return l.situacao === situacao; }).map(item); };
  return { ok: true, data: data, naFila: com(FILA_NA_FILA), roteirizados: com(FILA_ROTEIRIZADO) };
}

function filaMesmo_(linha, m) { return linha.motorista === m.nome && linha.placa === m.placa; }

function lancFila(data) {
  return api_('lancFila', function () {
    filaExigirAba_();
    return filaResposta_(filaData_(data));
  });
}

/** Marca a chegada: entra no fim da fila. Marcar quem já está na fila não muda nada (reenvio seguro). */
function lancFilaMarcar(data, motorista) {
  return api_('lancFilaMarcar', function () {
    filaExigirAba_();
    var usuario = lancExigirUsuario_(), d = filaData_(data), pedido = motorista || {};
    return lancComTrava_(function () {
      var m = lancMotoristas_(repoLerMotoristas_()).filter(function (x) { return x.nome === pedido.nome && x.placa === pedido.placa; })[0];
      // carro da frota da casa: não está no cadastro de motoristas, e sim na lista de placas da CONFIG
      if (!m && pedido.nome === CONFIG.LANCAMENTO.NOME_FROTA && progPlacasDaFrota_().indexOf(String(pedido.placa)) >= 0) m = { nome: pedido.nome, placa: String(pedido.placa), tipoVeiculo: '' };
      if (!m) throw new Error('O motorista escolhido não está no cadastro. Atualize a página.');
      if (ehProvisorio_(m.nome)) throw new Error(m.nome + ' não entra na fila de chegada: use o botão próprio para roteirizar.');
      var linhas = filaDaData_(d);
      if (!linhas.some(function (l) { return l.situacao === FILA_NA_FILA && filaMesmo_(l, m); })) {
        var agora = agoraTexto_();
        var nova = {
          id: Utilities.getUuid(), data: d, ordem: linhas.reduce(function (maior, l) { return Math.max(maior, l.ordem || 0); }, 0) + 1,
          motorista: m.nome, placa: m.placa, tipoVeiculo: m.tipoVeiculo, situacao: FILA_NA_FILA, manifesto: '',
          chegada: agora, marcadoPor: usuario, atualizadoEm: agora, atualizadoPor: usuario
        };
        repoAnexarFila_(nova);
        linhas.push(nova);
      }
      return filaResposta_(d, linhas);
    });
  });
}

/** Sobe (-1) ou desce (1) uma posição, trocando de lugar com o vizinho que está na fila. */
function lancFilaMover(data, id, passo) {
  return api_('lancFilaMover', function () {
    filaExigirAba_();
    var usuario = lancExigirUsuario_(), d = filaData_(data), p = Number(passo) < 0 ? -1 : 1;
    return lancComTrava_(function () {
      var linhas = filaDaData_(d), espera = linhas.filter(function (l) { return l.situacao === FILA_NA_FILA; });
      var i = espera.map(function (l) { return l.id; }).indexOf(String(id));
      if (i < 0) throw new Error('Este motorista não está mais na fila. A lista foi atualizada.');
      var outro = espera[i + p];
      if (outro) {
        var agora = agoraTexto_(), ordem = espera[i].ordem;
        Object.assign(espera[i], { ordem: outro.ordem, atualizadoEm: agora, atualizadoPor: usuario });
        Object.assign(outro, { ordem: ordem, atualizadoEm: agora, atualizadoPor: usuario });
        repoAtualizarFila_([espera[i], outro]);
      }
      return filaResposta_(d, linhas);
    });
  });
}

function lancFilaRetirar(data, id) {
  return api_('lancFilaRetirar', function () {
    filaExigirAba_();
    var usuario = lancExigirUsuario_(), d = filaData_(data);
    return lancComTrava_(function () {
      var linhas = filaDaData_(d), l = linhas.filter(function (x) { return x.id === String(id) && x.situacao === FILA_NA_FILA; })[0];
      if (l) {
        Object.assign(l, { situacao: FILA_RETIRADO, atualizadoEm: agoraTexto_(), atualizadoPor: usuario });
        repoAtualizarFila_([l]);
      }
      return filaResposta_(d, linhas);
    });
  });
}

/**
 * Quem está como "Roteirizado" num manifesto que foi excluído, ou que passou para outro motorista ou outra data,
 * volta a esperar na posição e com o horário de chegada que tinha. Se a pessoa tiver marcado outra chegada nesse
 * meio tempo, fica só a mais antiga. Olha o histórico inteiro, então também conserta o que tiver ficado para trás.
 * Chamar sob a trava. @return quantos voltaram
 */
function filaConciliar_(grupos, usuario) {
  if (!repoFilaPronto_()) return 0;
  var linhas = repoLerFila_(), mudadas = [], agora = agoraTexto_();
  var marcar = function (l, situacao) {
    Object.assign(l, { situacao: situacao, manifesto: '', atualizadoEm: agora, atualizadoPor: usuario });
    if (mudadas.indexOf(l) < 0) mudadas.push(l);
  };
  var voltaram = linhas.filter(function (l) {
    var g = l.situacao === FILA_ROTEIRIZADO ? grupos[l.manifesto] : null;
    if (!g) return false;
    var a = g.atual;
    return a.situacao === 'Cancelado' || a.data !== l.data || !filaMesmo_(l, { nome: a.motorista, placa: a.placa });
  });
  voltaram.forEach(function (l) {
    marcar(l, FILA_NA_FILA);
    var repetidas = linhas.filter(function (x) { return x.situacao === FILA_NA_FILA && x.data === l.data && filaMesmo_(x, { nome: l.motorista, placa: l.placa }); })
      .sort(function (a, b) { return a.ordem - b.ordem || a._linha - b._linha; });
    repetidas.slice(1).forEach(function (x) { marcar(x, FILA_RETIRADO); });
  });
  if (mudadas.length) repoAtualizarFila_(mudadas);
  return voltaram.length;
}

/** Entrega da frota excluída: o carro volta a esperar na fila, na posição e com a hora de chegada que tinha. */
function filaDevolverFrota_(entrega, usuario) {
  try {
    if (!repoFilaPronto_()) return;
    var nome = CONFIG.LANCAMENTO.NOME_FROTA;
    var l = repoLerFila_().filter(function (x) { return x.situacao === FILA_ROTEIRIZADO && x.manifesto === entrega.manifesto && x.motorista === nome && x.placa === entrega.placa; })[0];
    if (l) repoAtualizarFila_([Object.assign({}, l, { situacao: FILA_NA_FILA, manifesto: '', atualizadoEm: agoraTexto_(), atualizadoPor: usuario })]);
  } catch (e) {
    registrarLog_('ERRO fila de chegada', usuario, 'Não consegui devolver o carro da frota à fila: ' + (e && e.message || e));
  }
}

/** Depois de excluir ou editar: uma falha na fila não desfaz o que já foi gravado (a próxima vez conserta). */
function filaDevolver_(usuario) {
  try { filaConciliar_(lancLer_().grupos, usuario); }
  catch (e) { registrarLog_('ERRO fila de chegada', usuario, 'Não consegui devolver o motorista à fila: ' + (e && e.message || e)); }
}

/**
 * Chamada por lancSalvar, já sob trava, depois de gravar quem ficou com a viagem: ele sai da fila.
 * Uma falha aqui não desfaz nem recusa o frete que já está gravado; fica no LOG_APP.
 */
function filaRoteirizar_(data, motorista, manifesto, usuario) {
  try {
    if (!repoFilaPronto_()) return;
    var l = filaDaData_(data).filter(function (x) { return x.situacao === FILA_NA_FILA && filaMesmo_(x, motorista); })[0];
    if (l) repoAtualizarFila_([Object.assign({}, l, { situacao: FILA_ROTEIRIZADO, manifesto: manifesto, atualizadoEm: agoraTexto_(), atualizadoPor: usuario })]);
  } catch (e) {
    registrarLog_('ERRO fila de chegada', usuario, 'Manifesto ' + manifesto + ' salvo, mas o motorista não saiu da fila: ' + (e && e.message || e));
  }
}
