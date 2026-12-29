/**
 * Prévia local da tela, com o mesmo código de servidor numa planilha fictícia em memória.
 *   node tests/previa.js [--porta 8768] [--atraso 1500]
 * http://localhost:8768 (conta comum) · /?conta=transportesr@soreparos.com.br · /planilha mostra a ENTREGA & TONELADA 2.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const { criarAmbiente, formatarData, abasDaEquipe, abaDeViagens, abaDeEscala, abaDeVeiculos } = require('./ambiente');
const EQUIPE = abasDaEquipe();
// cronograma de viagens fictício do mês atual, com um volume diferente por dia
const CRONOGRAMA = (() => {
  const agora = new Date(), ano = agora.getFullYear(), mes = agora.getMonth(), linhas = [];
  const locais = ['POSSE-GO', 'UNAI-MG', 'Cristalina (GO)', 'FORMOSA-GO'], placas = ['JHV-9H16', 'TOC-01(F)', 'TRC-01(F)', ''];
  let numero = 8000000;
  // o mês inteiro, e hoje sempre com pedidos (mesmo domingo): os testes de tela abrem o dia de hoje
  for (let dia = 1, fim = new Date(ano, mes + 1, 0).getDate(); dia <= fim; dia++) {
    if (new Date(ano, mes, dia).getDay() === 0 && dia !== agora.getDate()) continue;
    const quantos = dia === agora.getDate() ? 14 : (dia * 7) % 23;
    for (let k = 0; k < quantos; k++) linhas.push([new Date(ano, mes, dia), ++numero, 400 + ((dia + k * 13) % 9) * 260, placas[k % 4], locais[(dia + k % 4) % 4], k % 5 ? '' : 'TUBO']);
  }
  const hoje = new Date(ano, mes, agora.getDate());
  linhas.push([hoje, 8000001, 11000000, '', 'POSSE-GO'], ['31/11/' + ano, 8999999, 100, '', 'POSSE-GO']);
  return abaDeViagens(linhas);
})();

const args = process.argv.slice(2);
const opcao = (nome, padrao) => { const i = args.indexOf('--' + nome); return i >= 0 ? args[i + 1] : padrao; };
const porta = Number(opcao('porta', 8768)), atraso = Number(opcao('atraso', 1500));
const COMUM = 'colaborador@soreparos.com.br';
const HOJE = (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })();
// escala e caminhões fictícios, para a Capacidade do dia
const ESCALA = abaDeEscala(HOJE.slice(8) + '/' + HOJE.slice(5, 7) + '/' + HOJE.slice(0, 4), [
  ['FIC-1A11', 'MANUTENÇÃO', 'MANUTENÇÃO', 'MANUTENÇÃO'], ['FIC-2B22', 'Mot A', 'Aj A', 'Aj B'], ['FIC-3C33', 'Mot B', 'Aj C', 'Aj D', 'CIDADE-GO'],
  ['FIC-4D44', '', 'Aj E'], ['FIC-5E55', 'Mot C', 'OBJETIVA/TRANSF.X'], ['FIC-6F66', 'Mot D', 'Aj F', 'Transf/Sul/Norte'], ['FIC-7G77', 'Mot E'], ['FIC-9I99']]);
const CAMINHOES = abaDeVeiculos([['FIC-1A11', new Date(2025, 3, 3), 5000, '6 PALETES'], ['FIC-2B22', new Date(2025, 3, 3), 5000, '6 PALETES'], ['FIC-3C33', 'TOCO', 10000, '08 PALETES'],
  ['FIC-4D44', 'TOCO', 10000, '08 PALETES'], ['FIC-5E55', 'TOCO', 10000, '08 PALETES'], ['FIC-6F66', 'TRUCK', 11000, '12 PALETES'], ['FIC-7G77', 'CAÇAMBA', 10000, '2 PALETES'], ['AAA-0A01', 'TOCO', 11000, '10 PALETES', 'Terceiro A'], ['FIC-T001', 'TRUCK', 15000, '12 PALETES', 'Terceiro B'],
  ['FIC-T002', 'TOCO', 12000, '10 PALETES', 'Terceiro C'], ['FIC-T003', 'F4000', 3000, '2 PALETES', 'Terceiro D'], ['FIC-T004', 'MONTANA', 1000, '1 PALETE', 'Terceiro E'],
  ['FIC-T005', 'TRUCK', 15000, '12 PALETES', 'MOTORISTA C']]);   // o Motorista C está no app com a placa CCC-0C03: é achado pelo nome
const amb = criarAmbiente({ usuario: COMUM, vazias: 40, abas: EQUIPE.concat([CRONOGRAMA]), escala: { Escala: ESCALA }, veiculos: CAMINHOES,
  // dados fictícios do bot: 6000001 e 6000002 são do mesmo cliente; 6000010 é D1
  pedidosBot: [[6000001, 'D3', 'aaa', 1250.5, 'TAGUATINGA', HOJE], [6000002, 'D3', 'aaa', 300, 'TAGUATINGA', HOJE], [6000010, 'D1', 'bbb', 500, 'SUL', HOJE], [6000011, 'D', 'ccc', 800, 'NORTE', HOJE], [6000012, 'D3', 'ddd', 450, 'SUL', HOJE], [6000013, 'D3', 'eee', 700, '', HOJE], [6000014, 'D3', 'fff', 18000, 'NORTE', HOJE], [6000015, 'D', 'ggg', 9500, 'SUL', HOJE]], motoristas: [
  ['Motorista A', 'AAA-0A01', 'TOCO', 10000, 'Sim'], ['Motorista B', 'BBB-0B02', 'Pick-up', 1000, 'Sim'],
  ['Motorista C', 'CCC-0C03', 'TRUCK', 15000, 'Sim'], ['MOTOBOY', 'DDD-0D04', 'MOTO', '', 'Sim']], ficticios: [...Array.from({ length: 12 }, (_, i) => 'TOC-' + String(i + 1).padStart(2, '0') + '(F)'), 'TRC-01(F)', 'TRC-02(F)',
  ...Array.from({ length: 10 }, (_, i) => 'DEL-' + String(i + 1).padStart(2, '0') + '(F)'), 'FQM-01(F)', 'FQM-02(F)'] });
const ctx = amb.ctx;
// a aba STATUS como o bot a grava (fictícia)
(() => {
  const lido = HOJE.slice(8) + '/' + HOJE.slice(5, 7) + '/' + HOJE.slice(0, 4);
  const linhas = [['Pedido', 'Data da entrega', 'Status', 'Não separados', 'Aguardando separação', 'Em separação', 'Aguardando conferência', 'Em conferência', 'Pronto para gerar', 'Outras cores', 'Grade incompleta', 'Lido em'],
    [6000001, HOJE, 'Aberto', 4, '', '', '', '', '', '', '', lido + ' 09:10'], [6000002, HOJE, 'Parcial', 2, 3, '', '', '', '', 1, 'Sim', lido + ' 09:10'],
    [6000010, HOJE, 'Já gerado', 1, 1, '', '', '', '', '', '', lido + ' 08:00'], [6000011, HOJE, 'Em separação', '', 1, 5, '', '', '', '', '', lido + ' 09:10'],
    [6000012, HOJE, 'Aguardando conferência', '', '', '', 6, '', '', '', '', lido + ' 09:10'], [6000013, HOJE, 'Pronto para gerar', '', '', '', '', '', 3, '', '', lido + ' 09:10'], [6000099, HOJE, 'Aberto', 8, '', '', '', '', '', '', '', lido + ' 09:10']];
  amb.pedidosBot.insertSheet('STATUS').getRange(1, 1, linhas.length, 12).setValues(linhas);
})();
// um manifesto de fictício já lançado hoje, para ver a passagem para a frota ("Lançados" > Editar)
(() => {
  const hoje = ctx.agoraTexto_('yyyy-MM-dd');
  const r = JSON.parse(JSON.stringify(ctx.lancSalvar({ idEnvio: 'semente-ficticio-1', numero: 175001, data: hoje, motorista: { nome: 'Ficticio', placa: 'TOC-01(F)' }, responsavel: 'Ana Teste', frete: null, versaoBase: 0,
    itens: [{ pedido: 6000010, peso: 500, tipo: 'ENTREGA', custo: 95 }], programacao: { rota: 'SUL' } })));
  if (!r.ok) console.error('semente não lançada:', JSON.stringify(r));
})();
// um terceiro já gerado hoje: some da lista "Marcar chegada" e, gerado de novo, só tem aviso
(() => {
  const hoje = ctx.agoraTexto_('yyyy-MM-dd');
  const r = JSON.parse(JSON.stringify(ctx.lancSalvar({ idEnvio: 'semente-terceiro-1', numero: 175002, data: hoje, motorista: { nome: 'Motorista A', placa: 'AAA-0A01' }, responsavel: 'Ana Teste', frete: null, versaoBase: 0,
    itens: [{ pedido: 6000011, peso: 800, tipo: 'ENTREGA', custo: 95 }], programacao: { rota: 'NORTE' } })));
  if (!r.ok) console.error('semente do terceiro não lançada:', JSON.stringify(r));
})();
// uma entrega da frota com o manifesto 175700: lançar esse número para um terceiro mostra o aviso com placa e data
(() => {
  const r = JSON.parse(JSON.stringify(ctx.lancProgramacaoFrota({ id: 'semente-frota-0001', data: ctx.agoraTexto_('yyyy-MM-dd'), manifesto: 175700, placa: 'JHV9H16', rota: 'SUL', d1: 2, peso: 3000, responsavel: 'Ana Teste', observacao: '' })));
  if (!r.ok) console.error('semente da frota não lançada:', JSON.stringify(r));
})();

// um manifesto digitado direto na planilha hoje: aparece em Editar lançado, só para leitura
(() => {
  const lida = ctx.repoLerEntregas_(), livre = lida.linhas.filter((l) => l._pedido).pop()._linha + 1;
  const valores = { responsavel: 'Ana Teste', data: HOJE.slice(8) + '/' + HOJE.slice(5, 7) + '/' + HOJE.slice(0, 4), pedido: 6000099, peso: 650, manifesto: 175050, motorista: 'Motorista B', valorPago: 120 };
  Object.keys(valores).forEach((c) => lida.sheet.getRange(livre, lida.mapa[c]).setValue(valores[c]));
})();

// um terceiro esperando na fila de hoje e uma entrega grande no bot, para a capacidade ter o que comparar
ctx.lancFilaMarcar(HOJE, { nome: 'Motorista C', placa: 'CCC-0C03' });

const PONTE = `<script>
window.google = { script: { run: (function () {
  function criar(ok, falha) {
    return new Proxy({}, { get: function (_, nome) {
      if (nome === 'withSuccessHandler') return function (f) { return criar(f, falha); };
      if (nome === 'withFailureHandler') return function (f) { return criar(ok, f); };
      return function () {
        fetch('/api/' + nome + location.search, { method: 'POST', body: JSON.stringify([].slice.call(arguments)) })
          .then(function (r) { return r.json().then(function (j) { if (r.ok) { if (ok) ok(j.r); } else if (falha) falha(new Error(j.erro)); }); })
          .catch(function (e) { if (falha) falha(e); });
      };
    } });
  }
  return criar(null, null);
})() } };
</script>`;

const contaDe = (url) => { const c = new URL(url, 'http://x').searchParams.get('conta'); return c === null ? COMUM : c; };
const ler = (nome) => fs.readFileSync(path.join(__dirname, '..', nome + '.html'), 'utf8');
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
ctx.incluir_ = ler;   // no servidor de verdade quem lê os arquivos é o HtmlService
/** A página como o doGet a monta, com a ponte no lugar de google.script.run. */
const pagina = (conta) => ler('LancarFrete')
  .replace(/<\?!=\s*incluirScript_\('(\w+)'\);?\s*\?>/g, (m, nome) => ctx.incluirScript_(nome))
  .replace(/<\?!=\s*incluir_\('(\w+)'\);?\s*\?>/g, (m, nome) => ler(nome))
  .replace('<?!= regras ?>', () => '(' + ctx.criarRegrasLancamento_.toString() + ')(' + json(ctx.configRegrasLancamento_()) + ')')
  .replace('<?!= sessao ?>', () => json({ conta, versao: ctx.CONFIG.VERSAO, nomeApp: ctx.CONFIG.NOME_APP, urlApp: '', provisorio: ctx.CONFIG.LANCAMENTO.MOTORISTA_PROVISORIO, nomeFrota: ctx.CONFIG.LANCAMENTO.NOME_FROTA, relatorio: ctx.podeVerRelatorio_(conta), programacao: ctx.CONFIG.PROGRAMACAO, viagens: ctx.CONFIG.VIAGENS.NA_TELA, viagensEdicao: ctx.CONFIG.VIAGENS.EDICAO, viagensEditor: ctx.viagensPodeEditar_(conta) }))
  .replace('</head>', () => PONTE + '<meta name="viewport" content="width=device-width, initial-scale=1"><title>Produção P.C.P (prévia local, dados fictícios)</title></head>');

/** As linhas preenchidas da aba, com a letra de cada coluna. */
const planilha = () => amb.entregas.celulas.map((l, i) => ({ linha: i + 1, valores: l.map((v) => (v instanceof Date ? formatarData(v, 'dd/MM/yyyy') : v)) }))
  .filter((x) => x.linha === 1 || x.valores[3] !== '');

http.createServer((req, res) => {
  const enviar = (codigo, tipo, corpo) => { res.writeHead(codigo, { 'Content-Type': tipo, 'Cache-Control': 'no-store' }); res.end(corpo); };
  const caminho = req.url.split('?')[0];
  if (req.method === 'GET' && caminho === '/') return enviar(200, 'text/html; charset=utf-8', pagina(contaDe(req.url)));
  if (req.method === 'GET' && caminho === '/abas') return enviar(200, 'application/json; charset=utf-8', JSON.stringify({ programacao: EQUIPE[0].celulas.map((l, i) => [i + 1].concat(l.slice(20, 28), l[34], l[35])).filter((l) => l[6] !== ''), roteirizacao: EQUIPE[1].celulas.map((l, i) => [i + 1].concat(l.slice(0, 9), l[15])).filter((l) => l[8] !== '') }));
  if (req.method === 'GET' && caminho === '/planilha') return enviar(200, 'application/json; charset=utf-8', JSON.stringify(planilha()));
  if (req.method === 'GET' && caminho === '/erros') return enviar(200, 'application/json; charset=utf-8', JSON.stringify({ base: ctx.repoLerOcorrencias_(), resumo: amb.pcp.getSheetByName('APP_RESUMO_ERROS').celulas.map((l) => l.slice(0, 5)).filter((l) => l[0] !== '') }));
  // imita alguém apagando à mão as linhas de um manifesto: /apagar?manifesto=175001
  if (req.method === 'GET' && caminho === '/apagar') {
    const n = Number(new URL(req.url, 'http://x').searchParams.get('manifesto'));
    for (let k = amb.entregas.celulas.length - 1; k >= 2; k--) if (amb.entregas.celulas[k][8] === n) amb.entregas.deleteRows(k + 1, 1);
    return enviar(200, 'text/plain', 'ok');
  }
  const m = /^\/api\/(lanc\w*[^_/])$/.exec(caminho);
  if (req.method !== 'POST' || !m) return enviar(404, 'text/plain', 'não encontrado');
  const pedacos = [];
  req.on('data', (p) => pedacos.push(p));
  req.on('end', () => setTimeout(() => {
    try {
      const fn = ctx[m[1]];
      if (typeof fn !== 'function') throw new Error('Função desconhecida: ' + m[1]);
      amb.entrar(contaDe(req.url));
      enviar(200, 'application/json', JSON.stringify({ r: fn.apply(null, JSON.parse(Buffer.concat(pedacos).toString('utf8') || '[]')) }));
    } catch (e) {
      enviar(500, 'application/json', JSON.stringify({ erro: e.message }));
    }
  }, atraso));
}).listen(porta, '127.0.0.1', () => console.log('Prévia em http://localhost:' + porta + ' (dados fictícios em memória)'));
