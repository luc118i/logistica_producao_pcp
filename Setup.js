/**
 * Funções para rodar no editor do Apps Script, nesta ordem:
 *   1. conferirPlanilha     só lê: mostra as fórmulas, a última linha usada e o que pode atrapalhar a gravação
 *   2. setup                cria as abas APP_* e LOG_APP e as colunas novas delas (nada é alterado nas outras). Rode de novo após atualizar.
 *   3. importarMotoristas   preenche a APP_MOTORISTAS (só se estiver vazia) para você revisar
 * Antes: propriedades de script PLANILHA_ID (use primeiro uma CÓPIA) e CONTROLE_PLANILHA_ID.
 */
function setup() {
  exigirDono_();
  var ss = planilha_(), msg = [];
  var criar = function (nome, campos, oculta) {
    if (ss.getSheetByName(nome)) return;
    criarAba_(nome, campos, oculta);
    msg.push('Aba ' + nome + ' criada.');
  };
  criar(CONFIG.ABA_MOTORISTAS, CAMPOS_MOTORISTA);
  criar(CONFIG.ABA_LANCAMENTOS, CAMPOS_LANCAMENTO);
  criar(CONFIG.ABA_FILA, CAMPOS_FILA);
  criar(CONFIG.ABA_LOG, [{ titulo: 'Quando' }, { titulo: 'Evento' }, { titulo: 'Usuário' }, { titulo: 'Detalhe' }], true);
  criar(CONFIG.ABA_OCORRENCIAS, CAMPOS_OCORRENCIA);
  criar(CONFIG.ABA_PEDIDOS_FORA, CAMPOS_PEDIDO_FORA);
  criar(CONFIG.ABA_PROGRAMACAO, CAMPOS_PROGRAMACAO);
  if (!ss.getSheetByName(CONFIG.ABA_RESUMO)) { ss.insertSheet(CONFIG.ABA_RESUMO); msg.push('Aba ' + CONFIG.ABA_RESUMO + ' criada.'); }
  [[CONFIG.ABA_MOTORISTAS, CAMPOS_MOTORISTA], [CONFIG.ABA_LANCAMENTOS, CAMPOS_LANCAMENTO], [CONFIG.ABA_FILA, CAMPOS_FILA], [CONFIG.ABA_OCORRENCIAS, CAMPOS_OCORRENCIA], [CONFIG.ABA_PEDIDOS_FORA, CAMPOS_PEDIDO_FORA], [CONFIG.ABA_PROGRAMACAO, CAMPOS_PROGRAMACAO]].forEach(function (a) {
    var novas = repoCompletarColunas_(a[0], a[1]);
    if (novas.length) msg.push('Colunas criadas na ' + a[0] + ': ' + novas.join(', ') + '.');
  });
  // as abas do sistema e a CONFIG ficam fora da vista (o app lê e grava do mesmo jeito)
  var ocultas = ss.getSheets().filter(function (s) {
    var n = s.getName();
    return (/^APP_/.test(n) || n === CONFIG.ABA_LOG || n === CONFIG.LANCAMENTO.FICTICIOS.ABA) && !s.isSheetHidden();
  });
  var feitas = [], protegidas = [];
  ocultas.forEach(function (s) {
    // aba protegida contra esta conta recusa: segue para as outras e diz qual foi
    try { s.hideSheet(); SpreadsheetApp.flush(); feitas.push(s.getName()); }
    catch (e) { protegidas.push(s.getName()); }
  });
  if (feitas.length) msg.push('Abas ocultadas: ' + feitas.join(', ') + '.');
  if (protegidas.length) msg.push('Não consegui ocultar (aba protegida): ' + protegidas.join(', ') + '. Oculte pela conta dona da planilha ou libere ' + Session.getEffectiveUser().getEmail() + ' na proteção.');
  msg.push(atualizarBaseDeErros());
  var devolvidos = lancComTrava_(function () { return filaConciliar_(lancLer_().grupos, usuario_()); });
  if (devolvidos) msg.push('Fila: ' + devolvidos + ' motorista(s) de manifesto excluído ou alterado voltaram a esperar.');
  if (!msg.length) msg.push('Nada a criar: as abas já existem.');
  msg.push('Planilha: ' + ss.getName());
  console.log(msg.join('\n'));
  return msg.join('\n');
}

/** Só lê. Diz se a ENTREGA & TONELADA 2 está pronta para receber lançamentos. */
function conferirPlanilha() {
  exigirDono_();
  var ss = planilha_(), lida = repoLerEntregas_(), msg = ['Planilha: ' + ss.getName()];
  var pedidos = lida.linhas.filter(function (l) { return l._pedido; });
  var ultimo = pedidos.length ? pedidos[pedidos.length - 1]._linha : CONFIG.PRIMEIRA_LINHA - 1;
  var maximo = lida.sheet.getMaxRows();
  msg.push('Linhas de frete: ' + pedidos.length + ' · última na linha ' + ultimo + ' · a aba tem ' + maximo + ' linhas.');
  var soltas = lida.linhas.filter(function (l) { return l._linha > ultimo && !l._vazia; });
  if (soltas.length) msg.push('Células soltas depois do último pedido (a gravação pula essas linhas): ' + soltas.map(function (l) { return l._linha; }).join(', ') + '.');
  ['mes', 'valor'].forEach(function (c) {
    msg.push('Fórmula de ' + CONFIG.COLUNAS_LIDAS[c] + ' (linha 2): ' + (lida.sheet.getRange(2, lida.mapa[c]).getFormula() || 'NÃO HÁ FÓRMULA'));
  });
  try {
    var limite = limiteDasFormulas_(lida);
    msg.push(limite === Infinity ? 'As fórmulas não têm linha final: linhas novas são calculadas.'
      : 'ATENÇÃO: as fórmulas param na linha ' + limite + ' (restam ' + Math.max(0, limite - ultimo) + ' linhas). Depois disso a tela recusa o lançamento.');
  } catch (e) { msg.push('ATENÇÃO: ' + e.message); }
  var ficticios = lancFicticios_();
  msg.push('Fictícios na aba ' + CONFIG.LANCAMENTO.FICTICIOS.ABA + ': ' + (ficticios.length ? ficticios.map(function (f) { return f.placa + ' = ' + f.tipoVeiculo; }).join(', ') : 'NENHUM'));
  var modelo = Math.min(ultimo + 1, maximo);
  ['responsavel', 'tipo', 'motorista'].forEach(function (c) {
    var regra = lida.sheet.getRange(modelo, lida.mapa[c]).getDataValidation();
    msg.push('Lista da coluna ' + CONFIG.COLUNAS_ESCRITAS[c] + ' (linha ' + modelo + '): ' +
      (regra ? String(regra.getCriteriaType()) + (regra.getAllowInvalid() ? ', aceita outros valores' : ', RECUSA outros valores') : 'sem validação'));
  });
  console.log(msg.join('\n'));
  return msg.join('\n');
}

/**
 * Monta o cadastro de motoristas para revisão. Só fica "Sim" quem tem no controle um apelido igual a um nome
 * usado na coluna Motorista nos últimos 90 dias e aceito pela lista dessa coluna; o resto entra como "Revisar" e não aparece na tela.
 * Não roda se a aba já tiver linhas.
 */
function importarMotoristas() {
  exigirDono_();
  if (repoLerMotoristas_().length) throw new Error('A ' + CONFIG.ABA_MOTORISTAS + ' já tem linhas. Para não apagar a sua revisão, nada foi importado.');
  var corte = somarDias(agoraTexto_('yyyy-MM-dd'), -90), naPlanilha = {};
  repoLerEntregas_().linhas.forEach(function (l) {
    if (l._pedido && l.motorista && l.data >= corte) naPlanilha[l.motorista] = (naPlanilha[l.motorista] || 0) + 1;
  });
  // o mesmo nome escrito de jeitos diferentes: fica a grafia mais usada
  var porChave = {};
  Object.keys(naPlanilha).sort(function (a, b) { return naPlanilha[b] - naPlanilha[a]; }).forEach(function (n) {
    var k = normalizar(n); if (!porChave[k]) porChave[k] = n;
  });
  var capacidades = capacidadesDaFila_(), usados = {}, lista = [];
  var aceita = aceitaNaColunaMotorista_();
  var fora = 'Nome fora da lista da coluna Motorista: acrescente na planilha ou corrija';
  repoLerTerceirosDoControle_().filter(function (t) { return terceiroAtivo_(t.ativo); }).forEach(function (t) {
    var nomePlanilha = porChave[normalizar(t.apelido)];
    if (nomePlanilha) usados[normalizar(t.apelido)] = true;
    var placas = String(t.placas || '').split('/').map(function (p) { return p.trim(); }).filter(String);
    (placas.length ? placas : ['']).forEach(function (p) {
      var nome = nomePlanilha || t.apelido, aceito = aceita(nome);
      lista.push({ nome: nome, placa: p, tipoVeiculo: lancTipoVeiculo_(t.tipo, t.apelido), capacidade: capacidades[placaChave(p)] || '',
        ativo: nomePlanilha && aceito ? 'Sim' : 'Revisar', nomeCadastro: t.apelido,
        origem: !aceito ? fora : nomePlanilha ? 'Cadastro do controle + coluna Motorista' : 'Só no cadastro do controle: confira o nome' });
    });
  });
  Object.keys(porChave).filter(function (k) { return !usados[k]; }).forEach(function (k) {
    lista.push({ nome: porChave[k], placa: '', tipoVeiculo: lancTipoVeiculo_('', porChave[k]), capacidade: '', ativo: 'Revisar', nomeCadastro: '',
      origem: aceita(porChave[k]) ? 'Só na coluna Motorista: informe placa e tipo' : fora });
  });
  if (!lista.length) throw new Error('Não encontrei motoristas para importar.');
  repoAnexarMotoristas_(lista);
  var ativos = lista.filter(function (m) { return m.ativo === 'Sim'; }).length;
  var msg = lista.length + ' linhas criadas na ' + CONFIG.ABA_MOTORISTAS + ': ' + ativos + ' com "Sim" e ' + (lista.length - ativos) + ' com "Revisar".';
  console.log(msg);
  return msg;
}

/** Capacidade por placa, tirada da aba "Fila" (colunas Peso e Placa). Sem a aba, segue sem capacidade. */
function capacidadesDaFila_() {
  var sh = planilha_().getSheets().filter(function (s) { return normalizar(s.getName()) === 'FILA'; })[0], mapa = {};
  if (!sh) return mapa;
  var v = sh.getDataRange().getValues(), cab = -1, iPeso = -1, iPlaca = -1;
  for (var i = 0; i < v.length && cab < 0; i++) {
    var nomes = v[i].map(function (c) { return normalizar(c); });
    if (nomes.indexOf('PESO') >= 0 && nomes.indexOf('PLACA') >= 0) { cab = i; iPeso = nomes.indexOf('PESO'); iPlaca = nomes.indexOf('PLACA'); }
  }
  if (cab < 0) return mapa;
  v.slice(cab + 1).forEach(function (l) {
    var placa = placaChave(l[iPlaca]), peso = numeroBR(l[iPeso]);
    if (placa && peso > 0) mapa[placa] = peso;
  });
  return mapa;
}

function terceiroAtivo_(v) {
  return ['NAO', 'N', 'INATIVO', 'FALSE', 'FALSO', '0'].indexOf(normalizar(v)) < 0;
}
