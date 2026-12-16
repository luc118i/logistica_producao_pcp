/**
 * Quadro de andamento dos pedidos de um dia (Viagens): falta jogar na separação → em separação → aguardando conferência
 * → pronto para gerar → gerado (com veículo). O que o sistema de ligação informa anda sozinho; o resto é movido à mão,
 * por qualquer conta da empresa. A etapa movida à mão fica na aba APP_ANDAMENTO e vale mais que a do bot.
 * A Cronograma de viagens não é escrita aqui: o veículo continua indo por lancViagensPlaca (só a Logística).
 */

/** O pedido pelo número; sem número, pela linha, peso e destino. */
function quadroChave_(l) {
  var n = String(l.pedido || '').replace(/[.\s]/g, '');
  return n ? 'n' + n : 's' + l.linha + ':' + l.peso + ':' + l.local;
}

/** {chave: {etapa, em, por, _linha}} das etapas movidas à mão numa data. */
function quadroMovidos_(data) {
  var por = {};
  if (!planilha_().getSheetByName(CONFIG.VIAGENS.ABA_ANDAMENTO)) return por;
  lerAba_(CONFIG.VIAGENS.ABA_ANDAMENTO, CAMPOS_ANDAMENTO).objetos.forEach(function (o) {
    if (o.data === data && o.chave) por[o.chave] = o;
  });
  return por;
}

function quadroTrocarChave_(data, de, para) {
  var m = quadroMovidos_(data)[de];
  if (!m) return;
  var aba = lerAba_(CONFIG.VIAGENS.ABA_ANDAMENTO, CAMPOS_ANDAMENTO);
  aba.sheet.getRange(m._linha, aba.mapa.chave).setValue(para);
}

/** A etapa que a situação devolvida pela separação indica. Sem confirmação ou fora da tela: ainda falta jogar. */
function quadroEtapaDoBot_(situacao) {
  return ['na tela', 'liberado', 'na separação', 'conferir no Santri'].indexOf(situacao) >= 0 ? 'separacao' : 'falta';
}

function lancViagensQuadro(data) {
  return api_('lancViagensQuadro', function () {
    var usuario = lancExigirUsuario_(), dia = viagensDataValida_(data);
    if (!dia) throw new Error('Data inválida.');
    var lido = viagensParaConsulta_();
    if (lido.problema) return { ok: false, problemas: [lido.problema] };
    var movidos = quadroMovidos_(dia), bot = {}, avisoDoBot = '', desligado = !propriedade_('PEDIDOS_PLANILHA_ID');
    if (!desligado) {
      try {
        var s = repoLerSeparacao_(dia);
        s.envios.forEach(function (e) { bot[String(e.pedido)] = 'enviado'; });
        s.situacoes.forEach(function (x) { if (bot[String(x.pedido)]) bot[String(x.pedido)] = String(x.situacao); });
      } catch (e) { avisoDoBot = 'Não consegui ler a situação da separação agora.'; }
    }
    var cartoes = lido.linhas.filter(function (l) { return l.data === dia; }).map(function (l) {
      var n = l.pedido.replace(/[.\s]/g, ''), m = movidos[quadroChave_(l)], situacao = bot[n] || '';
      return { linha: l.linha, pedido: n, local: l.local, peso: l.peso, placa: l.placa, situacao: situacao,
        etapa: l.placa ? 'gerado' : m ? m.etapa : quadroEtapaDoBot_(situacao), por: m && !l.placa ? m.por : '', em: m && !l.placa ? m.atualizadoEm : '' };
    });
    var editor = viagensPodeEditar_(usuario);
    return { ok: true, data: dia, hoje: agoraTexto_('yyyy-MM-dd'), cartoes: cartoes, avisoDoBot: avisoDoBot, separacaoLigada: !desligado,
      veiculos: editor ? viagensListaDeVeiculos_() : [] };
  });
}

/** Move cartões de etapa. @param envio {data, etapa, cartoes: [{linha, pedido, peso, local}]} */
function lancViagensEtapa(envio) {
  return api_('lancViagensEtapa', function () {
    var usuario = lancExigirUsuario_(), e = envio || {}, data = viagensDataValida_(e.data), etapa = String(e.etapa || '');
    var marcados = Array.isArray(e.cartoes) ? e.cartoes.slice(0, CONFIG.PROGRAMACAO.MAX_ENTREGAS) : [];
    if (!data || CONFIG.VIAGENS.ETAPAS.indexOf(etapa) < 0) throw new Error('Dados inválidos.');
    if (!marcados.length) return { ok: false, problemas: ['Marque pelo menos um pedido.'] };
    return lancComTrava_(function () {
      var linhas = {};
      viagensTodas_(viagensAbrir_()).forEach(function (l) { linhas[l.linha] = l; });
      var atuais = marcados.map(function (m) {
        var l = linhas[Number(m && m.linha)];
        return l && l.data === data && !l.placa && quadroChave_(l) === quadroChave_(m) ? l : null;
      });
      if (atuais.indexOf(null) >= 0) return { ok: false, problemas: ['A planilha mudou. Nada foi movido: atualize o quadro e tente de novo.'] };
      var nome = CONFIG.VIAGENS.ABA_ANDAMENTO;
      if (!planilha_().getSheetByName(nome)) criarAba_(nome, CAMPOS_ANDAMENTO, true);
      var aba = lerAba_(nome, CAMPOS_ANDAMENTO), movidos = quadroMovidos_(data), novos = [], agora = agoraTexto_('dd/MM HH:mm');
      var formatos = formatosDaLinha_(CAMPOS_ANDAMENTO, aba.mapa, aba.largura);
      atuais.forEach(function (l) {
        var chave = quadroChave_(l), o = { data: data, chave: chave, etapa: etapa, atualizadoEm: agora, por: usuario };
        var linha = linhaDeObjeto_(o, CAMPOS_ANDAMENTO, aba.mapa, aba.largura);
        if (!movidos[chave]) { novos.push(linha); return; }
        var cel = aba.sheet.getRange(movidos[chave]._linha, 1, 1, aba.largura);
        cel.setNumberFormats([formatos]);
        cel.setValues([linha]);
      });
      anexarLinhas_(aba.sheet, novos, formatos);
      SpreadsheetApp.flush();
      return { ok: true, movidos: atuais.length };
    });
  });
}
