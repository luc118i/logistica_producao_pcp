/**
 * Imita o que o código usa do Apps Script, com planilhas em memória, para rodar o código REAL (inclusive o que grava
 * na ENTREGA & TONELADA 2) fora do Google. Dados fictícios. Não vai para o Apps Script (.claspignore).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const z = (n) => String(n).padStart(2, '0');
function formatarData(d, formato) {
  const mapa = { yyyy: d.getFullYear(), MM: z(d.getMonth() + 1), dd: z(d.getDate()), HH: z(d.getHours()), mm: z(d.getMinutes()), ss: z(d.getSeconds()) };
  return formato.replace(/yyyy|MM|dd|HH|mm|ss/g, (k) => mapa[k]);
}

/** Uma aba: `celulas[l][c]` (0-based), fórmulas e listas suspensas à parte. */
function criarAba(nome, linhas, opcoes = {}) {
  let largura = Math.max(opcoes.colunas || 0, ...linhas.map((l) => l.length), 1);
  const completa = (l) => Array.from({ length: largura }, (_, c) => (l && l[c] !== undefined && l[c] !== null ? l[c] : ''));
  const aba = {
    nome, celulas: linhas.map(completa), formulas: opcoes.formulas || {}, validacoes: opcoes.validacoes || {},
    colunasEscritas: new Set(), linhasEscritas: new Set(), falhas: [], escritas: 0,
    getName: () => nome,
    getMaxRows: () => aba.celulas.length,
    getMaxColumns: () => largura,
    insertColumnsAfter(c, n) { largura += n; aba.celulas.forEach((l) => l.splice(c, 0, ...Array(n).fill(''))); },
    clearContents() { aba.celulas = aba.celulas.map(() => Array(largura).fill('')); },
    getLastColumn() { for (let c = largura - 1; c >= 0; c--) if (aba.celulas.some((l) => l[c] !== '')) return c + 1; return 0; },
    getLastRow() {
      for (let i = aba.celulas.length - 1; i >= 0; i--) if (aba.celulas[i].some((v) => v !== '')) return i + 1;
      return 0;
    },
    insertRowsAfter(linha, n) { aba.celulas.splice(linha, 0, ...Array.from({ length: n }, () => completa([]))); },
    deleteRows(linha, n) { aba.celulas.splice(linha - 1, n); },
    appendRow(v) { const i = aba.getLastRow(); aba.celulas[i] = completa(v); },
    setFrozenRows() {}, hideSheet() { this.oculta = true; return this; }, isSheetHidden() { return !!this.oculta; },
    getDataRange: () => aba.getRange(1, 1, Math.max(aba.getLastRow(), 1), largura),
    getRange(linha, coluna, nl = 1, nc = 1) {
      const listaDe = (l, c) => { const r = aba.validacoes[c]; return r ? (r.porLinha && r.porLinha[l]) || r.lista : null; };
      const regraDe = (l, c) => { const lista = listaDe(l, c); if (!lista) return null; const faixaDaLista = aba.validacoes[c].intervalo; return { copy: () => { let itens = lista; const b = { requireValueInList: (x) => { itens = x.slice(); return b; }, build: () => ({ itens }) }; return b; }, getAllowInvalid: () => !aba.validacoes[c].recusa, getCriteriaType: () => (faixaDaLista ? 'VALUE_IN_RANGE' : 'VALUE_IN_LIST'), getCriteriaValues: () => [faixaDaLista ? { getDisplayValues: () => lista.map((x) => [x]).concat([['']]) } : lista.slice()] }; };
      if (linha < 1 || coluna < 1 || nl < 1 || nc < 1 || linha + nl - 1 > Math.max(aba.celulas.length, 1)) throw new Error('intervalo fora da aba ' + nome + ': ' + [linha, coluna, nl, nc]);
      const ler = () => Array.from({ length: nl }, (_, i) => Array.from({ length: nc }, (_, j) => { const v = (aba.celulas[linha - 1 + i] || [])[coluna - 1 + j]; return v === undefined ? '' : v; }));
      const faixa = {
        getRow: () => linha,
        getValues: ler,
        getDisplayValues: () => ler().map((l) => l.map((v) => String(v))),
        setValues(valores) {
          aba.escritas++;
          if (aba.falhas.includes(aba.escritas)) throw new Error('falha simulada na escrita');
          if (valores.length !== nl || valores[0].length !== nc) throw new Error('tamanho diferente do intervalo');
          valores.forEach((l, i) => l.forEach((v, j) => {
            if (!aba.celulas[linha - 1 + i]) aba.celulas[linha - 1 + i] = completa([]);
            const r = aba.validacoes[coluna + j];
            if (r && r.recusa && v !== '' && !listaDe(linha + i, coluna + j).includes(v)) throw new Error('A célula recusa o valor "' + v + '"');
            aba.celulas[linha - 1 + i][coluna - 1 + j] = typeof v === 'string' ? v.replace(/^'/, '') : v;
            aba.colunasEscritas.add(coluna + j); aba.linhasEscritas.add(linha + i);
          }));
          return faixa;
        },
        setValue: (v) => faixa.setValues([[v]]),
        setNumberFormats: () => faixa, setFontWeight: () => faixa,
        getFormula: () => aba.formulas[linha + ',' + coluna] || '',
        getDataValidation: () => regraDe(linha, coluna),
        setDataValidation(regra) {
          const r = aba.validacoes[coluna];
          if (r.protegida) throw new Error('célula protegida');
          r.porLinha = r.porLinha || {};
          for (let i = 0; i < nl; i++) r.porLinha[linha + i] = regra.itens;
          return faixa;
        },
        getDataValidations: () => Array.from({ length: nl }, (_, i) => Array.from({ length: nc }, (_, k) => regraDe(linha + i, coluna + k)))
      };
      return faixa;
    }
  };
  return aba;
}

function criarPlanilha(nome, abas) {
  const lista = abas.slice();
  return {
    getName: () => nome,
    getSpreadsheetTimeZone: () => 'FUSO-DA-PLANILHA',
    getSheets: () => lista,
    getSheetByName: (n) => lista.find((a) => a.nome === n) || null,
    insertSheet(n) { const a = criarAba(n, Array.from({ length: 50 }, () => []), { colunas: 30 }); lista.push(a); return a; }
  };
}

const CABECALHO = ['Responsável', 'DATA', 'MÊS', 'PEDIDO', 'PESO', 'Custo por', 'TIPO', 'VALOR', 'MANIFESTO', 'Motorista', '', 'Valor Pago', 'Extra Manual', 'Motivo'];
/** Linha digitada à mão na ENTREGA & TONELADA 2. */
function linhaManual(o) {
  return [o.responsavel || '', o.data || new Date(2026, 8, 1), '', o.pedido || '', o.peso === undefined ? 100 : o.peso, o.custo || 95, o.tipo || 'ENTREGA', '', o.manifesto || '', o.motorista || 'Manual', '', o.valorPago || '', o.extra || '', o.motivo || ''];
}

/**
 * @param {{usuario?: string, manuais?: Object[], vazias?: number, soltas?: Object<number, number>, formulaFim?: number,
 *          motoristas?: Array[], pagamentos?: Array[], terceiros?: Array[], validacoes?: Object, semControle?: boolean}} o
 */
function criarAmbiente(o = {}) {
  const manuais = o.manuais || [{ pedido: 5000001, manifesto: 170001, valorPago: 95, responsavel: 'Ana Teste' }, { pedido: 5000002, manifesto: 170002, valorPago: 95 }];
  const vazias = o.vazias === undefined ? 20 : o.vazias;
  const linhas = [CABECALHO, [',']].concat(manuais.map(linhaManual), Array.from({ length: vazias }, () => []));
  Object.entries(o.soltas || {}).forEach(([linha, manifesto]) => { const l = linhas[linha - 1]; linhas[linha - 1] = CABECALHO.map((_, c) => (c === 8 ? manifesto : l[c] || '')); });
  const fim = o.formulaFim ? String(o.formulaFim) : '';
  const entregas = criarAba('ENTREGA & TONELADA 2', linhas, {
    colunas: 14,
    formulas: o.semFormula ? {} : { '2,3': `=ARRAYFORMULA(IFERROR(IF(B2:B${fim},TEXT(B2:B${fim},"mmm"),""),""))`, '2,8': `=ARRAYFORMULA(IF(G2:G${fim}="Tonelada",(E2:E${fim}/1000)*F2:F${fim},F2:F${fim}))` },
    validacoes: o.validacoes || { 1: { lista: ['Ana Teste', 'Bia Teste'] }, 7: { lista: ['ENTREGA', 'TONELADA', 'NOTURNA', 'INTER ESTADUTAL'] } }
  });
  const codigos = o.ficticios || ['TOC-01(F)', 'TOC-02(F)', 'TRC-01(F)', 'DEL-01(F)', 'FQM-01(F)'];
  // como na planilha: a coluna H da CONFIG mistura fictícios e placas
  const config = criarAba('CONFIG', [['Dados de Plan']].concat(codigos.concat(['JHV-9H16', 'XXO-9999']).map((v) => ['', '', '', '', '', '', '', v])), { colunas: 12 });
  const pcp = criarPlanilha('P.C.P (teste)', [entregas, config].concat(o.abas || []));
  const controle = criarPlanilha('Controle (teste)', [
    criarAba('APP_PAGAMENTOS', [['Manifesto', 'Pago', 'Chave da NF', 'Número da NF']].concat(o.pagamentos || []), { colunas: 4 }),
    criarAba('APP_TERCEIROS', [['Terceiro', 'Placa(s)', 'Tipo de veículo', 'Ativo']].concat(o.terceiros || []), { colunas: 4 })
  ]);
  // o que o bot de ligações envia: [pedido, prazo, grupo]
  // um quarto item no pedido (peso em kg) faz a planilha ter a coluna "Peso (kg)"; um quinto (rota), a coluna "Rota": como a do bot atual
  const comRota = (o.pedidosBot || []).some((p) => p[4] !== undefined), comPeso = comRota || (o.pedidosBot || []).some((p) => p[3] !== undefined);
  const extra = (p) => (comPeso ? [p[3] === undefined ? '' : p[3]] : []).concat(comRota ? [p[4] === undefined ? '' : p[4]] : []);
  const pedidosBot = criarPlanilha('Pedidos (teste)', [criarAba('PEDIDOS', [['Pedido', 'Data da entrega', 'Prazo', 'Grupo da entrega', 'Atualizado em'].concat(comPeso ? ['Peso (kg)'] : [], comRota ? ['Rota'] : [])]
    .concat((o.pedidosBot || []).map((p) => [p[0], p[5] || '', p[1], p[2], ''].concat(extra(p)))), { colunas: 5 + (comPeso ? 1 : 0) + (comRota ? 1 : 0) })]);   // p[5]: data da entrega
  // capacidade do dia: o.escala = {nomeDaAba: linhas}; o.veiculos = linhas da aba Caminhões
  const escala = criarPlanilha('Escala (teste)', Object.entries(o.escala || {}).map(([nome, l]) => criarAba(nome, l)));
  const veiculos = criarPlanilha('Caminhões (teste)', o.veiculos ? [criarAba('Caminhões', o.veiculos)] : []);
  const props = Object.assign({ PLANILHA_ID: 'pcp' }, o.escala ? { ESCALA_PLANILHA_ID: 'escala', VEICULOS_PLANILHA_ID: 'veiculos' } : {}, o.pedidosBot ? { PEDIDOS_PLANILHA_ID: 'pedidos' } : {}, o.semControle ? {} : { CONTROLE_PLANILHA_ID: 'controle' }, o.props || {});
  // quanto o relógio da planilha está à frente (+) ou atrás (-) do relógio do script
  function desvio(fuso) { return fuso === 'FUSO-DA-PLANILHA' ? (o.fusoHoras || 0) * 3600000 : 0; }
  const sessao = { usuario: o.usuario === undefined ? 'colaborador@soreparos.com.br' : o.usuario };
  const ctx = vm.createContext({
    console: { log: () => {}, error: () => {} },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      formatDate: (d, fuso, f) => formatarData(new Date(d.getTime() + desvio(fuso)), f),
      parseDate(texto, fuso, formato) {
        const p = formato === 'yyyy-MM-dd' ? /^(\d{4})-(\d{2})-(\d{2})()()()$/.exec(texto) : /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec(texto);
        const [ano, mes, dia] = formato === 'yyyy-MM-dd' ? [p[1], p[2], p[3]] : [p[3], p[2], p[1]];
        return new Date(new Date(+ano, mes - 1, +dia, +p[4], +p[5], +p[6]).getTime() - desvio(fuso));
      }
    },
    Session: { getScriptTimeZone: () => 'America/Sao_Paulo', getActiveUser: () => ({ getEmail: () => sessao.usuario }), getEffectiveUser: () => ({ getEmail: () => sessao.dono || sessao.usuario }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    // só com o.cache: um cache em memória (sem ele, CacheService falha e o código lê de novo, como antes)
    CacheService: o.cache ? (() => { const m = {}; const c = { get: (k) => (k in m ? m[k] : null), put: (k, v) => { m[k] = String(v); }, putAll: (x) => Object.assign(m, x), remove: (k) => { delete m[k]; } }; return { getScriptCache: () => c }; })() : undefined,
    SpreadsheetApp: {
      flush: () => {},
      openById: (id) => { if (id === 'pcp') return pcp; if (id === 'controle') return controle; if (id === 'pedidos') return pedidosBot; if (id === 'escala') return escala; if (id === 'veiculos') return veiculos; throw new Error('sem acesso'); }
    }
  });
  // as datas criadas dentro do contexto precisam ser reconhecidas por instanceof
  ctx.Date = Date;
  const raiz = path.join(__dirname, '..');
  fs.readdirSync(raiz).filter((f) => f.endsWith('.js')).sort().forEach((f) => vm.runInContext(fs.readFileSync(path.join(raiz, f), 'utf8'), ctx, { filename: f }));
  if (!o.semSetup) {
    ctx.setup();
    const motoristas = o.motoristas || [
      ['Zeca', 'AAA-0A01', 'TOCO', 10000, 'Sim'], ['Rui', 'CCC-0C03', 'TRUCK', 15000, 'Sim'], ['MOTOBOY', 'DDD-0D04', 'MOTO', '', 'Sim'], ['Parado', 'ZZZ-0Z00', 'TOCO', '', 'Revisar']
    ];
    if (motoristas.length) ctx.repoAnexarMotoristas_(motoristas.map((m) => ({ nome: m[0], placa: m[1], tipoVeiculo: m[2], capacidade: m[3], ativo: m[4], nomeCadastro: '', origem: 'teste' })));
    entregas.colunasEscritas.clear(); entregas.linhasEscritas.clear(); entregas.escritas = 0;
  }
  return { ctx, pcp, controle, pedidosBot, escala, veiculos, entregas, sessao, props, entrar: (u) => { sessao.usuario = u; } };
}

/** As abas PROGRAMAÇÃO e Roteirização 2 como são na planilha: outras tabelas à esquerda e dois blocos no quadro. */
function abasDaEquipe(listas = {}) {
  const em = (base, valores) => { const l = []; Object.entries(valores).forEach(([i, v]) => { l[i] = v; }); return Array.from({ length: base }, (_, i) => l[i] === undefined ? '' : l[i]); };
  // colunas (0 = A): T=19 U=20 V..X=21..23 Y=24 Z=25 AA=26 AB=27 AC=28 AI=34 AJ=35 AK=36
  const cab = em(37, { 0: 'Pedido', 1: 'Tipo', 3: 'Pedido', 10: 'PEDIDOS', 19: 'Nº', 20: 'PLACA', 21: 'D', 22: 'D1', 23: 'D3', 24: 'TOTAL ENTREGAS', 25: 'ROTA', 26: 'MANIFESTO', 27: 'PESO', 34: 'ROTERIZADOR', 35: 'OBSERVAÇÃO', 36: 'Hora' });
  const linhas = [[], cab].concat(Array.from({ length: 62 }, (_, i) => (i + 3 === 43 ? em(37, { 19: 'Nº', 24: 'TOTAL ENTREGAS' }) : em(37, { 0: 'pedido ' + (i + 3), 19: i + 1 }))));
  const quadro = criarAba('PROGRAMAÇÃO', linhas, { colunas: 37, validacoes: listas.quadro || {} });
  const r2 = [[], [], [], [], [], ['DATA', 'PLACA', 'D', 'D1', 'D3', 'TOTAL ENTREGAS', 'ROTA', 'MANIFESTO', 'PESO TOTAL', 'FRETE', 'ENTREGA', 'VALOR', 'TONELADA', 'VALOR', 'PESO', 'ROTEIRIZADOR', 'OBSERVAÇÃO'],
    [new Date(2026, 8, 1), 'XXO-9999', '', 1, '', 1, 'SUL', 170500, 100, '', '', '', '', '', '', 'JOAO', ''], [], []];
  const historico = criarAba('Roteirização 2', r2, { colunas: 18, validacoes: listas.historico || {} });
  return [quadro, historico];
}

/**
 * "Cronograma de viagens 2" como na planilha: um calendário em cima e o cabeçalho na linha 16.
 * @param {Array[]} pedidos [data, pedido, peso, placa, local, observação]
 */
function abaDeViagens(pedidos) {
  const linhas = Array.from({ length: 15 }, (_, i) => (i === 0 ? ['Dom', 'Seg', 'Ter'] : []));
  linhas.push(['Data', 'Pedidos da Viagem', 'Peso', 'TOC-03(F)', 'Local', 'Pedagio/Lancher', 'Retorno', 'status', '[Filtro] Status', 'Ano', 'Frete do pedido']);
  pedidos.forEach((p) => linhas.push([p[0], p[1], p[2], p[3] || '', p[4] || '', p[5] || '', false, 0, 'Pendente', 2026, p[1] ? 'não é lido' : '']));
  return criarAba('Cronograma de viagens 2', linhas, { colunas: 11 });
}

/** A aba da escala como é: data na linha 3, cabeçalho na 7. linhas: [placa, motorista, ajudante, ajudante, viagem]. */
function abaDeEscala(dataBR, linhas) {
  const l = (v) => ['', ''].concat(v);
  return [[], [], l([dataBR, 'Setor de transporte']), l(['', 'Motoristas:', 9]), [], [], l(['PLACA', 'MOTORISTA', 'AJUDANTES', 'AJUDANTES', 'VIAGEM', 'Hora'])].concat(linhas.map((x) => l(x.concat(Array(6 - x.length).fill('')))));
}
/** A aba Caminhões como é: o cabeçalho da placa não diz "placa". linhas: [placa, tipo, tara, paletes]. */
function abaDeVeiculos(linhas) { return [['mail', 'TIPO', 'TARA', 'VALOR DE FRETE', 'PALETES', 'MTORISTA']].concat(linhas.map((v) => [v[0], v[1], v[2], '', v[3] || '', v[4] || ''])); }

module.exports = { abaDeEscala, abaDeVeiculos, criarAmbiente, criarAba, formatarData, abasDaEquipe, abaDeViagens };
