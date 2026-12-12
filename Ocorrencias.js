/**
 * Base de erros: uma linha por exclusão ou alteração de manifesto (APP_OCORRENCIAS), uma por pedido que saiu ou foi
 * alterado (APP_EXCLUIDOS_ALTERADOS) e os totais por mês (APP_RESUMO_ERROS). Tudo sai do histórico (APP_LANCAMENTOS): o que faltar é completado, sem repetir.
 * A base só recebe linhas novas, então colunas de análise acrescentadas à direita são preservadas.
 * O resumo é reescrito inteiro pelo sistema.
 */

var OCORRENCIA_TROCA = 'Troca de fictício';

/** As ocorrências que o histórico contém, na ordem em que foram registradas. */
function ocorrenciasDoHistorico_(grupos) {
  var lista = [];
  Object.keys(grupos).forEach(function (n) {
    var g = grupos[n];
    g.versoes.forEach(function (v, i) {
      if (!i) return;
      var antes = g.versoes[i - 1], excluido = v.situacao === 'Cancelado';
      var tipo = v.categoria === OCORRENCIA_TROCA ? OCORRENCIA_TROCA : excluido ? 'Exclusão' : 'Alteração';   // fictício que virou frota também é só troca
      var motorista = function (x) { return ehProvisorio_(x.motorista) ? x.motorista + ' ' + x.placa : x.motorista; };
      lista.push({
        _ordem: v._linha, mes: String(v.registradoEm).slice(6, 10) + '-' + String(v.registradoEm).slice(3, 5), quando: v.registradoEm, tipo: tipo,
        categoria: tipo === OCORRENCIA_TROCA ? '' : v.categoria || 'Sem categoria', motivo: v.motivoAlteracao, manifesto: v.manifesto, dataViagem: v.data,
        motoristaAntes: motorista(antes), motoristaDepois: excluido ? (v.categoria === OCORRENCIA_TROCA ? 'Frota da casa' : '') : motorista(v),
        responsavel: g.primeira.responsavel, lancadoPor: g.primeira.usuario, lancadoEm: g.primeira.registradoEm, feitoPor: v.usuario,
        freteAntes: antes.frete || 0, freteDepois: v.frete || 0, diferenca: arredondar2((v.frete || 0) - (antes.frete || 0)),
        pedidos: lancItens_(antes).map(function (x) { return x.pedido; }).join(', '), mudancas: v.mudancas, idEnvio: v.idEnvio, alteradoPor: v.alteradoPor
      });
    });
  });
  return lista.sort(function (a, b) { return a._ordem - b._ordem; });
}

/**
 * Os pedidos que saíram de um manifesto (excluído, ou retirado numa edição) ou tiveram peso, tipo ou custo alterados,
 * com os dados que tinham antes. A chave (envio + pedido + ordem) impede repetir a linha.
 */
function pedidosForaDoHistorico_(grupos) {
  var R = regrasLancamento_(), lista = [];
  var retrato = function (v) {
    return { data: v.data, motorista: { nome: v.motorista, placa: v.placa, tipoVeiculo: v.tipoVeiculo }, itens: lancItens_(v), frete: v.frete };
  };
  var justificativa = function (i) {
    return [i.obs ? i.obs + (i.solicitante ? ' (' + i.categoria + ', solicitado por ' + i.solicitante + ')' : '') : '',
      i.repeticaoTexto ? 'Reenvio (' + i.repeticaoCategoria + '): ' + i.repeticaoTexto : ''].filter(String).join(' | ');
  };
  Object.keys(grupos).forEach(function (n) {
    var g = grupos[n];
    g.versoes.forEach(function (v, indice) {
      if (!indice) return;
      var antes = g.versoes[indice - 1], excluido = v.situacao === 'Cancelado', vistos = {};
      var linha = function (situacao, velho, novo) {
        var ordem = vistos[velho.pedido] = (vistos[velho.pedido] || 0) + 1;
        lista.push({
          _ordem: v._linha, mes: String(v.registradoEm).slice(6, 10) + '-' + String(v.registradoEm).slice(3, 5), quando: v.registradoEm, situacao: situacao,
          pedido: velho.pedido, manifesto: v.manifesto, dataViagem: antes.data, motorista: ehProvisorio_(antes.motorista) ? antes.motorista + ' ' + antes.placa : antes.motorista,
          responsavel: g.primeira.responsavel, peso: velho.peso, tipo: velho.tipo, custo: velho.custo, valor: velho.valor, justificativa: justificativa(velho),
          pesoNovo: novo ? novo.peso : '', tipoNovo: novo ? novo.tipo : '', custoNovo: novo ? novo.custo : '', valorNovo: novo ? novo.valor : '',
          diferenca: arredondar2((novo ? novo.valor : 0) - (velho.valor || 0)), categoria: v.categoria === OCORRENCIA_TROCA ? OCORRENCIA_TROCA : v.categoria || 'Sem categoria',
          motivo: v.motivoAlteracao, feitoPor: v.usuario, alteradoPor: v.alteradoPor, lancadoEm: g.primeira.registradoEm, chave: v.idEnvio + '|' + velho.pedido + '|' + ordem
        });
      };
      if (excluido) { if (v.categoria !== OCORRENCIA_TROCA) lancItens_(antes).forEach(function (i) { linha('Saiu: manifesto excluído', i, null); }); return; }   // fictício que virou frota: os pedidos continuam, na frota
      var mudou = R.compararLancamento(retrato(antes), retrato(v));
      mudou.saiu.forEach(function (i) { linha('Saiu: retirado na edição', i, null); });
      mudou.alterado.forEach(function (x) { linha('Alterado', x.antes, x.depois); });
    });
  });
  return lista.sort(function (a, b) { return a._ordem - b._ordem; });
}

/** O que foi escolhido em "O que aconteceu?" é ajuste da operação? O resto (inclusive o que não foi informado) é erro. */
function ehAjuste_(categoria) {
  var l = CONFIG.LANCAMENTO;
  return l.AJUSTES_DA_OPERACAO.indexOf(categoria) >= 0 || l.AJUSTES_ANTIGOS.indexOf(categoria) >= 0;
}

/** Totais de exclusões e alterações por uma coluna (tipo de erro, responsável), do que mais ocorre para o que menos. */
function agruparErros_(ocorrencias, chave) {
  var por = {};
  ocorrencias.forEach(function (o) {
    var k = o[chave] || 'Não informado', t = por[k] || (por[k] = { nome: k, exclusoes: 0, alteracoes: 0, total: 0, diferenca: 0 });
    if (o.tipo === 'Exclusão') t.exclusoes++; else t.alteracoes++;
    t.total++;
    t.diferenca = arredondar2(t.diferenca + o.diferenca);
  });
  return Object.keys(por).map(function (k) { return por[k]; }).sort(function (a, b) { return b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'); });
}

function somarGrupos_(grupos) {
  return grupos.reduce(function (s, g) {
    return { nome: 'Total', exclusoes: s.exclusoes + g.exclusoes, alteracoes: s.alteracoes + g.alteracoes, total: s.total + g.total, diferenca: arredondar2(s.diferenca + g.diferenca) };
  }, { nome: 'Total', exclusoes: 0, alteracoes: 0, total: 0, diferenca: 0 });
}

/** Totais por mês (o mais recente primeiro), por tipo de erro e por responsável. Troca de fictício fica à parte. */
function resumoDeErros_(ocorrencias) {
  var linhas = [['Resumo de erros e ajustes por mês (gerado pelo sistema: o que for digitado aqui é apagado)']];
  var meses = mesesDe_(ocorrencias);
  var tabela = function (titulo, grupos) {
    linhas.push([titulo, 'Exclusões', 'Alterações', 'Total', 'Diferença no frete (R$)']);
    grupos.concat(somarGrupos_(grupos)).forEach(function (g) { linhas.push([g.nome, g.exclusoes, g.alteracoes, g.total, g.diferenca]); });
  };
  meses.forEach(function (mes) {
    var doMes = ocorrencias.filter(function (o) { return o.mes === mes; });
    var mudancas = doMes.filter(function (o) { return o.tipo !== OCORRENCIA_TROCA; });
    var erros = mudancas.filter(function (o) { return !ehAjuste_(o.categoria); });
    linhas.push([''], ['Mês ' + mes.slice(5) + '/' + mes.slice(0, 4)]);
    tabela('Tipo de erro', agruparErros_(erros, 'categoria'));
    tabela('Erros por responsável pelo lançamento', agruparErros_(erros, 'responsavel'));
    tabela('Ajuste da operação (não é erro)', agruparErros_(mudancas.filter(function (o) { return ehAjuste_(o.categoria); }), 'categoria'));
    linhas.push(['Trocas de fictício (não contam como erro)', doMes.length - mudancas.length]);
  });
  if (!meses.length) linhas.push(['Nenhuma exclusão ou alteração registrada.']);
  return linhas.map(function (l) { while (l.length < 5) l.push(''); return l; });
}

function mesesDe_(ocorrencias) {
  return ocorrencias.map(function (o) { return o.mes; }).filter(function (m, i, l) { return l.indexOf(m) === i; }).sort().reverse();
}

/** O texto do Motivo explica alguma coisa? Aviso automático não conta. */
function motivoEscrito_(texto) {
  var humano = String(texto || '').split('|').filter(function (p) { return p.trim().indexOf('[Alerta]') !== 0; }).join(' ');
  return normalizar(humano).replace(/[^A-Z]/g, '').length >= 3;
}

/**
 * Pedidos que aparecem em mais de um manifesto na ENTREGA & TONELADA 2 (inclusive o que foi digitado à mão).
 * O mesmo pedido repetido dentro de um manifesto não é outra viagem. Manifesto excluído não tem linhas, então não conta.
 * @return {Array} cada um com `viagens` em ordem de data (a primeira é a original)
 */
function pedidosRepetidos_(linhas, grupos) {
  var R = regrasLancamento_(), por = {}, responsaveis = {};
  linhas.forEach(function (l) {
    if (!l._pedido || typeof l.pedido !== 'number' || typeof l.manifesto !== 'number') return;
    if (l.responsavel && !responsaveis[l.manifesto]) responsaveis[l.manifesto] = l.responsavel;
    var p = por[l.pedido] || (por[l.pedido] = {});
    (p[l.manifesto] || (p[l.manifesto] = [])).push(l);
  });
  return Object.keys(por).filter(function (pedido) { return Object.keys(por[pedido]).length > 1; }).map(function (pedido) {
    var viagens = Object.keys(por[pedido]).map(function (n) {
      var doManifesto = por[pedido][n], l = doManifesto[0], grupo = grupos[n];
      var daTela = !!grupo && grupo.atual.situacao !== 'Cancelado';
      var valores = doManifesto.map(function (x) {
        return typeof x.custo === 'number' && (x.tipo !== 'TONELADA' || typeof x.peso === 'number') ? R.valorDoItem(x.tipo, x.peso, x.custo) : null;
      });
      var motivo = doManifesto.map(function (x) { return x.motivo; }).filter(function (m, k, lista) { return m && lista.indexOf(m) === k; }).join(' | ');
      var causa = daTela ? lancItens_(grupo.atual).filter(function (i) { return i.pedido === Number(pedido); }).map(function (i) { return i.repeticaoCategoria; }).filter(String)[0] || '' : '';
      return {
        manifesto: Number(n), data: /^\d{4}-\d{2}-\d{2}$/.test(l.data) ? l.data : '', linha: l._linha, motorista: l.motorista, responsavel: responsaveis[n] || '',
        peso: typeof l.peso === 'number' ? l.peso : null, tipo: l.tipo, valor: valores.some(function (v) { return v === null; }) ? null : arredondar2(valores.reduce(function (s, v) { return s + v; }, 0)),
        motivo: motivo, causa: causa, comMotivo: motivoEscrito_(motivo), origem: daTela ? 'Tela' : 'Planilha'
      };
    }).sort(function (a, b) { return a.data.localeCompare(b.data) || a.linha - b.linha; });
    return { pedido: Number(pedido), viagens: viagens };
  });
}

/** Os pedidos repetidos que tiveram, no mês, alguma viagem depois da primeira. */
function repetidosDoMes_(todos, mes) {
  var doMes = function (v) { return v.data.slice(0, 7) === mes; };
  var lista = todos.filter(function (p) { return p.viagens.slice(1).some(doMes); }).map(function (p) {
    var novas = p.viagens.slice(1).filter(doMes), soma = function (l) { return arredondar2(l.reduce(function (s, v) { return s + (v.valor || 0); }, 0)); };
    return {
      pedido: p.pedido, viagens: p.viagens.map(function (v, k) { var c = Object.assign({ ordem: k + 1, noMes: doMes(v) }, v); delete c.linha; return c; }),
      valorTotal: soma(p.viagens), valorDasSeguintes: soma(p.viagens.slice(1)),
      novasNoMes: novas.length, valorNovasNoMes: soma(novas), semMotivoNoMes: novas.filter(function (v) { return !v.comMotivo; }).length
    };
  }).sort(function (a, b) { return b.semMotivoNoMes - a.semMotivoNoMes || b.viagens.length - a.viagens.length || b.valorNovasNoMes - a.valorNovasNoMes; });
  var somar = function (campo) { return arredondar2(lista.reduce(function (s, p) { return s + p[campo]; }, 0)); };
  return { pedidos: lista, totais: { pedidos: lista.length, viagens: somar('novasNoMes'), valor: somar('valorNovasNoMes'), semMotivo: somar('semMotivoNoMes') } };
}

function podeVerRelatorio_(conta) {
  return CONFIG.LANCAMENTO.CONTAS_DO_RELATORIO.indexOf(String(conta || '').trim().toLowerCase()) >= 0;
}

/**
 * O relatório de um mês, para a tela. Sai direto do histórico, então não depende das abas geradas.
 * @param mes 'yyyy-MM'; vazio ou sem ocorrências = o mês atual
 */
function lancRelatorio(mes) {
  return api_('lancRelatorio', function () {
    if (!podeVerRelatorio_(usuario_())) throw new Error('O Relatório é só da conta ' + CONFIG.LANCAMENTO.CONTAS_DO_RELATORIO.join(', ') + '.');
    lancExigirAba_();
    var grupos = lancLer_().grupos, todas = ocorrenciasDoHistorico_(grupos), atual = agoraTexto_('yyyy-MM');
    var escolhido = /^\d{4}-\d{2}$/.test(String(mes || '')) ? String(mes) : atual;
    var repetidos = pedidosRepetidos_(repoLerEntregas_().linhas, grupos);
    var mesesDeViagem = [];
    repetidos.forEach(function (p) { p.viagens.slice(1).forEach(function (v) { if (v.data) mesesDeViagem.push({ mes: v.data.slice(0, 7) }); }); });
    var meses = mesesDe_(todas.concat(mesesDeViagem, [{ mes: atual }]));
    var doMes = todas.filter(function (o) { return o.mes === escolhido; });
    var mudancas = doMes.filter(function (o) { return o.tipo !== OCORRENCIA_TROCA; });
    var erros = mudancas.filter(function (o) { return !ehAjuste_(o.categoria); }), ajustes = mudancas.filter(function (o) { return ehAjuste_(o.categoria); });
    var porTipo = agruparErros_(erros, 'categoria'), total = somarGrupos_(agruparErros_(mudancas, 'categoria'));
    // pedidos: os de trocas de fictício não são erro e ficam de fora
    var pedidos = pedidosForaDoHistorico_(grupos).filter(function (p) { return p.mes === escolhido && p.categoria !== OCORRENCIA_TROCA; });
    var semInterno = function (o) {
      var c = Object.assign({}, o); delete c._ordem; delete c.idEnvio; delete c.chave;
      c.natureza = c.tipo === OCORRENCIA_TROCA ? '' : ehAjuste_(c.categoria) ? 'Ajuste' : 'Erro';
      return c;
    };
    return {
      mes: escolhido, meses: meses,
      totais: {
        exclusoes: total.exclusoes, alteracoes: total.alteracoes, diferenca: total.diferenca, trocas: doMes.length - mudancas.length,
        erros: erros.length, ajustes: ajustes.length,
        pedidosSairam: pedidos.filter(function (p) { return p.situacao !== 'Alterado'; }).length,
        pedidosAlterados: pedidos.filter(function (p) { return p.situacao === 'Alterado'; }).length
      },
      porTipo: porTipo, porResponsavel: agruparErros_(erros, 'responsavel'), porAjuste: agruparErros_(ajustes, 'categoria'), repetidos: repetidosDoMes_(repetidos, escolhido),
      ocorrencias: doMes.slice().reverse().map(semInterno), pedidos: pedidos.slice().reverse().map(semInterno)
    };
  });
}

/** Acrescenta à base o que ainda não está lá e refaz o resumo. Chamar sob a trava. @return quantas linhas entraram */
function completarOcorrencias_(grupos) {
  var todas = ocorrenciasDoHistorico_(grupos), ja = {};
  repoLerOcorrencias_().forEach(function (o) { ja[o.idEnvio] = true; });
  var novas = todas.filter(function (o) { return !ja[o.idEnvio]; });
  if (novas.length) repoAnexarOcorrencias_(novas);
  repoGravarResumo_(resumoDeErros_(todas));
  completarPedidosFora_(grupos);
  return novas.length;
}

function completarPedidosFora_(grupos) {
  var ja = {};
  repoLerPedidosFora_().forEach(function (o) { ja[o.chave] = true; });
  var novos = pedidosForaDoHistorico_(grupos).filter(function (o) { return !ja[o.chave]; });
  if (novos.length) repoAnexarPedidosFora_(novos);
}

/** Depois de uma gravação: uma falha aqui não desfaz o que já foi gravado (a próxima ocorrência completa o que faltar). */
function registrarOcorrencias_(usuario) {
  try { completarOcorrencias_(lancLer_().grupos); }
  catch (e) { registrarLog_('ERRO base de erros', usuario, String(e && e.message || e)); }
}

/** Pode ser rodada no editor a qualquer momento, para completar a base e refazer o resumo. */
function atualizarBaseDeErros() {
  exigirDono_();
  return lancComTrava_(function () {
    var n = completarOcorrencias_(lancLer_().grupos);
    var msg = n + ' ocorrência(s) acrescentada(s) à ' + CONFIG.ABA_OCORRENCIAS + '; ' + CONFIG.ABA_RESUMO + ' e ' + CONFIG.ABA_PEDIDOS_FORA +
      ' atualizadas (' + repoLerPedidosFora_().length + ' pedido(s) excluídos ou alterados guardados).';
    console.log(msg);
    return msg;
  });
}
