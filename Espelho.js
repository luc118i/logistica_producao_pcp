/**
 * Copia cada viagem para as abas da equipe: PROGRAMAÇÃO (o quadro, colunas da direita) e Roteirização 2 (o
 * histórico). É o único arquivo que escreve nelas.
 *
 * Regras de escrita:
 *   · só as colunas de CONFIG.ESPELHO, achadas pelo cabeçalho; total do quadro (fórmula), colunas ocultas, Hora e o
 *     resto das abas nunca são tocados; nenhuma linha é apagada;
 *   · viagem nova entra numa linha vazia ou depois da última do histórico. No quadro, o dia mais antigo em aberto fica
 *     em cima e o mais novo embaixo; quem limpa o dia e sobe as linhas é a equipe, à mão;
 *   · só é alterada ou limpa a linha que o sistema escreveu e que continua com os mesmos dados. Linha digitada ou
 *     alterada à mão, ou apagada (o quadro limpo no fim do dia), fica como está, e a tela avisa;
 *   · manifesto que já está na aba não é escrito de novo.
 * O que foi escrito fica na coluna "Cópia nas abas" da APP_PROGRAMACAO.
 */

/** Campos que, se mudados à mão, impedem a tela de mexer na linha. Observação e roteirizador a equipe pode anotar. */
var ESPELHO_ESSENCIAIS = ['data', 'placa', 'd', 'd1', 'd3', 'rota', 'peso'];
var ESPELHO_LIVRES = ['roteirizador', 'observacao'];

function espelhoValor_(v, campo) {
  if (v === null || v === undefined) v = '';
  if (campo === 'data') return valorDaEntrega_(v, 'data');
  if (campo === 'd' || campo === 'd1' || campo === 'd3' || campo === 'peso' || campo === 'manifesto' || campo === 'total') {
    if (v === '') return '';
    var n = typeof v === 'number' ? v : numeroBR(v);
    return n === null ? String(v).trim() : (n ? Math.round(n * 100) / 100 : '');
  }
  var t = String(v).replace(/^'/, '').trim();
  return campo === 'observacao' ? t : normalizar(t).replace(/ /g, '');
}

/** Onde estão as colunas. No quadro há outras tabelas na mesma linha: só vale o que vem a partir de PLACA (ou DATA). */
function espelhoMapa_(sh, alvo) {
  var cab = sh.getRange(alvo.CABECALHO, 1, 1, Math.max(sh.getLastColumn(), 1)).getDisplayValues()[0].map(function (c) { return normalizar(c); });
  var inicio = cab.indexOf(normalizar(alvo.COLUNAS[alvo.ANCORA])), mapa = {}, faltando = [];
  Object.keys(alvo.COLUNAS).forEach(function (c) {
    var i = inicio < 0 ? -1 : cab.indexOf(normalizar(alvo.COLUNAS[c]), inicio);
    if (i < 0) faltando.push(alvo.COLUNAS[c]); else mapa[c] = i + 1;
  });
  if (faltando.length) throw new Error('a aba ' + alvo.ABA + ' está sem as colunas ' + faltando.join(', ') + ' na linha ' + alvo.CABECALHO);
  return mapa;
}

/** Lê uma vez as colunas usadas. `linhas`: {n, valores: {campo: valor cru}} a partir de `primeira`. */
function espelhoLer_(sh, mapa, primeira, ultima) {
  if (ultima < primeira) return [];
  var colunas = Object.keys(mapa).map(function (c) { return mapa[c]; });
  var de = Math.min.apply(null, colunas), ate = Math.max.apply(null, colunas);
  return sh.getRange(primeira, de, ultima - primeira + 1, ate - de + 1).getValues().map(function (v, i) {
    var o = {};
    Object.keys(mapa).forEach(function (c) { o[c] = v[mapa[c] - de]; });
    return { n: primeira + i, valores: o };
  });
}

/** A linha está livre se não tem nada nas colunas que a tela escreve (o total do quadro é fórmula e não conta). */
function espelhoVazia_(l) {
  return Object.keys(l.valores).every(function (c) { return c === 'total' || String(l.valores[c] == null ? '' : l.valores[c]).trim() === ''; });
}

/** Os itens que a validação da célula oferece: digitados na regra ou vindos de um intervalo. null = não é uma lista. */
function espelhoLista_(regra) {
  if (!regra) return null;
  try {
    var tipo = String(regra.getCriteriaType()), v = regra.getCriteriaValues()[0];
    if (tipo === 'VALUE_IN_LIST') return v || [];
    if (tipo === 'VALUE_IN_RANGE' && v) return [].concat.apply([], v.getDisplayValues()).filter(function (x) { return String(x).trim() !== ''; });
  } catch (e) { console.error('Lista da célula indisponível: ' + e); }
  return null;
}

/** "Lucas Inacio" e "LUCAS INACIO", "JHV9H16" e "JHV-9H16": o mesmo item, escrito como está na lista. undefined = não há. */
function espelhoItem_(lista, valor) {
  var chave = function (t) { return normalizar(t).toLowerCase().replace(/[^a-z0-9]/g, ''); };
  var igual = lista.filter(function (x) { return normalizar(x) === normalizar(valor); })[0];
  return igual !== undefined ? igual : lista.filter(function (x) { return chave(x) !== '' && chave(x) === chave(valor); })[0];
}

/**
 * Escreve uma célula respeitando a validação dela. Onde a regra recusa o que não aceita, a gravação é conferida na hora:
 * sem isso o Google só reclama no fim, sem dizer a aba nem a coluna, e a cópia inteira fica pela metade.
 * @return false se a célula recusou o valor (ela fica em branco)
 */
function espelhoCelula_(sh, linha, coluna, campo, valor) {
  var celula = sh.getRange(linha, coluna);
  if (campo === 'total' && celula.getFormula()) return true;   // onde há fórmula, ela continua somando
  if (valor === '' || valor === null) { celula.setValue(''); return true; }
  var v = campo === 'data' ? paraCelula_(valor, 'data') : valor;
  var regra = celula.getDataValidation(), restrita = !!regra && !regra.getAllowInvalid();
  var lista = campo === 'data' ? null : espelhoLista_(regra);
  if (lista && lista.length) {
    var item = espelhoItem_(lista, valor);
    if (item === undefined) { if (restrita) { celula.setValue(''); return false; } }
    else if (typeof v === 'string') v = item;
  }
  var escrito = typeof v === 'string' ? textoSeguro(v, 300) : v;
  if (!restrita) { celula.setValue(escrito); return true; }
  try { celula.setValue(escrito); SpreadsheetApp.flush(); return true; }
  catch (e) {
    try { celula.setValue(''); SpreadsheetApp.flush(); } catch (e2) { console.error('Não consegui limpar a célula recusada: ' + e2); }
    return false;
  }
}

/** O que ficou de fato na linha: os campos recusados ficaram em branco, e é assim que a próxima conferência deve vê-los. */
function espelhoSemRecusados_(desejado, recusados) {
  var o = Object.assign({}, desejado);
  recusados.forEach(function (c) { o[c] = ''; });
  return o;
}

function espelhoEscrever_(sh, mapa, linha, desejado, antes, atual) {
  var recusados = [];
  Object.keys(mapa).forEach(function (c) {
    var valor = desejado ? desejado[c] : '';
    // anotação feita à mão em observação ou roteirizador não é apagada nem trocada
    if (ESPELHO_LIVRES.indexOf(c) >= 0 && atual) {
      var digitado = espelhoValor_(atual[c], c);
      if (digitado !== '' && (!antes || digitado !== espelhoValor_(antes[c], c))) return;
    }
    if (!espelhoCelula_(sh, linha, mapa[c], c, valor)) recusados.push(c);
  });
  return recusados;
}

/** {manifesto: data} do que o sistema conhece; o que foi digitado à mão é procurado no histórico. */
function espelhoDatas_(grupos, linhas) {
  var datas = {};
  CONFIG.ESPELHO.filter(function (a) { return !a.BLOCOS; }).forEach(function (alvo) {
    try {
      var sh = planilha_().getSheetByName(alvo.ABA);
      if (!sh) return;
      var mapa = espelhoMapa_(sh, alvo);
      espelhoLer_(sh, { data: mapa.data, manifesto: mapa.manifesto }, alvo.CABECALHO + 1, sh.getLastRow()).forEach(function (l) {
        var n = espelhoValor_(l.valores.manifesto, 'manifesto'), d = espelhoValor_(l.valores.data, 'data');
        if (n && /^\d{4}-\d\d-\d\d$/.test(d)) datas[n] = d;
      });
    } catch (e) { console.error('Datas do histórico indisponíveis: ' + e); }
  });
  Object.keys(grupos).forEach(function (n) { datas[n] = grupos[n].atual.data; });
  progFrotaAtiva_(linhas).forEach(function (l) { datas[l.manifesto] = l.data; });
  return datas;
}

/**
 * Em qual quadro entra uma viagem nova: 0 = de cima, 1 = de baixo. Quando o quadro já não separa os dias como
 * deveria (falta a equipe subir as linhas), a viagem entra mesmo assim e a tela avisa.
 */
function espelhoBloco_(data, manifesto, porBloco, datas) {
  var dias = porBloco.map(function (linhas) {
    return linhas.map(function (l) {
      var n = espelhoValor_(l.valores.manifesto, 'manifesto');
      return n && n !== manifesto ? datas[n] || '' : '';
    }).filter(String).sort();
  });
  var cima = dias[0], baixo = dias[1], mistura = 'Confira o quadro: ';
  var r = function (bloco, aviso) { return { bloco: bloco, aviso: aviso ? mistura + aviso : '' }; };
  var br = function (d) { return d.split('-').reverse().join('/'); };
  var embaixo = function () {
    var outro = baixo.filter(function (d) { return d !== data; })[0];
    return r(1, outro ? 'as linhas de baixo ficaram com ' + br(outro) + ' e ' + br(data) + '. Falta subir o dia mais antigo.' : '');
  };
  if (cima.length) {
    if (data === cima[0]) return r(0);
    if (data > cima[0]) return embaixo();
    return r(0, br(data) + ' é mais antigo que o que está em cima (' + br(cima[0]) + ').');
  }
  // em cima não há data conhecida: já limparam e ainda não subiram, ou o quadro está vazio
  if (baixo.length && data >= baixo[0]) return embaixo();
  return r(0);
}

/**
 * Leva uma aba ao estado desejado de um manifesto.
 * @param desejado a viagem, ou null se ela foi excluída
 * @param antes o que o sistema escreveu da última vez, ou null
 * @param datas {manifesto: data}, para separar os dias no quadro
 * @return {{escrito: Object|null, aviso: string}}  `escrito`: o que fica guardado para a próxima comparação
 */
function espelhoNaAba_(alvo, manifesto, desejado, antes, datas) {
  var sh = planilha_().getSheetByName(alvo.ABA);
  if (!sh) return { escrito: antes, aviso: '' };
  var mapa = espelhoMapa_(sh, alvo), linhas = [];
  var blocos = alvo.BLOCOS || [[alvo.CABECALHO + 1, Math.max(sh.getLastRow(), alvo.CABECALHO)]];
  blocos.forEach(function (b) { linhas = linhas.concat(espelhoLer_(sh, mapa, b[0], Math.min(b[1], sh.getMaxRows()))); });
  var achadas = linhas.filter(function (l) { return espelhoValor_(l.valores.manifesto, 'manifesto') === manifesto; });
  var nome = 'na aba ' + alvo.ABA, recusa = function (campos, linha) {
    return campos.length ? 'A validação da planilha ' + nome + ' (linha ' + linha + ') não aceitou: ' + campos.map(function (c) { return alvo.COLUNAS[c] + ' "' + desejado[c] + '"'; }).join(', ') + '. O campo ficou em branco.' : '';
  };
  if (!achadas.length) {
    if (!desejado) return { escrito: null, aviso: '' };
    if (antes) return { escrito: antes, aviso: 'A linha do manifesto ' + manifesto + ' foi apagada ' + nome + ': não coloquei de novo.' };
    var destino, avisoDoDia = '';
    if (alvo.BLOCOS) {
      var porBloco = alvo.BLOCOS.map(function (b) { return linhas.filter(function (l) { return l.n >= b[0] && l.n <= b[1]; }); });
      var escolha = espelhoBloco_(desejado.data, manifesto, porBloco, datas || {});
      var livre = porBloco[escolha.bloco].filter(espelhoVazia_)[0];
      // quadro cheio não transborda para o outro, para não misturar os dias
      if (!livre) return { escrito: null, aviso: 'Não há linha livre no quadro de ' + (escolha.bloco ? 'baixo' : 'cima') + ' ' + nome + ': o manifesto ' + manifesto + ' não foi copiado para ela.' };
      destino = livre.n; avisoDoDia = escolha.aviso;
    } else {
      destino = linhas.reduce(function (u, l) { return ['data', 'placa', 'manifesto'].some(function (c) { return String(l.valores[c] == null ? '' : l.valores[c]).trim() !== ''; }) ? l.n : u; }, alvo.CABECALHO) + 1;
      if (destino > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 1);
    }
    var fora = espelhoEscrever_(sh, mapa, destino, desejado, null, null);
    return { escrito: espelhoSemRecusados_(desejado, fora), aviso: [recusa(fora, destino), avisoDoDia].filter(String).join(' ') };
  }
  if (achadas.length > 1) return { escrito: antes, aviso: 'O manifesto ' + manifesto + ' aparece ' + achadas.length + ' vezes ' + nome + ': não alterei nenhuma linha.' };
  var atual = achadas[0], base = antes || desejado;
  var igual = !!base && ESPELHO_ESSENCIAIS.every(function (c) { return !(c in mapa) || espelhoValor_(atual.valores[c], c) === espelhoValor_(base[c], c); });
  if (!igual) {
    return { escrito: antes, aviso: 'O manifesto ' + manifesto + (antes ? ' foi alterado à mão ' : ' já estava digitado ') + nome + ': não sobrescrevi.' };
  }
  // digitado à mão com os mesmos dados: passa a ser acompanhado, sem reescrever; excluir não limpa o que não é da tela
  if (!antes) return { escrito: desejado, aviso: '' };
  if (!desejado) { espelhoEscrever_(sh, mapa, atual.n, desejado, antes, atual.valores); return { escrito: desejado, aviso: '' }; }
  var recusados = espelhoEscrever_(sh, mapa, atual.n, desejado, antes, atual.valores);
  return { escrito: espelhoSemRecusados_(desejado, recusados), aviso: recusa(recusados, atual.n) };
}

/** Como a viagem deve aparecer nas abas; null = excluída. */
function espelhoViagem_(manifesto, grupos, linhas) {
  var g = grupos[manifesto], v = null, data = '';
  var frota = progFrotaAtiva_(linhas).filter(function (l) { return l.manifesto === manifesto; })[0];
  if (frota) data = frota.data; else if (g && g.atual.situacao !== 'Cancelado') data = g.atual.data;
  if (!data) return null;
  v = progViagens_(data, grupos, linhas, progInfoPedidos_()).filter(function (x) { return x.manifesto === manifesto; })[0];
  return v ? {
    data: data, placa: v.placa, d: v.d || '', d1: v.d1 || '', d3: v.d3 || '', total: v.entregas, rota: v.rota, manifesto: manifesto, peso: v.peso,
    roteirizador: v.responsavel, observacao: String(v.observacao || '').replace(/^'/, '')
  } : null;
}

/**
 * Copia o estado atual de um manifesto para as abas. Chamada sob a trava, depois de a viagem já estar salva: uma
 * falha aqui não desfaz nada, vira aviso na tela e linha no LOG_APP.
 * @return {string[]} avisos para a tela
 */
function espelharViagem_(manifesto, usuario) {
  var avisos = [];
  try {
    if (!repoProgramacaoPronta_()) return avisos;
    var alvos = CONFIG.ESPELHO.filter(function (a) { return a.ATIVA !== false && !!planilha_().getSheetByName(a.ABA); });
    if (!alvos.length) return avisos;
    var linhas = repoLerProgramacao_(), grupos = lancLer_().grupos;
    var desejado = espelhoViagem_(manifesto, grupos, linhas);
    var guarda = linhas.filter(function (l) { return l.manifesto === manifesto && l.situacao !== PROG_EXCLUIDA; })[0] ||
      linhas.filter(function (l) { return l.manifesto === manifesto; }).pop();
    var copia = {};
    try { copia = guarda && guarda.espelho ? JSON.parse(guarda.espelho) : {}; } catch (e) { copia = {}; }
    var datas = desejado && alvos.some(function (a) { return a.BLOCOS && !copia[a.ABA]; }) ? espelhoDatas_(grupos, linhas) : {};
    alvos.forEach(function (alvo) {
      try {
        var r = espelhoNaAba_(alvo, manifesto, desejado, copia[alvo.ABA] || null, datas);
        copia[alvo.ABA] = r.escrito;
        if (r.aviso) avisos.push(r.aviso);
      } catch (e) {
        avisos.push('Não consegui copiar o manifesto ' + manifesto + ' para a aba ' + alvo.ABA + ': ' + (e && e.message || e));
      }
    });
    if (!guarda) {
      repoSalvarProgramacao_({ id: 'm' + manifesto, origem: PROG_LANCAMENTO, manifesto: manifesto, situacao: 'Ativa', espelho: JSON.stringify(copia), atualizadoEm: agoraTexto_(), atualizadoPor: usuario }, null);
    } else {
      repoSalvarProgramacao_(Object.assign({}, guarda, { espelho: JSON.stringify(copia) }), guarda);
    }
    SpreadsheetApp.flush();
  } catch (e) {
    avisos.push('A entrega foi salva, mas não consegui copiá-la para as abas: ' + (e && e.message || e));
  }
  if (avisos.length) registrarLog_('AVISO cópia nas abas', usuario, 'manifesto ' + manifesto + ': ' + avisos.join(' | '));
  return avisos;
}
