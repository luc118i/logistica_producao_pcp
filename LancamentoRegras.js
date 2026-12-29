/**
 * Regras do "Lançar frete" (puro). É a única cópia: o servidor usa a função daqui, e a tela recebe o texto dela
 * (criarRegrasLancamento_.toString()) quando a página é montada. Por isso a função não pode usar nada de fora dela:
 * o que vem de Config.js entra pelo parâmetro. `provisoria: true` num problema = regra ainda não confirmada.
 */
function criarRegrasLancamento_(config) {
  var REGRAS = {
    tonelada: config.tonelada,
    entregaBase: config.entregaBase,
    entregaMax: config.entregaMax,
    motoboyMinimo: config.motoboyMinimo,            // provisória
    pesoCorteTonelada: config.pesoCorteTonelada,    // confirmada; motoboy ser sempre Entrega é provisória
    tolerancia: config.tolerancia,
    capacidadeKg: config.capacidadeKg,
    contaAcimaDoMaximo: config.contaAutorizada,
    explicacaoMinima: { simples: { letras: 10, palavras: 2 }, detalhada: { letras: 40, palavras: 6 } }
  };
  var TIPOS = ['ENTREGA', 'TONELADA', 'NOTURNA', 'INTER ESTADUAL'];

  function arred(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function moeda(n) { return 'R$ ' + arred(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

  /** Número de pedido ou manifesto com o ponto de milhar da planilha: 6702920 → "6.702.920". */
  function milhar(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

  /** "1.180,50" → 1180.5. Vazio ou inválido → null. Ponto só é aceito como separador de milhar. */
  function lerNumero(texto) {
    var t = String(texto === null || texto === undefined ? '' : texto).replace(/R\$|\s/g, '');
    if (!/^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(t)) return null;
    return Number(t.replace(/\./g, '').replace(',', '.'));
  }

  /**
   * O peso de um pedido digitado em partes: "1.200+350,5" = 1550,5. Cada parte segue a regra de lerNumero; se alguma
   * faltar ou estiver mal escrita (inclusive um "+" sobrando), não há soma: nada é adivinhado.
   * @return {{total: number, partes: number[]}} ou null
   */
  function lerSoma(texto) {
    var partes = String(texto === null || texto === undefined ? '' : texto).split('+').map(lerNumero);
    if (partes.some(function (n) { return !(n > 0); })) return null;
    return { total: arred(partes.reduce(function (s, n) { return s + n; }, 0)), partes: partes };
  }

  /** As linhas da Cronograma agrupadas por data, veículo e destino, em ordem de data. */
  function viagensPorCarro(linhas) {
    var por = {}, grupos = [];
    linhas.forEach(function (l) {
      var chave = [l.data, l.placa, l.local].join('|');
      if (!por[chave]) grupos.push(por[chave] = { data: l.data, placa: l.placa, local: l.local, tipo: l.tipo, motorista: l.motorista, peso: 0, linhas: [] });
      por[chave].linhas.push(l);
      por[chave].peso = arred(por[chave].peso + l.peso);
    });
    return grupos.sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; });
  }

  /** O texto pronto para colar no WhatsApp. Quem envia é a pessoa: aqui só se monta. */
  function mensagemDeViagens(linhas) {
    var semana = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
    var quilos = function (n) { return n.toLocaleString('pt-BR') + ' kg'; };
    var dia = '', saida = ['*PROGRAMAÇÃO DE VIAGENS*'];
    viagensPorCarro(linhas).forEach(function (g) {
      if (g.data !== dia) { dia = g.data; var p = dia.split('-'); saida.push('', '📅 *' + semana[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()] + ', ' + p[2] + '/' + p[1] + '*'); }
      saida.push('', '🚚 Veículo: ' + (g.placa || 'a definir'), '📍 Destino: ' + (g.local || 'não informado'), 'Pedidos:');
      g.linhas.forEach(function (l) { saida.push('• ' + (l.pedido ? milhar(l.pedido) : 'sem número') + ' — ' + (l.peso > 0 ? quilos(l.peso) : 'peso não informado')); });
      saida.push('⚖️ Peso total: ' + quilos(g.peso));
    });
    return saida.join('\n');
  }

  function contaAutorizada(conta) { return String(conta || '').trim().toLowerCase() === REGRAS.contaAcimaDoMaximo; }

  /**
   * Noturna e interestadual (valor livre) são só da conta autorizada. Qualquer conta pode cobrar por tonelada um pedido
   * leve, para aproveitar a carga (decisão de 28/11/2026); o motoboy continua só em Entrega.
   */
  function podeEscolherTipo(tipo, sugerido, conta, motoboy) {
    if (contaAutorizada(conta)) return true;
    if (tipo === 'TONELADA' && !motoboy) return true;
    if (tipo === 'NOTURNA' || tipo === 'INTER ESTADUAL') return false;
    return sugerido !== 'ENTREGA' || tipo === 'ENTREGA';
  }

  /** Piso do tipo de veículo = capacidade em toneladas × valor da tonelada. null = tipo sem piso. */
  function pisoDoVeiculo(tipo) {
    var kg = REGRAS.capacidadeKg[tipo];
    return kg ? arred(kg / 1000 * REGRAS.tonelada) : null;
  }

  function sugerirTipo(peso, motoboy) {
    return !motoboy && peso >= REGRAS.pesoCorteTonelada ? 'TONELADA' : 'ENTREGA';
  }

  function custoPadrao(tipo, motoboy) {
    if (tipo === 'TONELADA') return REGRAS.tonelada;
    if (tipo === 'ENTREGA') return motoboy ? REGRAS.motoboyMinimo : REGRAS.entregaBase;
    return null; // noturna e interestadual não têm tabela
  }

  function valorDoItem(tipo, peso, custo) {
    if (typeof custo !== 'number') return null;
    return tipo === 'TONELADA' ? arred(peso / 1000 * custo) : arred(custo);
  }

  /** A única coisa que mudou foi o fictício virar um motorista de verdade? Isso é o fluxo normal, não um erro. */
  function soTrocaDeProvisorio(registro, avaliacao, depois, responsavel) {
    var md = avaliacao && avaliacao.mudancas, nome = chaveTexto(config.provisorio);
    if (!registro || !md || !md.motorista || !depois) return false;
    if (chaveTexto(registro.motorista.nome) !== nome || chaveTexto(depois.nome) === nome) return false;
    if (md.saiu.length || md.entrou.length || md.alterado.length || md.data || responsavel !== registro.responsavel) return false;
    return avaliacao.frete === avaliacao.soma || avaliacao.frete === registro.frete;
  }

  function problemaDoTipoDeErro(tipo) {
    return config.tiposDeErro.indexOf(tipo) >= 0 ? [] : [{ campo: 'categoriaErro', texto: 'Escolha o que aconteceu.' }];
  }

  /**
   * Os alertas da viagem como vão para a coluna Motivo. A marca "[Alerta]" avisa a auditoria de que isto é um aviso
   * automático, e não a justificativa de ninguém. @param viagem resultado de avaliarViagem
   */
  function textosDosAlertas(viagem, tipoVeiculo, peso, frete) {
    var lista = [], kg = function (n) { var p = String(arred(n)).split('.'); return milhar(p[0]) + (p[1] ? ',' + p[1] : '') + ' kg'; };
    if (viagem.acimaDoPiso) lista.push(MARCA_ALERTA + ' Frete acima do piso: ' + moeda(frete) + ', piso do ' + tipoVeiculo + ' ' + moeda(viagem.piso) + ' (' + moeda(frete - viagem.piso) + ' a mais)');
    if (viagem.pesoAcima) lista.push(MARCA_ALERTA + ' Peso acima da capacidade: carga ' + kg(peso) + ', ' + tipoVeiculo + ' ' + kg(REGRAS.capacidadeKg[tipoVeiculo]) + ' (' + kg(viagem.pesoAcima) + ' a mais)');
    return lista;
  }
  var MARCA_ALERTA = '[Alerta]';

  /** @param diferenca valor da entrega menos o valor por tonelada */
  function textoTrocaParaTonelada(diferenca) {
    return 'Cobrado por tonelada ' + (diferenca >= 0 ? '(economia de ' + moeda(diferenca) + ' sobre a entrega)' : '(' + moeda(-diferenca) + ' a mais que a entrega)');
  }

  /** Recusa texto vazio, curto, com poucas palavras ou de enchimento ("aaaaaaa", "ok ok ok"). */
  function explicacaoValida(texto, nivel) {
    var min = REGRAS.explicacaoMinima[nivel || 'simples'];
    var t = String(texto || '').trim().replace(/\s+/g, ' ');
    var palavras = t.toLowerCase().split(' ').filter(function (p) { return /[a-zà-ú0-9]{2,}/i.test(p); });
    var distintas = palavras.filter(function (p, i) { return palavras.indexOf(p) === i; });
    return t.length >= min.letras && distintas.length >= min.palavras && !/(.)\1{3,}/.test(t.replace(/\d/g, ''));
  }

  /**
   * @param item  {pedido, peso, tipo, custo, obs, categoria, solicitante, repeticaoCategoria, repeticaoTexto, removido}
   * @param ctx   {motoboy, conta, anteriores: [{manifesto, data, valor}]}  anteriores = envios já feitos deste pedido
   * @return {{valor, tipoSugerido, problemas: [{campo, texto, provisoria}], repetido, acimaDoMaximo, contaPermitida, pedeObs, nivelObs}}
   */
  function avaliarItem(item, ctx) {
    // numa entrega com mais de um pedido, o tipo sugerido sai do peso somado
    var pesoEntrega = ctx.pesoEntrega > 0 ? ctx.pesoEntrega : item.peso;
    var p = [], motoboy = !!ctx.motoboy, sugerido = sugerirTipo(pesoEntrega, motoboy);
    var res = { valor: null, trocaParaTonelada: null, tipoSugerido: sugerido, problemas: p, repetido: false, acimaDoMaximo: false, contaPermitida: true, pedeObs: false, nivelObs: 'simples', juntoCom: 0 };
    if (item.removido) return res;
    function erro(campo, texto, provisoria) { p.push({ campo: campo, texto: texto, provisoria: !!provisoria }); }
    function conferirRepeticao() {
      if (ctx.jaNaPlanilha || !(ctx.anteriores || []).length) return;
      res.repetido = true;
      // "removido do manifesto antigo": só vale para o que foi lançado pela tela; quem já saiu de lá não precisa sair de novo
      if (item.repeticaoCategoria === MOTIVO_RETIRADA && !ctx.original) {
        res.retirarDe = origemDaRetirada(ctx.anteriores);
        if (ctx.frota) erro('repeticaoCategoria', 'Entrega da frota: tire o pedido do manifesto antigo em Editar lançado e escolha outro motivo.');
        else if (res.retirarDe && !item.retirarErro) erro('retirarErro', 'Escolha o que aconteceu no manifesto antigo.');
        else if (!res.retirarDe && !ctx.anteriores.some(function (x) { return daTela(x) && x.saiu; })) erro('repeticaoCategoria', 'Este pedido não está em um manifesto lançado por esta tela: escolha outro motivo.');
      }
      if (!item.repeticaoCategoria) erro('repeticaoCategoria', 'Pedido já enviado: escolha o motivo do novo envio.');
      // retorno: o motivo escolhido na lista já basta; "Outro" é uma frase escrita
      if (item.repeticaoCategoria === CATEGORIA_RETORNO) {
        if (MOTIVOS_RETORNO.indexOf(item.repeticaoTexto) < 0 && !explicacaoValida(item.repeticaoTexto, 'simples')) {
          if (item.repeticaoTexto || item.retornoMotivo === 'Outro') erro('repeticaoTexto', 'Explique o retorno com uma frase curta.');
          else erro('retornoMotivo', 'Escolha o motivo do retorno.');
        }
      } else if (!explicacaoValida(item.repeticaoTexto, 'simples')) erro('repeticaoTexto', 'Pedido já enviado: explique o novo envio com uma frase curta.');
    }

    // frota da casa: só pedido e peso; não há tipo de cobrança, valor nem observação de valor
    if (ctx.frota) {
      if (!(item.peso > 0)) erro('peso', 'Informe o peso do pedido.');
      res.valor = 0; res.tipoSugerido = '';
      conferirRepeticao();
      return res;
    }

    // pedido que vai na mesma entrega de outro (mesmo cliente e endereço): o valor da entrega fica no primeiro pedido.
    // Por tonelada, cada linha leva o próprio peso, e a soma é a do peso da entrega.
    if (ctx.juntoCom) {
      if (!(item.peso > 0)) erro('peso', 'Informe o peso do pedido.');
      res.juntoCom = ctx.juntoCom; res.tipoSugerido = '';
      res.valor = typeof item.custo === 'number' ? valorDoItem(item.tipo, item.peso, item.custo) : null;
      conferirRepeticao();
      return res;
    }

    if (!(item.peso > 0)) erro('peso', 'Informe o peso do pedido.');
    if (TIPOS.indexOf(item.tipo) < 0) erro('tipo', 'Escolha o tipo de cobrança.');
    if (!(item.custo > 0)) erro('custo', 'Informe o valor em reais. Exemplo: 95 ou 120,50.');
    else res.valor = valorDoItem(item.tipo, item.peso, item.custo);

    var motivos = [];
    // pedido leve cobrado por tonelada: não pede explicação; fica registrado quanto isso muda em relação à entrega
    var leveNaTonelada = !motoboy && sugerido === 'ENTREGA' && item.tipo === 'TONELADA';
    if (leveNaTonelada && res.valor !== null) res.trocaParaTonelada = arred(REGRAS.entregaBase - valorDoItem(item.tipo, pesoEntrega, item.custo));
    var especial = item.tipo === 'NOTURNA' || item.tipo === 'INTER ESTADUAL';
    if (especial) motivos.push({ texto: 'Noturna e interestadual não têm tabela: explique o valor.', provisoria: true });
    else if (TIPOS.indexOf(item.tipo) >= 0 && item.tipo !== sugerido && !leveNaTonelada) motivos.push({ texto: 'O tipo é diferente do sugerido (' + sugerido + '): explique por quê.', provisoria: true });
    // acima da tarifa: explicação confirmada (e só a conta autorizada chega aqui sem bloqueio); abaixo: provisória
    if (item.custo > 0 && item.tipo === 'TONELADA' && item.custo !== REGRAS.tonelada) motivos.push({ texto: 'A tonelada é ' + moeda(REGRAS.tonelada) + ': explique o valor diferente.', provisoria: item.custo < REGRAS.tonelada });
    if (item.custo > 0 && item.tipo === 'ENTREGA') {
      if (item.custo > REGRAS.entregaBase) motivos.push({ texto: 'Entrega acima de ' + moeda(REGRAS.entregaBase) + ' exige observação.' });
      if (motoboy && item.custo < REGRAS.motoboyMinimo) motivos.push({ texto: 'Motoboy abaixo do mínimo de ' + moeda(REGRAS.motoboyMinimo) + ': explique.', provisoria: true });
      if (item.custo > REGRAS.entregaMax) {
        res.acimaDoMaximo = true;
        res.nivelObs = 'detalhada';
        res.contaPermitida = contaAutorizada(ctx.conta);
      }
    }

    // Tipo restrito: trocar fugiria do limite por entrega ou abriria valor livre.
    var trocaBloqueada = TIPOS.indexOf(item.tipo) >= 0 && !podeEscolherTipo(item.tipo, sugerido, ctx.conta, motoboy);

    if (trocaBloqueada) {
      res.contaPermitida = false;
      erro('conta', item.tipo === 'NOTURNA' || item.tipo === 'INTER ESTADUAL'
        ? 'Só a conta ' + REGRAS.contaAcimaDoMaximo + ' pode lançar Noturna e Interestadual. Volte para ' + (sugerido === 'ENTREGA' ? 'Entrega.' : 'Tonelada.')
        : 'O sistema sugere Entrega para este pedido, e só a conta ' + REGRAS.contaAcimaDoMaximo + ' pode trocar o tipo. Volte para Entrega.');
    } else if (item.tipo === 'TONELADA' && item.custo > REGRAS.tonelada && !contaAutorizada(ctx.conta)) {
      res.contaPermitida = false;
      erro('conta', 'Só a conta ' + REGRAS.contaAcimaDoMaximo + ' pode cobrar a tonelada acima de ' + moeda(REGRAS.tonelada) + '.');
    } else if (res.acimaDoMaximo && !res.contaPermitida) {
      erro('conta', 'Não é possível adicionar esta entrega. O frete passa de ' + moeda(REGRAS.entregaMax) + ', e só a conta ' + REGRAS.contaAcimaDoMaximo + ' pode adicionar esse valor.');
    } else if (motivos.length && !ctx.jaNaPlanilha) {
      res.pedeObs = true;
      res.motivosObs = motivos;
      var provisoria = motivos.every(function (m) { return m.provisoria; });
      var min = REGRAS.explicacaoMinima[res.nivelObs];
      if (!explicacaoValida(item.obs, res.nivelObs)) erro('obs', motivos[0].texto + ' Escreva pelo menos ' + min.letras + ' letras e ' + min.palavras + ' palavras diferentes.', provisoria);
      if (res.acimaDoMaximo) {
        if (!item.categoria) erro('categoria', 'Escolha a categoria do motivo.');
        if (String(item.solicitante || '').trim().length < 3) erro('solicitante', 'Informe quem solicitou ou combinou o valor.');
      }
    }

    conferirRepeticao();
    return res;
  }

  /**
   * Pedidos do mesmo cliente e endereço são uma entrega só: pagos uma vez, com o peso somado.
   * @param itens  [{pedido, peso, junto}]  `junto` = pedido do mesmo manifesto ao qual este foi juntado à mão
   * @param juntos [[pedido, ...]] grupos do bot de ligações (mesmo cliente e endereço)
   * @return para cada item: {principal: índice do primeiro pedido da entrega, pedidos: [...], peso: peso somado}
   */
  function entregasDosItens(itens, juntos) {
    var chave = itens.map(function (i, n) { return n; }), indice = {};
    itens.forEach(function (i, n) { if (indice[i.pedido] === undefined) indice[i.pedido] = n; });
    function unir(a, b) {
      var de = chave[b], para = chave[a];
      if (de !== para) chave.forEach(function (k, n) { if (k === de) chave[n] = para; });
    }
    (juntos || []).forEach(function (lista) {
      var ns = (lista || []).map(function (p) { return indice[Number(p)]; }).filter(function (n) { return n !== undefined; });
      ns.slice(1).forEach(function (n) { unir(ns[0], n); });
    });
    itens.forEach(function (i, n) {
      var alvo = indice[Number(i.junto)];
      if (i.junto && alvo !== undefined && alvo !== n) unir(alvo, n);
    });
    var porChave = {};
    itens.forEach(function (i, n) {
      var e = porChave[chave[n]] = porChave[chave[n]] || { principal: n, pedidos: [], peso: 0 };
      e.pedidos.push(i.pedido);
      e.peso = arred(e.peso + (i.peso > 0 ? i.peso : 0));
    });
    return itens.map(function (i, n) { return porChave[chave[n]]; });
  }

  /** Envios anteriores de cada item: o histórico e as linhas de cima deste mesmo lançamento (as removidas não contam). */
  function enviosAnteriores(itens, indice, historico, manifesto, data) {
    var pedido = itens[indice].pedido;
    var antes = (historico || []).filter(function (h) { return h.pedido === pedido; });
    itens.slice(0, indice).forEach(function (o) {
      if (!o.removido && o.pedido === pedido) antes.push({ pedido: pedido, manifesto: manifesto, data: data, valor: valorDoItem(o.tipo, o.peso, o.custo), nesteLancamento: true });
    });
    return antes;
  }

  var MOTIVO_RETIRADA = 'Pedido removido do manifesto antigo';
  var CATEGORIA_RETORNO = 'Retorno de manifesto';
  var MOTIVOS_RETORNO = ['Cliente ausente', 'Cliente recusou', 'Endereço errado ou não encontrado', 'Pedido errado ou incompleto', 'Erro na separação', 'Avaria', 'Falta de tempo na rota', 'Veículo com problema'];
  /** Envio registrado pela própria tela (o digitado à mão não tem valor; o deste lançamento não é "outro manifesto"). */
  function daTela(x) { return !x.cancelado && !x.nesteLancamento && x.ordem > 0; }
  /** O manifesto de onde o pedido ainda pode sair: o mais recente em que ele continua. 0 = nenhum. */
  function origemDaRetirada(anteriores) {
    var l = (anteriores || []).filter(function (x) { return daTela(x) && !x.saiu; }).sort(function (a, b) { return b.ordem - a.ordem; });
    return l.length ? l[0].manifesto : 0;
  }

  /**
   * O manifesto salvo sem os pedidos que foram para outro. A entrega que perdeu um pedido segue a tabela pelo peso que
   * sobrou, e o que o frete tinha a mais (adicional) ou a menos que a soma continua valendo.
   * @param ctx {conta, hoje, historico, juntos, motivo}
   * @return a avaliação da edição, ou null se não sobraria pedido
   */
  function retirarPedidos(reg, pedidos, ctx) {
    var motoboy = reg.motorista.tipoVeiculo === 'MOTO', antes = entregasDosItens(reg.itens, ctx.juntos);
    var indices = reg.itens.map(function (i, n) { return n; }).filter(function (n) { return pedidos.indexOf(reg.itens[n].pedido) < 0; });
    if (!indices.length) return null;
    var itens = indices.map(function (n) {
      var copia = {}, i = reg.itens[n];
      Object.keys(i).forEach(function (k) { copia[k] = i[k]; });
      if (pedidos.indexOf(Number(copia.junto)) >= 0) copia.junto = 0;
      return copia;
    });
    var depois = entregasDosItens(itens, ctx.juntos);
    itens.forEach(function (i, n) {
      var a = antes[indices[n]];
      if (depois[n].principal !== n || !a.pedidos.some(function (p) { return pedidos.indexOf(p) >= 0; })) return;
      var tipo = i.tipo === sugerirTipo(a.peso, motoboy) ? sugerirTipo(depois[n].peso, motoboy) : i.tipo;
      if (tipo !== i.tipo || (a.principal !== indices[n] && !(i.custo > 0))) { i.tipo = tipo; i.custo = custoPadrao(tipo, motoboy); }
    });
    var avaliar = function (frete) {
      return avaliarLancamento({ numero: reg.numero, data: reg.data, motorista: reg.motorista, itens: itens, frete: frete, motivoViagem: reg.motivoViagem, motivoAlteracao: ctx.motivo },
        { conta: ctx.conta, contaViagem: frete === undefined ? '' : reg.contaViagem, hoje: ctx.hoje, anterior: reg, historico: ctx.historico, numerosUsados: [], juntos: ctx.juntos });
    };
    var r = avaliar(undefined), extra = arred(reg.frete - reg.soma);
    return extra && r.soma + extra > 0 ? avaliar(arred(r.soma + extra)) : r;
  }

  /**
   * Frete da viagem contra a soma dos pedidos e o piso do veículo.
   * Em qualquer viagem, só a conta autorizada coloca o frete acima da soma (além da tolerância):
   * sem isso, os limites por pedido seriam contornados somando a diferença no frete da viagem.
   * @param v {soma, frete, motivo, tipoVeiculo, peso, conta}
   */
  function avaliarViagem(v) {
    var piso = pisoDoVeiculo(v.tipoVeiculo), cap = REGRAS.capacidadeKg[v.tipoVeiculo] || null;
    var res = { piso: piso, acimaDoPiso: false, diferenca: null, pedeMotivo: false, bloqueado: false, pesoAcima: cap && v.peso > cap ? v.peso - cap : 0, problemas: [] };
    if (!(v.frete > 0)) { res.problemas.push({ campo: 'frete', texto: 'Informe o frete da entrega em reais.' }); return res; }
    res.diferenca = arred(v.frete - v.soma);
    res.acimaDoPiso = piso !== null && v.frete > piso;
    var acima = res.diferenca > REGRAS.tolerancia, abaixo = res.diferenca < -REGRAS.tolerancia;
    if (acima && !contaAutorizada(v.conta)) {
      res.bloqueado = true;
      res.problemas.push({
        campo: 'frete',
        texto: 'Só a conta ' + REGRAS.contaAcimaDoMaximo + ' pode colocar o frete mais de ' + moeda(REGRAS.tolerancia) + ' acima da soma dos pedidos.'
      });
      return res;
    }
    res.pedeMotivo = acima || abaixo;
    if (res.pedeMotivo && !explicacaoValida(v.motivo, 'simples')) {
      res.problemas.push({
        campo: 'motivoViagem', provisoria: abaixo,
        texto: 'O frete está ' + moeda(Math.abs(res.diferenca)) + (acima ? ' acima' : ' abaixo') + ' da soma dos pedidos: explique o motivo.'
      });
    }
    return res;
  }

  // ── dados digitados: motorista, manifesto e pedido ─────────────────────
  var TIPOS_VEICULO = ['TOCO', 'TRUCK', 'HR', 'F4000', 'Pick-up', 'MOTO'];
  /** Quantidade de dígitos que os números costumam ter na planilha atual (regra provisória). */
  var DIGITOS = config.digitos;

  function chaveTexto(t) { return String(t || '').trim().replace(/\s+/g, ' ').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase(); }
  function normalizarPlaca(t) {
    var p = String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(p) ? p.slice(0, 3) + '-' + p.slice(3) : null;
  }

  /** @return problemas do cadastro de um motorista novo. `existentes`: [{nome, placa}] */
  function validarMotorista(m, existentes) {
    var p = [], placa = normalizarPlaca(m.placa);
    if (chaveTexto(m.nome).length < 3) p.push({ campo: 'nome', texto: 'Informe o nome do motorista.' });
    else if (existentes.some(function (e) { return chaveTexto(e.nome) === chaveTexto(m.nome); })) p.push({ campo: 'nome', texto: 'Já existe um motorista com este nome. Escolha na lista.' });
    if (!placa) p.push({ campo: 'placa', texto: 'Placa inválida. Exemplos: ABC-1234 ou ABC-1D23.' });
    else if (existentes.some(function (e) { return normalizarPlaca(e.placa) === placa; })) p.push({ campo: 'placa', texto: 'Esta placa já está cadastrada. Escolha o motorista na lista.' });
    if (TIPOS_VEICULO.indexOf(m.tipoVeiculo) < 0) p.push({ campo: 'tipoVeiculo', texto: 'Escolha o tipo de veículo.' });
    return p;
  }

  function lerInteiro(texto, digitos) {
    var t = String(texto || '').replace(/[.\s]/g, '');
    return new RegExp('^[1-9]\\d{' + (digitos - 1) + '}$').test(t) ? Number(t) : null;
  }

  /** Última data aceita para uma viagem: `hoje` ('yyyy-MM-dd') mais os dias permitidos. */
  function dataLimite(hoje) {
    var d = new Date(hoje + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + config.diasAFrente);
    return d.toISOString().slice(0, 10);
  }

  /** @param m {numero, data: 'yyyy-MM-dd'}  @param ctx {lancados: number[], hoje: 'yyyy-MM-dd'} */
  function validarManifesto(m, ctx) {
    var p = [], numero = lerInteiro(m.numero, DIGITOS.manifesto);
    if (numero === null) p.push({ campo: 'manifesto', texto: 'O número do manifesto tem ' + DIGITOS.manifesto + ' dígitos.', provisoria: true });
    else if (ctx.lancados.indexOf(numero) >= 0) p.push({ campo: 'manifesto', texto: 'O manifesto ' + milhar(numero) + ' já foi lançado.' });
    if (!/^20\d\d-\d\d-\d\d$/.test(m.data || '')) p.push({ campo: 'data', texto: 'Informe a data da entrega.' });
    else if (m.data > dataLimite(ctx.hoje)) p.push({ campo: 'data', texto: 'A data pode ser no máximo ' + config.diasAFrente + ' dias depois de hoje.' });
    return { numero: numero, problemas: p };
  }

  function validarNovoPedido(n) {
    var p = [], pedido = lerInteiro(n.pedido, DIGITOS.pedido), soma = lerSoma(n.peso), peso = soma && soma.total;
    if (pedido === null) p.push({ campo: 'novoPedido', texto: 'O número do pedido tem ' + DIGITOS.pedido + ' dígitos.', provisoria: true });
    if (!(peso > 0)) p.push({ campo: 'novoPeso', texto: 'Informe o peso em kg. Exemplos: 120 ou 2.500.' });
    return { pedido: pedido, peso: peso, problemas: p };
  }

  // ── edição de um manifesto já lançado ──────────────────────────────────
  function mesmoValor(a, b) { return a.pedido === b.pedido && a.peso === b.peso && a.tipo === b.tipo && a.custo === b.custo; }

  /**
   * O que já foi liberado e não mudou não é barrado de novo numa edição feita por outra conta.
   * @param liberados itens como estavam salvos, cada um com `conta`
   * @return para cada item atual, a conta que o liberou, ou null (item novo ou alterado: vale a conta de quem edita).
   *         Cada liberação vale uma vez. Se o motorista passou a ser (ou deixou de ser) motoboy, nada é aproveitado.
   */
  function liberacoes(itens, liberados, mesmoTipoDeMotorista) {
    var usados = [];
    return itens.map(function (i) {
      if (!mesmoTipoDeMotorista) return null;
      for (var n = 0; n < liberados.length; n++) {
        var l = liberados[n];
        // a justificativa faz parte do que foi liberado: reescrevê-la pede nova liberação
        var mesmaJustificativa = ['obs', 'categoria', 'solicitante'].every(function (k) { return (i[k] || '') === (l[k] || ''); });
        if (usados.indexOf(n) < 0 && mesmoValor(i, l) && mesmaJustificativa) { usados.push(n); return l.conta; }
      }
      return null;
    });
  }

  /**
   * Diferenças entre o manifesto salvo e o editado.
   * @param antes, depois  {data, motorista: {nome, placa, tipoVeiculo}, itens: [{pedido, peso, tipo, custo, valor}], frete}
   * @return {{saiu, entrou, alterado: [{antes, depois}], motorista, data, frete, composicao, algo}}
   *         `composicao` = mudaram os pedidos ou o motorista (o frete volta a seguir a soma).
   */
  function compararLancamento(antes, depois) {
    var resto = antes.itens.slice(), pendentes = [], alterado = [], entrou = [];
    depois.itens.forEach(function (d) {
      for (var n = 0; n < resto.length; n++) if (mesmoValor(d, resto[n])) { resto.splice(n, 1); return; }
      pendentes.push(d);
    });
    pendentes.forEach(function (d) {
      for (var n = 0; n < resto.length; n++) if (resto[n].pedido === d.pedido) { alterado.push({ antes: resto.splice(n, 1)[0], depois: d }); return; }
      entrou.push(d);
    });
    var motorista = antes.motorista.placa !== depois.motorista.placa ? { antes: antes.motorista, depois: depois.motorista } : null;
    var r = {
      saiu: resto, entrou: entrou, alterado: alterado, motorista: motorista,
      data: antes.data !== depois.data ? { antes: antes.data, depois: depois.data } : null,
      frete: antes.frete !== depois.frete ? { antes: antes.frete, depois: depois.frete } : null
    };
    r.composicao = !!(resto.length || entrou.length || alterado.length || motorista);
    r.algo = !!(r.composicao || r.data || r.frete);
    return r;
  }

  /**
   * Manifesto pago ou ligado a uma nota não é editado por conta nenhuma: o lançamento passaria a divergir do pagamento.
   * Manifesto cancelado também não é editado.
   * @param registro  {pago: boolean, nota: string|null, cancelado: Object|null}
   * @return o motivo do bloqueio, ou null se pode editar
   */
  function bloqueioDeEdicao(registro) {
    if (registro.cancelado) return 'Edição bloqueada: este manifesto foi excluído.';
    var motivos = [];
    if (registro.pago) motivos.push('já está pago');
    if (registro.nota) motivos.push('está na nota fiscal ' + registro.nota);
    return motivos.length ? 'Edição bloqueada: este manifesto ' + motivos.join(' e ') + '.' : null;
  }

  /** Cancelar exige o mesmo que editar (não estar pago, em nota ou já cancelado) e um motivo. */
  function validarCancelamento(registro, motivo) {
    var bloqueio = bloqueioDeEdicao(registro);
    if (bloqueio) return [{ campo: 'bloqueio', texto: bloqueio }];
    return explicacaoValida(motivo, 'simples') ? [] : [{ campo: 'motivoCancelamento', texto: 'Explique por que o manifesto está sendo excluído.' }];
  }

  // ── o lançamento inteiro (a mesma conta na tela e no servidor) ─────────
  /** Marca os itens que já estavam no manifesto salvo (cada linha salva vale uma vez). */
  function marcarOriginais(itens, anterior) {
    var resto = anterior ? anterior.itens.map(function (i) { return i.pedido; }) : [];
    return itens.map(function (i) {
      var n = resto.indexOf(i.pedido);
      if (n >= 0) resto[n] = null;
      return n >= 0;
    });
  }

  /**
   * Avalia um lançamento novo ou a edição de um já salvo. Totais, valores e liberações são sempre calculados aqui:
   * nada disso é aceito pronto de quem chama.
   * @param entrada {numero, data, motorista: {nome, placa, tipoVeiculo}, itens: [{pedido, peso, tipo, custo, obs, categoria,
   *                 solicitante, repeticaoCategoria, repeticaoTexto}], frete (undefined = o padrão), motivoViagem, motivoAlteracao}
   * @param ctx {conta, hoje, anterior: registro salvo ou null, historico: [{pedido, manifesto, data, valor, ordem, saiu, cancelado}],
   *             numerosUsados: number[], juntos: [[pedido, ...]] (mesmo cliente e endereço, pelo bot)}
   */
  function avaliarLancamento(entrada, ctx) {
    var reg = ctx.anterior || null, m = entrada.motorista, motoboy = !!m && m.tipoVeiculo === 'MOTO', frota = !!m && m.frota === true;
    var manifesto = validarManifesto({ numero: String(entrada.numero == null ? '' : entrada.numero), data: entrada.data },
      { lancados: (ctx.numerosUsados || []).filter(function (n) { return !reg || n !== reg.numero; }), hoje: ctx.hoje });
    // o manifesto em andamento não é "envio anterior" dos próprios pedidos; número repetido é barrado no próprio manifesto
    var proprio = reg ? reg.numero : manifesto.numero;
    var historico = (ctx.historico || []).filter(function (x) { return !proprio || x.manifesto !== proprio; });
    var itens = entrada.itens.map(function (i) {
      return { pedido: i.pedido, peso: i.peso, tipo: i.tipo, custo: i.custo, obs: i.obs || '', categoria: i.categoria || '', solicitante: i.solicitante || '',
        repeticaoCategoria: i.repeticaoCategoria || '', repeticaoTexto: i.repeticaoTexto || '', retirarErro: i.retirarErro || '', retornoMotivo: i.retornoMotivo || '', junto: Number(i.junto) || 0 };
    });
    // mesmo cliente e endereço: os pedidos de depois seguem o tipo do primeiro; por entrega, só o primeiro tem valor
    var entregas = frota ? itens.map(function (i, n) { return { principal: n, pedidos: [i.pedido], peso: i.peso }; }) : entregasDosItens(itens, ctx.juntos);
    itens.forEach(function (i, n) {
      var e = entregas[n], p = itens[e.principal];
      if (e.principal === n) { i.junto = 0; return; }
      i.junto = p.pedido; i.tipo = p.tipo; i.custo = p.tipo === 'TONELADA' ? p.custo : (typeof p.custo === 'number' ? 0 : p.custo);
      i.obs = ''; i.categoria = ''; i.solicitante = '';
    });
    var originais = marcarOriginais(itens, reg);
    var liberadas = reg ? liberacoes(itens, reg.itens, (reg.motorista.tipoVeiculo === 'MOTO') === motoboy) : [];
    // o que veio digitado na planilha e não mudou não pede agora as explicações que a tela pede num lançamento
    var daPlanilha = !!reg && reg.itens.some(function (x) { return x.motivoPlanilha !== undefined; });
    var avaliados = itens.map(function (i, n) {
      // um pedido que já estava no manifesto não vira "repetido" por causa de um envio feito depois dele
      var base = reg && originais[n] ? historico.filter(function (x) { return x.ordem < reg.ordem; }) : historico;
      var anteriores = enviosAnteriores(itens, n, base, manifesto.numero, entrada.data);
      var contaDoItem = liberadas[n] || ctx.conta;
      var e = entregas[n], juntoCom = e.principal === n ? 0 : itens[e.principal].pedido;
      var a = avaliarItem(i, { motoboy: motoboy, conta: contaDoItem, anteriores: anteriores, frota: frota, juntoCom: juntoCom, pesoEntrega: e.pedidos.length > 1 ? e.peso : 0, original: originais[n], jaNaPlanilha: daPlanilha && !!liberadas[n] });
      a.entrega = e;
      a.anteriores = anteriores; a.item = i; a.contaDoItem = contaDoItem; a.liberadaAntes = !!liberadas[n]; a.original = originais[n];
      i.valor = a.valor;
      return a;
    });
    var soma = arred(avaliados.reduce(function (s, a) { return s + (a.valor || 0); }, 0));
    var peso = arred(avaliados.reduce(function (s, a) { return s + (a.item.peso > 0 ? a.item.peso : 0); }, 0));
    var atual = { data: entrada.data, motorista: m, itens: itens, frete: reg ? reg.frete : soma };
    var composicao = !!reg && !!m && compararLancamento(reg, atual).composicao;
    // sem mudar pedidos nem motorista, o frete salvo continua; mudando, ele volta à soma
    var padrao = reg && !composicao ? reg.frete : soma;
    var frete = entrada.frete === undefined ? padrao : entrada.frete;
    var herda = !!reg && !composicao && frete === reg.frete;
    var motivoViagem = herda ? reg.motivoViagem : (entrada.motivoViagem || '');
    var contaViagem = herda ? reg.contaViagem : (ctx.contaViagem || ctx.conta);
    var viagem = frota
      ? { piso: null, acimaDoPiso: false, diferenca: null, pedeMotivo: false, bloqueado: false, pesoAcima: 0, problemas: [] }
      : avaliarViagem({ soma: soma, frete: frete, motivo: motivoViagem, tipoVeiculo: m && m.tipoVeiculo, peso: peso, conta: contaViagem });
    if (daPlanilha && herda && !motivoViagem) {
      viagem.pedeMotivo = false;
      viagem.problemas = viagem.problemas.filter(function (p) { return p.campo !== 'motivoViagem'; });
    }
    var mudancas = null, errosEdicao = [];
    if (reg && m) {
      atual.frete = frete;
      mudancas = compararLancamento(reg, atual);
      if (!mudancas.algo) errosEdicao.push({ texto: 'Nada foi alterado neste manifesto.' });
      else if (!explicacaoValida(entrada.motivoAlteracao, 'simples')) errosEdicao.push({ campo: 'motivoAlteracao', texto: 'Explique por que o manifesto está sendo alterado.' });
    }
    var errosManifesto = manifesto.problemas.slice();
    if (!m) errosManifesto.push({ texto: 'Escolha o motorista.' });
    avaliados.forEach(function (a) { a.problemas.forEach(function (p) { errosManifesto.push({ campo: p.campo, texto: 'Pedido ' + milhar(a.item.pedido) + ': ' + p.texto, provisoria: p.provisoria }); }); });
    if (!avaliados.length) errosManifesto.push({ texto: reg ? 'Adicione um pedido ou use "Excluir manifesto".' : 'Adicione pelo menos um pedido.' });
    return { manifesto: manifesto, avaliados: avaliados, soma: soma, peso: peso, frete: frete, viagem: viagem, errosManifesto: errosManifesto,
      motivoViagem: motivoViagem, contaViagem: contaViagem, mudancas: mudancas, errosEdicao: errosEdicao };
  }

  var NOMES_TIPO = { ENTREGA: 'Entrega', TONELADA: 'Tonelada', NOTURNA: 'Noturna', 'INTER ESTADUAL': 'Interestadual' };
  function dataBR(iso) { return String(iso || '').split('-').reverse().join('/'); }
  function descreverPedido(i) {
    return milhar(i.pedido) + ' (' + String(i.peso).replace('.', ',').replace(/^\d+/, milhar) + ' kg, ' + (NOMES_TIPO[i.tipo] || i.tipo) + ', ' + (i.valor === null || i.valor === undefined ? '—' : moeda(i.valor)) + ')';
  }
  function descreverMudancas(md) {
    var l = [];
    if (md.motorista) l.push('Motorista: de ' + md.motorista.antes.nome + ' (' + md.motorista.antes.tipoVeiculo + ') para ' + md.motorista.depois.nome + ' (' + md.motorista.depois.tipoVeiculo + ').');
    if (md.data) l.push('Data: de ' + dataBR(md.data.antes) + ' para ' + dataBR(md.data.depois) + '.');
    md.saiu.forEach(function (i) { l.push('Saiu o pedido ' + descreverPedido(i) + '.'); });
    md.entrou.forEach(function (i) { l.push('Entrou o pedido ' + descreverPedido(i) + '.'); });
    md.alterado.forEach(function (x) { l.push('Mudou o pedido ' + descreverPedido(x.antes) + ' para ' + descreverPedido(x.depois) + '.'); });
    if (md.frete) l.push('Frete: de ' + moeda(md.frete.antes) + ' para ' + (md.frete.depois === null ? '—' : moeda(md.frete.depois)) + '.');
    return l;
  }

  var api = {
    avaliarLancamento: avaliarLancamento, descreverMudancas: descreverMudancas, descreverPedido: descreverPedido, NOMES_TIPO: NOMES_TIPO, DIGITOS: DIGITOS,
    validarCancelamento: validarCancelamento, MOTIVO_RETIRADA: MOTIVO_RETIRADA, CATEGORIA_RETORNO: CATEGORIA_RETORNO, MOTIVOS_RETORNO: MOTIVOS_RETORNO, retirarPedidos: retirarPedidos, bloqueioDeEdicao: bloqueioDeEdicao, liberacoes: liberacoes, compararLancamento: compararLancamento,
    TIPOS_VEICULO: TIPOS_VEICULO, normalizarPlaca: normalizarPlaca, validarMotorista: validarMotorista, validarManifesto: validarManifesto, dataLimite: dataLimite, validarNovoPedido: validarNovoPedido,
    REGRAS: REGRAS, TIPOS: TIPOS, textosDosAlertas: textosDosAlertas, TIPOS_DE_ERRO: config.tiposDeErro, GRUPOS_DO_QUE_ACONTECEU: config.gruposDoQueAconteceu, soTrocaDeProvisorio: soTrocaDeProvisorio, problemaDoTipoDeErro: problemaDoTipoDeErro, textoTrocaParaTonelada: textoTrocaParaTonelada, milhar: milhar, moeda: moeda, arred: arred, lerNumero: lerNumero, lerSoma: lerSoma, viagensPorCarro: viagensPorCarro, mensagemDeViagens: mensagemDeViagens, pisoDoVeiculo: pisoDoVeiculo, sugerirTipo: sugerirTipo,
    custoPadrao: custoPadrao, valorDoItem: valorDoItem, explicacaoValida: explicacaoValida, avaliarItem: avaliarItem,
    enviosAnteriores: enviosAnteriores, avaliarViagem: avaliarViagem, podeEscolherTipo: podeEscolherTipo, entregasDosItens: entregasDosItens
  };
  return api;
}

/** Valores de Config.js que as regras usam (a tarifa é a mais recente). */
function configRegrasLancamento_() {
  var t = CONFIG.FRETE.TARIFAS[CONFIG.FRETE.TARIFAS.length - 1], l = CONFIG.LANCAMENTO;
  return { tonelada: t.tonelada, entregaBase: t.entregaBase, entregaMax: t.entregaMax, motoboyMinimo: t.motoboyMinimo,
    pesoCorteTonelada: l.PESO_CORTE_TONELADA, tolerancia: l.TOLERANCIA, capacidadeKg: l.CAPACIDADE_KG, contaAutorizada: l.CONTA_AUTORIZADA, digitos: l.DIGITOS, diasAFrente: l.DIAS_A_FRENTE, provisorio: l.MOTORISTA_PROVISORIO, tiposDeErro: l.AJUSTES_DA_OPERACAO.concat(l.ERROS_DE_LANCAMENTO),
    gruposDoQueAconteceu: [{ grupo: 'Ajuste da operação (não é erro)', opcoes: l.AJUSTES_DA_OPERACAO }, { grupo: 'Erro de lançamento', opcoes: l.ERROS_DE_LANCAMENTO }] };
}

function regrasLancamento_() { return criarRegrasLancamento_(configRegrasLancamento_()); }
