/** Testes do "Lançar frete" da planilha P.C.P, numa planilha em memória.   node tests/rodar.js */
const assert = require('assert');
const { criarAmbiente, criarAba, abasDaEquipe, abaDeViagens, abaDeEscala, abaDeVeiculos, formatarData } = require('./ambiente');

const TR = 'transportesr@soreparos.com.br';
const j = (v) => JSON.parse(JSON.stringify(v));
const hoje = (() => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); })();
let envios = 0;
const ZECA = { nome: 'Zeca', placa: 'AAA-0A01' };
const item = (pedido, peso, tipo, custo, extra) => Object.assign({ pedido, peso, tipo, custo }, extra || {});
const DOIS = () => [item(6000001, 3000, 'TONELADA', 110), item(6000002, 400, 'ENTREGA', 95)];
const envio = (o) => Object.assign({ idEnvio: 'envio-teste-' + (++envios), numero: 175001, data: hoje, motorista: ZECA, responsavel: 'Ana Teste', frete: null, versaoBase: 0, itens: DOIS() }, o || {});
const editar = (reg, o) => envio(Object.assign({ numero: reg.numero, versaoBase: reg.versao, motivoAlteracao: 'pedido remanejado para outra viagem', categoriaErro: 'Pedido errado ou esquecido', alteradoPor: 'Ana Teste' }, o));

/** Colunas pela letra, como na planilha. */
const col = (letra) => letra.charCodeAt(0) - 65;
const celula = (amb, linha, letra) => amb.entregas.celulas[linha - 1][col(letra)];
const doManifesto = (amb, n) => amb.entregas.celulas.map((l, i) => [i + 1, l]).filter(([, l]) => l[col('I')] === n && l[col('D')] !== '');
const lancar = (amb, o) => { const r = j(amb.ctx.lancSalvar(envio(o))); assert.strictEqual(r.ok, true, JSON.stringify(r)); return r.registro; };
const copia = (amb) => JSON.stringify(amb.entregas.celulas);
const versoes = (amb) => amb.ctx.repoLerLancamentos_().map((l) => l.versao + ':' + l.situacao + ':' + l.gravacao);

/** O relatório, consultado pela conta autorizada (a sessão volta ao que era). */
function comoGestor(amb, mes) {
  const antes = amb.sessao.usuario;
  amb.entrar(TR);
  try { return amb.ctx.lancRelatorio(mes); } finally { amb.entrar(antes); }
}

let n = 0;
function teste(nome, fn) { try { fn(); n++; } catch (e) { console.error('FALHOU: ' + nome); throw e; } }

// ── lançamento ──────────────────────────────────────────────────────────────
teste('uma linha por pedido, depois do último, com Responsável e Valor Pago só na primeira', () => {
  const amb = criarAmbiente();
  const reg = lancar(amb);
  assert.deepStrictEqual(doManifesto(amb, 175001).map((x) => x[0]), [5, 6]);
  assert.strictEqual(celula(amb, 5, 'A'), 'Ana Teste');
  assert.strictEqual(celula(amb, 6, 'A'), '');
  assert.strictEqual(celula(amb, 5, 'B').getDate(), new Date().getDate());
  assert.deepStrictEqual(['D', 'E', 'F', 'G', 'I', 'J'].map((c) => celula(amb, 5, c)), [6000001, 3000, 110, 'TONELADA', 175001, 'Zeca']);
  assert.strictEqual(celula(amb, 5, 'L'), 425);
  assert.strictEqual(celula(amb, 6, 'L'), '');
  assert.strictEqual(reg.frete, 425);
  assert.deepStrictEqual(versoes(amb), ['1:Ativo:Gravado']);
});

teste('nunca escreve em MÊS, VALOR, na coluna vazia nem em Extra Manual, nem nas linhas 1 e 2', () => {
  const amb = criarAmbiente();
  const reg = lancar(amb);
  amb.ctx.lancSalvar(editar(reg, { itens: DOIS().concat(item(6000003, 50, 'ENTREGA', 95)) }));
  const letras = [...amb.entregas.colunasEscritas].map((c) => String.fromCharCode(64 + c)).sort().join('');
  assert.strictEqual(letras, 'ABDEFGIJLN');
  assert.ok(Math.min(...amb.entregas.linhasEscritas) >= 3);
});

teste('número de manifesto solto lá embaixo não conta como pedido; linha ocupada é pulada', () => {
  const amb = criarAmbiente({ soltas: { 6: 175208 } });
  lancar(amb);
  assert.deepStrictEqual(doManifesto(amb, 175001).map((x) => x[0]), [7, 8]);
  assert.strictEqual(celula(amb, 6, 'I'), 175208);
});

teste('sem linhas livres, acrescenta linhas no fim', () => {
  const amb = criarAmbiente({ vazias: 0 });
  lancar(amb);
  assert.strictEqual(amb.entregas.getMaxRows(), 6);
  assert.deepStrictEqual(doManifesto(amb, 175001).map((x) => x[0]), [5, 6]);
});

teste('fórmula com fim fixo: recusa antes de escrever e diz o que ajustar', () => {
  const amb = criarAmbiente({ formulaFim: 5 }), antes = copia(amb);
  assert.throws(() => amb.ctx.lancSalvar(envio()), /só vão até a linha 5/);
  assert.strictEqual(copia(amb), antes);
  assert.deepStrictEqual(versoes(amb), ['1:Ativo:Falhou']);
});

teste('sem a fórmula na linha 2, nada é gravado', () => {
  const amb = criarAmbiente({ semFormula: true }), antes = copia(amb);
  assert.throws(() => amb.ctx.lancSalvar(envio()), /não tem mais a fórmula/);
  assert.strictEqual(copia(amb), antes);
});

teste('manifesto digitado à mão não é lançado de novo', () => {
  const amb = criarAmbiente(), antes = copia(amb);
  const r = j(amb.ctx.lancSalvar(envio({ numero: 170001 })));
  assert.strictEqual(r.ok, false);
  assert.match(r.problemas[0], /já está na ENTREGA & TONELADA 2 \(linha 3\)/);
  assert.strictEqual(copia(amb), antes);
});

teste('reenviar o mesmo envio não duplica linhas', () => {
  const amb = criarAmbiente(), e = envio();
  amb.ctx.lancSalvar(e);
  const r = j(amb.ctx.lancSalvar(e));
  assert.strictEqual(r.repetido, true);
  assert.strictEqual(doManifesto(amb, 175001).length, 2);
});

teste('envio que gravou as linhas e caiu antes de confirmar: conferir o número resolve, sem lançar o frete duas vezes', () => {
  const amb = criarAmbiente(), marcar = amb.ctx.repoMarcarGravacao_;
  amb.ctx.repoMarcarGravacao_ = () => { throw new Error('caiu antes de confirmar'); };
  assert.throws(() => amb.ctx.lancSalvar(envio()), /caiu antes de confirmar/);
  amb.ctx.repoMarcarGravacao_ = marcar;
  assert.deepStrictEqual(versoes(amb), ['1:Ativo:Pendente']);
  const antes = copia(amb), r = j(amb.ctx.lancHistorico([], 175001));
  assert.deepStrictEqual([r.noApp, r.naPlanilha], [true, false]);
  assert.deepStrictEqual(versoes(amb), ['1:Ativo:Gravado']);
  assert.match(j(amb.ctx.lancSalvar(envio())).problemas[0], /já foi lançado/);
  assert.strictEqual(copia(amb), antes);
});

teste('o manifesto em andamento não conta como envio anterior dos próprios pedidos', () => {
  const amb = criarAmbiente(), R = amb.ctx.regrasLancamento_();
  const historico = j(amb.ctx.lancHistorico([5000001], 0)).historico;
  const avaliar = (numero) => R.avaliarLancamento({ numero, data: hoje, motorista: { nome: 'Zeca', placa: 'AAA-0A01', tipoVeiculo: 'TOCO' }, itens: [item(5000001, 60, 'ENTREGA', 95)] },
    { conta: 'colaborador@soreparos.com.br', hoje, historico, numerosUsados: [] }).avaliados[0].repetido;
  assert.deepStrictEqual([avaliar('170001'), avaliar('170009')], [false, true]);
  // e o número continua barrado
  assert.match(j(amb.ctx.lancSalvar(envio({ numero: 170001, itens: [item(5000001, 60, 'ENTREGA', 95)] }))).problemas[0], /já está na ENTREGA & TONELADA 2/);
});

teste('interestadual é gravado com a grafia da lista da planilha, e continua editável', () => {
  const amb = criarAmbiente({ usuario: TR });
  const reg = lancar(amb, { itens: [item(6000009, 500, 'INTER ESTADUAL', 800, { obs: 'viagem combinada para fora do estado' })] });
  assert.strictEqual(celula(amb, 5, 'G'), 'INTER ESTADUTAL');
  assert.strictEqual(reg.itens[0].tipo, 'INTER ESTADUAL');
  const r = j(amb.ctx.lancCancelar({ idEnvio: 'cancela-0001', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 1, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Outro erro' }));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
});

teste('motivos vão para a coluna Motivo', () => {
  const amb = criarAmbiente({ usuario: TR });
  lancar(amb, { frete: 600, motivoViagem: 'ajuda de custo combinada hoje', itens: [item(6000001, 3000, 'TONELADA', 110), item(5000001, 60, 'ENTREGA', 95, { repeticaoCategoria: 'Reentrega', repeticaoTexto: 'cliente não estava no local' })] });
  assert.strictEqual(celula(amb, 5, 'N'), 'Frete: ajuda de custo combinada hoje');
  assert.strictEqual(celula(amb, 6, 'N'), 'Reenvio, 2ª entrega (anterior: manifesto 170.001, 01/09/2026, Manual): Reentrega, cliente não estava no local');
  assert.strictEqual(celula(amb, 5, 'L'), 600);
});

teste('pedido digitado à mão antes pede motivo de reenvio', () => {
  const amb = criarAmbiente();
  const r = j(amb.ctx.lancSalvar(envio({ itens: [item(5000001, 60, 'ENTREGA', 95)] })));
  assert.strictEqual(r.ok, false);
  assert.match(r.problemas.join(' '), /já enviado/);
  assert.strictEqual(j(amb.ctx.lancHistorico([5000001], 170002)).naPlanilha, true);
});

teste('motorista fora da lista da coluna entra nela ao salvar, sem mexer nas linhas antigas', () => {
  const amb = criarAmbiente({ validacoes: { 10: { lista: ['Rui'], recusa: true } } });
  lancar(amb);
  assert.strictEqual(celula(amb, 5, 'J'), 'Zeca');
  const lista = (l) => amb.entregas.getRange(l, 10).getDataValidation().getCriteriaValues()[0];
  assert.deepStrictEqual([lista(4), lista(5), lista(6)], [['Rui'], ['Rui', 'Zeca'], ['Rui', 'Zeca']]);
});

teste('coluna Motorista protegida: não dá para acrescentar o nome, então avisa e não grava', () => {
  const amb = criarAmbiente({ validacoes: { 10: { lista: ['Rui'], recusa: true, protegida: true } } }), antes = copia(amb);
  assert.throws(() => amb.ctx.lancSalvar(envio()), /"Zeca" não está na lista da coluna Motorista/);
  assert.strictEqual(copia(amb), antes);
});

teste('nome com espaço no fim na lista: grava a grafia exata e continua podendo editar e cancelar', () => {
  const amb = criarAmbiente({ validacoes: { 10: { lista: ['Zeca ', 'Rui'], recusa: true } } });
  const reg = lancar(amb);
  assert.strictEqual(celula(amb, 5, 'J'), 'Zeca ');
  const r = j(amb.ctx.lancSalvar(editar(reg, { itens: [DOIS()[0]] })));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  amb.entregas.falhas = [amb.entregas.escritas + 2];
  const e = editar(r.registro, { itens: DOIS(), motivoAlteracao: 'pedido voltou para esta viagem' }), antes = copia(amb);
  assert.throws(() => amb.ctx.lancSalvar(e), /falha simulada/);
  assert.strictEqual(copia(amb), antes);
  assert.strictEqual(j(amb.ctx.lancCancelar({ idEnvio: 'cancela-0007', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 2, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Outro erro' })).ok, true);
});

teste('cada linha é conferida na própria lista, não só na primeira', () => {
  const amb = criarAmbiente({ validacoes: { 10: { lista: ['Zeca'], recusa: true, porLinha: { 6: ['Rui'] } } } });
  lancar(amb);
  assert.deepStrictEqual([celula(amb, 5, 'J'), celula(amb, 6, 'J')], ['Zeca', 'Zeca']);
});

teste('motorista novo fora da lista da coluna é cadastrado; o nome entra na lista no primeiro frete', () => {
  const amb = criarAmbiente({ validacoes: { 10: { lista: ['Zeca'], recusa: true } } });
  assert.strictEqual(j(amb.ctx.lancAdicionarMotorista({ nome: 'Outro Nome', placa: 'abc1d23', tipoVeiculo: 'HR' })).ok, true);
  assert.strictEqual(amb.ctx.repoLerMotoristas_().length, 5);
});

teste('importarMotoristas: nome que a lista recusa fica como "Revisar"', () => {
  const amb = criarAmbiente({
    motoristas: [], validacoes: { 10: { lista: ['Rui'], recusa: true } },
    manuais: [{ pedido: 5000001, manifesto: 170001, motorista: 'Zeca', data: new Date() }, { pedido: 5000002, manifesto: 170002, motorista: 'Rui', data: new Date() }],
    terceiros: [['Zeca', 'AAA-0A01', 'toco', 'Sim'], ['Rui', 'CCC-0C03', 'truck', 'Sim']]
  });
  amb.ctx.importarMotoristas();
  const m = j(amb.ctx.repoLerMotoristas_());
  assert.deepStrictEqual(m.map((x) => [x.nome, x.ativo]), [['Zeca', 'Revisar'], ['Rui', 'Sim']]);
  assert.match(m[0].origem, /fora da lista/);
});

teste('falha no meio da escrita: limpa o que escreveu, e o reenvio funciona', () => {
  const amb = criarAmbiente(), antes = copia(amb), e = envio();
  amb.entregas.falhas = [3];
  assert.throws(() => amb.ctx.lancSalvar(e), /falha simulada/);
  assert.strictEqual(copia(amb), antes);
  assert.deepStrictEqual(versoes(amb), ['1:Ativo:Falhou']);
  assert.strictEqual(j(amb.ctx.lancSalvar(e)).ok, true);
  assert.strictEqual(doManifesto(amb, 175001).length, 2);
  assert.deepStrictEqual(versoes(amb), ['1:Ativo:Falhou', '1:Ativo:Gravado']);
});

teste('responsável precisa ser da lista', () => {
  const amb = criarAmbiente();
  for (const responsavel of ['', 'Qualquer Um']) assert.match(j(amb.ctx.lancSalvar(envio({ responsavel }))).problemas[0], /responsável/);
  assert.deepStrictEqual(j(amb.ctx.lancDadosIniciais()).responsaveis, ['Ana Teste', 'Bia Teste']);
});

teste('só motoristas com "Sim" aparecem, com capacidade', () => {
  const d = j(criarAmbiente().ctx.lancDadosIniciais());
  assert.deepStrictEqual(d.motoristas.filter((m) => m.nome !== 'Ficticio').map((m) => [m.nome, m.capacidade]), [['MOTOBOY', null], ['Rui', 15000], ['Zeca', 10000]]);
});

[-5, -1, 5].forEach((fusoHoras) => teste('planilha em outro fuso (' + fusoHoras + 'h): o dia que a planilha mostra é o escolhido, e o manifesto continua editável', () => {
  const amb = criarAmbiente({ fusoHoras }), reg = lancar(amb);
  const mostrado = amb.ctx.Utilities.formatDate(celula(amb, 5, 'B'), 'FUSO-DA-PLANILHA', 'yyyy-MM-dd HH:mm:ss');
  assert.strictEqual(mostrado, hoje + ' 00:00:00');
  assert.strictEqual(reg.data, hoje);
  assert.strictEqual(j(amb.ctx.lancDadosIniciais()).lancamentos[0].data, hoje);
  const e = j(amb.ctx.lancSalvar(editar(reg, { itens: [DOIS()[0]] })));
  assert.strictEqual(e.ok, true, JSON.stringify(e));
  assert.strictEqual(amb.ctx.Utilities.formatDate(j(amb.ctx.repoLerPedidosFora_()).length ? amb.pcp.getSheetByName('APP_EXCLUIDOS_ALTERADOS').celulas[1][5] : new Date(0), 'FUSO-DA-PLANILHA', 'yyyy-MM-dd'), hoje);
}));

// ── edição e cancelamento ───────────────────────────────────────────────────
/** Lança, e depois alguém digita um manifesto logo abaixo. */
function comLinhaDepois() {
  const amb = criarAmbiente();
  const reg = lancar(amb);
  amb.entregas.celulas[6] = ['', new Date(), '', 5000009, 10, 95, 'ENTREGA', '', 170009, 'Manual', '', 95, '', ''];
  return { amb, reg };
}

teste('edição com um pedido a mais insere linha sem tocar no manifesto de baixo', () => {
  const { amb, reg } = comLinhaDepois();
  const r = j(amb.ctx.lancSalvar(editar(reg, { itens: DOIS().concat(item(6000003, 50, 'ENTREGA', 95)) })));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.deepStrictEqual(doManifesto(amb, 175001).map((x) => x[0]), [5, 6, 7]);
  assert.deepStrictEqual(doManifesto(amb, 170009).map((x) => x[0]), [8]);
  assert.strictEqual(celula(amb, 5, 'L'), 520);
  assert.deepStrictEqual(versoes(amb), ['1:Ativo:Gravado', '2:Ativo:Gravado']);
});

teste('edição com um pedido a menos exclui a linha que sobrou', () => {
  const { amb, reg } = comLinhaDepois(), total = amb.entregas.getMaxRows();
  assert.strictEqual(j(amb.ctx.lancSalvar(editar(reg, { itens: [DOIS()[0]] }))).ok, true);
  assert.deepStrictEqual(doManifesto(amb, 175001).map((x) => x[0]), [5]);
  assert.deepStrictEqual(doManifesto(amb, 170009).map((x) => x[0]), [6]);
  assert.strictEqual(amb.entregas.getMaxRows(), total - 1);
});

teste('falha no meio de uma edição restaura as linhas como estavam', () => {
  for (const itens of [DOIS().concat(item(6000003, 50, 'ENTREGA', 95)), [DOIS()[0]]]) {
    const { amb, reg } = comLinhaDepois(), antes = copia(amb);
    amb.entregas.falhas = [amb.entregas.escritas + 2];
    assert.throws(() => amb.ctx.lancSalvar(editar(reg, { itens })), /falha simulada/);
    assert.strictEqual(copia(amb), antes);
    assert.deepStrictEqual(versoes(amb), ['1:Ativo:Gravado', '2:Ativo:Falhou']);
  }
});

teste('trocar só o responsável é uma alteração válida', () => {
  const amb = criarAmbiente(), reg = lancar(amb);
  assert.match(j(amb.ctx.lancSalvar(editar(reg))).problemas[0], /Nada foi alterado/);
  assert.strictEqual(j(amb.ctx.lancSalvar(editar(reg, { responsavel: 'Bia Teste' }))).ok, true);
  assert.strictEqual(celula(amb, 5, 'A'), 'Bia Teste');
});

const MEXIDAS = {
  'peso mudado à mão': (amb) => { amb.entregas.celulas[5][col('E')] = 401; },
  'Valor Pago ajustado à mão': (amb) => { amb.entregas.celulas[4][col('L')] = 500; },
  'Extra Manual preenchido': (amb) => { amb.entregas.celulas[4][col('M')] = 55; },
  'linha apagada à mão': (amb) => { amb.entregas.deleteRows(6, 1); },
  'linhas separadas por outra': (amb) => { amb.entregas.insertRowsAfter(5, 1); amb.entregas.celulas[5][col('D')] = 5000010; }
};
Object.entries(MEXIDAS).forEach(([nome, mexer]) => teste('não edita nem cancela: ' + nome, () => {
  const amb = criarAmbiente(), reg = lancar(amb);
  mexer(amb);
  const antes = copia(amb);
  const e = j(amb.ctx.lancSalvar(editar(reg, { itens: [DOIS()[0]] })));
  const c = j(amb.ctx.lancCancelar({ idEnvio: 'cancela-0002', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 1, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Outro erro' }));
  [e, c].forEach((r) => { assert.strictEqual(r.ok, false); assert.match(r.problemas[0], /alterado direto/); });
  assert.strictEqual(copia(amb), antes);
}));

teste('cancelar tira as linhas da aba, guarda cópia no histórico e não libera o número', () => {
  const { amb } = comLinhaDepois();
  const r = j(amb.ctx.lancCancelar({ idEnvio: 'cancela-0003', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 1, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Outro erro' }));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(doManifesto(amb, 175001).length, 0);
  assert.deepStrictEqual(doManifesto(amb, 170009).map((x) => x[0]), [5]);
  const ultima = amb.ctx.repoLerLancamentos_().pop();
  assert.strictEqual(JSON.parse(ultima.linhas).length, 2);
  assert.match(j(amb.ctx.lancSalvar(envio())).problemas[0], /já foi lançado/);
  const de = j(amb.ctx.lancSalvar(envio({ numero: 175002 })));
  assert.match(de.problemas.join(' '), /já enviado/);
});

teste('pago ou com nota no controle: não edita nem cancela', () => {
  const amb = criarAmbiente({ pagamentos: [[175001, 'Sim', 'k', 'NF-9']] }), reg = lancar(amb), antes = copia(amb);
  const e = j(amb.ctx.lancSalvar(editar(reg, { itens: [DOIS()[0]] })));
  const c = j(amb.ctx.lancCancelar({ idEnvio: 'cancela-0004', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 1, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Outro erro' }));
  [e, c].forEach((r) => assert.match(r.problemas[0], /já está pago e está na nota fiscal NF-9/));
  assert.strictEqual(copia(amb), antes);
});

teste('sem acesso ao controle: lança, mas não edita nem cancela', () => {
  const amb = criarAmbiente({ semControle: true }), reg = lancar(amb);
  assert.match(reg.bloqueio || j(amb.ctx.lancDadosIniciais()).lancamentos[0].bloqueio, /não consegui conferir/);
  assert.match(j(amb.ctx.lancSalvar(editar(reg, { itens: [DOIS()[0]] }))).problemas[0], /não consegui conferir/);
  assert.match(j(amb.ctx.lancCancelar({ idEnvio: 'cancela-0005', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 1, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Outro erro' })).problemas[0], /não consegui conferir/);
});

teste('manifesto digitado à mão não pode ser cancelado pela tela', () => {
  const amb = criarAmbiente();
  assert.match(j(amb.ctx.lancCancelar({ idEnvio: 'cancela-0006', numero: 170001, versaoBase: 1, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Outro erro' })).problemas[0], /não foi lançado por esta tela/);
});

// ── execução interrompida ───────────────────────────────────────────────────
/** Imita a execução caindo depois de escrever (ou antes), sem confirmar a versão. */
function interrompido(estragar) {
  const amb = criarAmbiente(), e = envio();
  amb.ctx.lancSalvar(e);
  const aba = amb.pcp.getSheetByName('APP_LANCAMENTOS'), cab = aba.celulas[0];
  aba.celulas[1][cab.indexOf('Gravação')] = 'Pendente';
  estragar(amb);
  return { amb, e };
}

teste('pendente com as linhas na planilha vira Gravado e o reenvio não duplica', () => {
  const { amb, e } = interrompido(() => {});
  const r = j(amb.ctx.lancSalvar(e));
  assert.strictEqual(r.repetido, true);
  assert.deepStrictEqual(versoes(amb), ['1:Ativo:Gravado']);
  assert.strictEqual(doManifesto(amb, 175001).length, 2);
});

teste('pendente sem nada na planilha vira Falhou e o reenvio grava', () => {
  const { amb, e } = interrompido((amb) => amb.entregas.deleteRows(5, 2));
  assert.strictEqual(j(amb.ctx.lancSalvar(e)).ok, true);
  assert.deepStrictEqual(versoes(amb), ['1:Ativo:Falhou', '1:Ativo:Gravado']);
});

teste('pendente pela metade bloqueia o manifesto até conferirem a planilha', () => {
  const { amb, e } = interrompido((amb) => amb.entregas.deleteRows(6, 1));
  const r = j(amb.ctx.lancSalvar(e));
  assert.strictEqual(r.ok, false);
  assert.match(r.problemas[0], /pela metade/);
  lancar(amb, { numero: 175002, itens: [item(6000008, 50, 'ENTREGA', 95)] });
});

// ── base de erros ───────────────────────────────────────────────────────────
const aba = (amb, nome) => amb.pcp.getSheetByName(nome).celulas;
const base = (amb) => j(amb.ctx.repoLerOcorrencias_());
const mesAtual = hoje.slice(0, 7), mesBR = hoje.slice(5, 7) + '/' + hoje.slice(0, 4);
/** Um bloco do resumo: as linhas entre o título e o "Total", já sem as células vazias do fim. */
const bloco = (amb, titulo) => {
  const l = aba(amb, 'APP_RESUMO_ERROS'), i = l.findIndex((x) => x[0] === titulo), f = l.findIndex((x, k) => k > i && x[0] === 'Total');
  return l.slice(i + 1, f + 1).map((x) => x.slice(0, 5));
};

teste('excluir e alterar exigem o tipo de erro; lançar não', () => {
  const amb = criarAmbiente(), reg = lancar(amb), antes = copia(amb);
  assert.match(j(amb.ctx.lancSalvar(editar(reg, { itens: [DOIS()[0]], categoriaErro: '' }))).problemas[0], /o que aconteceu/);
  assert.match(j(amb.ctx.lancCancelar({ idEnvio: 'cancela-0010', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 1, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Qualquer' })).problemas[0], /o que aconteceu/);
  assert.strictEqual(copia(amb), antes);
  assert.deepStrictEqual(base(amb), []);
});

teste('cada alteração e exclusão vira uma linha na base, com quem fez, quem lançou e o frete', () => {
  const amb = criarAmbiente(), reg = lancar(amb, { responsavel: 'Bia Teste' });
  amb.entrar('outra@soreparos.com.br');
  const e = j(amb.ctx.lancSalvar(editar(reg, { responsavel: 'Bia Teste', itens: [DOIS()[0]] })));
  assert.strictEqual(e.ok, true, JSON.stringify(e));
  const envioExclusao = { idEnvio: 'cancela-0011', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 2, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Mudança de rota ou entrega cancelada' };
  amb.ctx.lancCancelar(envioExclusao);
  amb.ctx.lancCancelar(envioExclusao);   // reenvio não duplica
  const l = base(amb);
  assert.deepStrictEqual(l.map((o) => [o.mes, o.tipo, o.categoria, o.manifesto, o.freteAntes, o.freteDepois, o.diferenca]), [
    [mesAtual, 'Alteração', 'Pedido errado ou esquecido', 175001, 425, 330, -95],
    [mesAtual, 'Exclusão', 'Mudança de rota ou entrega cancelada', 175001, 330, 0, -330]
  ]);
  assert.deepStrictEqual([l[1].responsavel, l[1].lancadoPor, l[1].feitoPor, l[1].motivo, l[1].pedidos, l[1].motoristaDepois],
    ['Bia Teste', 'colaborador@soreparos.com.br', 'outra@soreparos.com.br', 'viagem não aconteceu hoje', '6000001', '']);
  assert.deepStrictEqual(bloco(amb, 'Tipo de erro'), [['Pedido errado ou esquecido', 0, 1, 1, -95], ['Total', 0, 1, 1, -95]]);
  assert.deepStrictEqual(bloco(amb, 'Erros por responsável pelo lançamento'), [['Bia Teste', 0, 1, 1, -95], ['Total', 0, 1, 1, -95]]);
  assert.deepStrictEqual(bloco(amb, 'Ajuste da operação (não é erro)'), [['Mudança de rota ou entrega cancelada', 1, 0, 1, -330], ['Total', 1, 0, 1, -330]]);
  assert.ok(aba(amb, 'APP_RESUMO_ERROS').some((x) => x[0] === 'Mês ' + mesBR));
});

teste('o que aconteceu: os dois grupos são aceitos, e os nomes antigos do histórico continuam classificados', () => {
  const amb = criarAmbiente(), l = amb.ctx.CONFIG.LANCAMENTO;
  const R = amb.ctx.regrasLancamento_();
  const todos = j(R.GRUPOS_DO_QUE_ACONTECEU).reduce((a, g) => a.concat(g.opcoes), []);
  assert.deepStrictEqual(todos, j(R.TIPOS_DE_ERRO));
  assert.strictEqual(new Set(todos).size, todos.length, 'sem opção repetida');
  todos.forEach((x) => assert.deepStrictEqual(j(R.problemaDoTipoDeErro(x)), []));
  assert.ok(l.AJUSTES_DA_OPERACAO.every((x) => amb.ctx.ehAjuste_(x)) && !l.ERROS_DE_LANCAMENTO.some((x) => amb.ctx.ehAjuste_(x)));
  assert.deepStrictEqual(['Motorista recusou', 'Volume/peso acima da tara do veículo', 'Não coube no veículo', 'Pedido errado ou faltando', 'Outro', ''].map((x) => amb.ctx.ehAjuste_(x)),
    [true, true, true, false, false, false]);
  // um nome antigo não é mais aceito em um envio novo
  assert.strictEqual(R.problemaDoTipoDeErro('Motorista recusou').length, 1);
});

teste('troca do fictício não pede tipo de erro nem conta nos totais; com pedido mudado junto, conta', () => {
  const amb = criarAmbiente(), reg = lancar(amb, { motorista: { nome: 'Ficticio', placa: 'TOC-01(F)' } });
  const t = j(amb.ctx.lancSalvar(editar(reg, { motorista: ZECA, categoriaErro: '' })));
  assert.strictEqual(t.ok, true, JSON.stringify(t));
  const outro = lancar(amb, { numero: 175002, itens: [item(6000008, 50, 'ENTREGA', 95)], motorista: { nome: 'Ficticio', placa: 'TOC-02(F)' } });
  const junto = editar(outro, { motorista: ZECA, itens: [item(6000018, 50, 'ENTREGA', 95)], categoriaErro: '' });
  assert.match(j(amb.ctx.lancSalvar(junto)).problemas[0], /o que aconteceu/);
  assert.deepStrictEqual(base(amb).map((o) => [o.tipo, o.categoria, o.motoristaAntes, o.motoristaDepois]), [['Troca de fictício', '', 'Ficticio TOC-01(F)', 'Zeca']]);
  assert.deepStrictEqual(bloco(amb, 'Tipo de erro'), [['Total', 0, 0, 0, 0]]);
  assert.ok(aba(amb, 'APP_RESUMO_ERROS').some((x) => x[0] === 'Trocas de fictício (não contam como erro)' && x[1] === 1));
});

teste('se a base falhar, a exclusão continua valendo e é completada depois, sem repetir', () => {
  const amb = criarAmbiente(), reg = lancar(amb), resumo = amb.pcp.getSheetByName('APP_OCORRENCIAS');
  resumo.falhas = [resumo.escritas + 1];
  assert.strictEqual(j(amb.ctx.lancCancelar({ idEnvio: 'cancela-0012', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 1, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Outro erro' })).ok, true);
  assert.deepStrictEqual(base(amb), []);
  assert.match(amb.ctx.atualizarBaseDeErros(), /^1 ocorrência/);
  assert.match(amb.ctx.atualizarBaseDeErros(), /^0 ocorrência/);
  assert.strictEqual(base(amb).length, 1);
});

teste('setup acrescenta a coluna nova numa APP_LANCAMENTOS antiga, sem mexer no que há nela', () => {
  const amb = criarAmbiente(), reg = lancar(amb), l = aba(amb, 'APP_LANCAMENTOS');
  const col = l[0].indexOf('Tipo de erro');
  l[0].fill('', col); l[1].fill('', col);   // aba de antes das duas últimas colunas
  const antes = JSON.stringify(l.map((x) => x.slice(0, col)));
  assert.match(amb.ctx.setup(), /Colunas criadas na APP_LANCAMENTOS: Tipo de erro, Quem alterou ou excluiu/);
  assert.strictEqual(aba(amb, 'APP_LANCAMENTOS')[0][col], 'Tipo de erro');
  assert.strictEqual(JSON.stringify(aba(amb, 'APP_LANCAMENTOS').map((x) => x.slice(0, col))), antes);
  assert.strictEqual(j(amb.ctx.lancSalvar(editar(reg, { itens: [DOIS()[0]] }))).ok, true);
});

const fora = (amb) => j(amb.ctx.repoLerPedidosFora_());

teste('pedido retirado ou alterado na edição e pedidos do manifesto excluído são guardados com os dados de antes', () => {
  const amb = criarAmbiente(), reg = lancar(amb, { responsavel: 'Bia Teste', itens: DOIS().concat(item(6000003, 50, 'ENTREGA', 95)) });
  assert.deepStrictEqual(fora(amb), []);
  // sai o 6000002, o 6000001 muda de peso, o 6000003 fica igual e entra um novo
  const e = j(amb.ctx.lancSalvar(editar(reg, { responsavel: 'Bia Teste', itens: [item(6000001, 2000, 'TONELADA', 110), item(6000003, 50, 'ENTREGA', 95), item(6000004, 60, 'ENTREGA', 95)] })));
  assert.strictEqual(e.ok, true, JSON.stringify(e));
  assert.deepStrictEqual(fora(amb).map((p) => [p.situacao, p.pedido, p.peso, p.valor, p.pesoNovo, p.valorNovo, p.diferenca, p.categoria]), [
    ['Saiu: retirado na edição', 6000002, 400, 95, null, null, -95, 'Pedido errado ou esquecido'],
    ['Alterado', 6000001, 3000, 330, 2000, 220, -110, 'Pedido errado ou esquecido']
  ]);
  const envioExclusao = { idEnvio: 'fora-exclui-1', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 2, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Motorista recusou ou ficou indisponível' };
  amb.ctx.lancCancelar(envioExclusao);
  amb.ctx.lancCancelar(envioExclusao);
  amb.ctx.atualizarBaseDeErros();   // completar de novo não repete
  const excluidos = fora(amb).slice(2);
  assert.deepStrictEqual(excluidos.map((p) => [p.situacao, p.pedido, p.peso, p.valor, p.diferenca]), [
    ['Saiu: manifesto excluído', 6000001, 2000, 220, -220], ['Saiu: manifesto excluído', 6000003, 50, 95, -95], ['Saiu: manifesto excluído', 6000004, 60, 95, -95]
  ]);
  assert.deepStrictEqual([excluidos[0].manifesto, excluidos[0].motorista, excluidos[0].responsavel, excluidos[0].categoria, excluidos[0].motivo, excluidos[0].mes],
    [175001, 'Zeca', 'Bia Teste', 'Motorista recusou ou ficou indisponível', 'viagem não aconteceu hoje', mesAtual]);
});

teste('troca de motorista sem mexer nos pedidos não guarda pedido nenhum', () => {
  const amb = criarAmbiente(), reg = lancar(amb);
  assert.strictEqual(j(amb.ctx.lancSalvar(editar(reg, { motorista: { nome: 'Rui', placa: 'CCC-0C03' } }))).ok, true);
  assert.deepStrictEqual(fora(amb), []);
});

teste('sem a aba nova (setup não rodado) a edição vale, e o setup guarda o que ficou para trás', () => {
  const amb = criarAmbiente(), reg = lancar(amb), abas = amb.pcp.getSheets();
  abas.splice(abas.findIndex((a) => a.getName() === 'APP_EXCLUIDOS_ALTERADOS'), 1);
  assert.strictEqual(j(amb.ctx.lancSalvar(editar(reg, { itens: [DOIS()[0]] }))).ok, true);
  assert.match(amb.ctx.setup(), /1 pedido\(s\) excluídos ou alterados guardados/);
  assert.deepStrictEqual(fora(amb).map((p) => p.pedido), [6000002]);
});

teste('relatório do mês para a tela: totais, tipos de erro, responsáveis e pedidos, sem contar trocas de fictício', () => {
  const amb = criarAmbiente(), reg = lancar(amb, { responsavel: 'Bia Teste' });
  let r = j(comoGestor(amb, ''));
  assert.deepStrictEqual([r.mes, r.meses, r.ocorrencias, r.pedidos], [mesAtual, [mesAtual], [], []]);
  amb.ctx.lancSalvar(editar(reg, { responsavel: 'Bia Teste', itens: [item(6000001, 2000, 'TONELADA', 110)] }));
  amb.ctx.lancCancelar({ idEnvio: 'relatorio-0001', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 2, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Motorista recusou ou ficou indisponível' });
  const outro = lancar(amb, { numero: 175002, motorista: { nome: 'Ficticio', placa: 'TOC-01(F)' }, itens: [item(6000040, 50, 'ENTREGA', 95)] });
  amb.ctx.lancSalvar(editar(outro, { motorista: ZECA, itens: [item(6000040, 50, 'ENTREGA', 95)], categoriaErro: '' }));
  r = j(comoGestor(amb, mesAtual));
  assert.deepStrictEqual(r.totais, { exclusoes: 1, alteracoes: 1, diferenca: -425, trocas: 1, erros: 1, ajustes: 1, pedidosSairam: 2, pedidosAlterados: 1 });
  assert.deepStrictEqual(r.porTipo.map((g) => [g.nome, g.total, g.diferenca]), [['Pedido errado ou esquecido', 1, -205]]);
  assert.deepStrictEqual(r.porAjuste.map((g) => [g.nome, g.total, g.diferenca]), [['Motorista recusou ou ficou indisponível', 1, -220]]);
  assert.deepStrictEqual(r.porResponsavel.map((g) => [g.nome, g.exclusoes, g.alteracoes]), [['Bia Teste', 0, 1]]);
  assert.deepStrictEqual(r.ocorrencias.map((o) => o.natureza), ['', 'Ajuste', 'Erro']);
  assert.deepStrictEqual(r.ocorrencias.map((o) => o.tipo), ['Troca de fictício', 'Exclusão', 'Alteração']);
  assert.deepStrictEqual(r.pedidos.map((p) => [p.pedido, p.situacao]), [[6000001, 'Saiu: manifesto excluído'], [6000001, 'Alterado'], [6000002, 'Saiu: retirado na edição']]);
  const vazio = j(comoGestor(amb, '2025-01'));
  assert.deepStrictEqual([vazio.mes, vazio.ocorrencias.length, vazio.totais.exclusoes], ['2025-01', 0, 0]);
});

teste('manifestos de uma data, mesmo fora dos recentes', () => {
  const amb = criarAmbiente();
  const ontem = (() => { const d = new Date(Date.now() - 86400000), z = (x) => String(x).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); })();
  lancar(amb, { data: ontem });
  lancar(amb, { numero: 175002, itens: [item(6000050, 50, 'ENTREGA', 95)] });
  amb.ctx.CONFIG.LANCAMENTO.MAX_LISTA = 1;
  assert.deepStrictEqual(j(amb.ctx.lancDadosIniciais()).lancamentos.map((r) => r.numero), [175002]);
  amb.ctx.CONFIG.LANCAMENTO.MAX_LISTA = 200;
  assert.deepStrictEqual(j(amb.ctx.lancDaData(ontem)).map((r) => [r.numero, r.data, r.semLinhas]), [[175001, ontem, false]]);
  assert.deepStrictEqual(j(amb.ctx.lancDaData('2025-01-01')), []);
  assert.throws(() => amb.ctx.lancDaData('ontem'), /Data inválida/);
});

teste('manifesto digitado direto na planilha aparece na data; o lançado pela tela não', () => {
  const amb = criarAmbiente();
  const hoje = amb.ctx.agoraTexto_('yyyy-MM-dd');
  lancar(amb, { data: hoje });
  const lida = amb.ctx.repoLerEntregas_(), livre = lida.linhas.filter((l) => l._pedido).pop()._linha + 1;
  const valores = { responsavel: 'Ana Teste', data: hoje.split('-').reverse().join('/'), pedido: 6000099, peso: 650, manifesto: 175050, motorista: 'Motorista B', valorPago: 120 };
  Object.keys(valores).forEach((c) => lida.sheet.getRange(livre, lida.mapa[c]).setValue(valores[c]));
  assert.deepStrictEqual(j(amb.ctx.lancDaPlanilha(hoje)), [{ numero: 175050, data: hoje, motorista: 'Motorista B', responsavel: 'Ana Teste', peso: 650, frete: 120, pedidos: [6000099] }]);
  assert.deepStrictEqual(j(amb.ctx.lancDaPlanilha('2025-01-01')), []);
  assert.throws(() => amb.ctx.lancDaPlanilha('ontem'), /Data inválida/);
});

function digitado(amb, data, extra) {
  const lida = amb.ctx.repoLerEntregas_(), livre = lida.linhas.filter((l) => l._pedido).pop()._linha + 1;
  const valores = Object.assign({ responsavel: 'Ana Teste', data: data.split('-').reverse().join('/'), pedido: 6000099, peso: 650, custo: 120, tipo: 'ENTREGA', manifesto: 175050, motorista: 'Motorista B', valorPago: 120, motivo: 'anotado à mão' }, extra);
  Object.keys(valores).forEach((c) => lida.sheet.getRange(livre, lida.mapa[c]).setValue(valores[c]));
}

teste('manifesto digitado é assumido sem mexer na planilha, e depois dá para mudar a data mantendo o Motivo', () => {
  const amb = criarAmbiente(), hoje = amb.ctx.agoraTexto_('yyyy-MM-dd');
  digitado(amb, hoje);
  const antes = j(amb.ctx.repoLerEntregas_().linhas);
  const a = j(amb.ctx.lancAssumir(175050));
  assert.strictEqual(a.ok, true, JSON.stringify(a));
  assert.deepStrictEqual([a.registro.versao, a.registro.frete, a.registro.data], [1, 120, hoje]);
  assert.deepStrictEqual(j(amb.ctx.repoLerEntregas_().linhas), antes);
  assert.deepStrictEqual(j(amb.ctx.lancDaPlanilha(hoje)), []);
  assert.strictEqual(j(amb.ctx.lancAssumir(175050)).registro.versao, 1);
  const ontem = new Date(Date.parse(hoje) - 864e5).toISOString().slice(0, 10), r = a.registro;
  const e = j(amb.ctx.lancSalvar({ idEnvio: 'muda-data-0001', numero: 175050, data: ontem, motorista: r.motorista, itens: r.itens, frete: null, motivoViagem: '', responsavel: r.responsavel,
    motivoAlteracao: 'lançado no dia errado', categoriaErro: 'Outro erro', alteradoPor: 'Ana Teste', versaoBase: 1 }));
  assert.strictEqual(e.ok, true, JSON.stringify(e));
  const linha = amb.ctx.entregasDoManifesto_(amb.ctx.repoLerEntregas_(), 175050)[0];
  assert.deepStrictEqual([linha.data, linha.valorPago, linha.motivo], [ontem, 120, 'anotado à mão']);
});

teste('manifesto digitado pode ser excluído; com Extra Manual ele não é assumido', () => {
  const amb = criarAmbiente(), hoje = amb.ctx.agoraTexto_('yyyy-MM-dd');
  digitado(amb, hoje);
  j(amb.ctx.lancAssumir(175050));
  const c = j(amb.ctx.lancCancelar({ idEnvio: 'cancela-0099', alteradoPor: 'Ana Teste', numero: 175050, versaoBase: 1, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Outro erro' }));
  assert.strictEqual(c.ok, true, JSON.stringify(c));
  assert.strictEqual(amb.ctx.entregasDoManifesto_(amb.ctx.repoLerEntregas_(), 175050).length, 0);
  digitado(amb, hoje, { manifesto: 175051, extra: 10 });
  assert.match(j(amb.ctx.lancAssumir(175051)).problemas[0], /Extra Manual/);
});

// ── alertas na coluna Motivo ────────────────────────────────────────────────
teste('frete acima do piso e peso acima da capacidade vão para o Motivo da primeira linha, com a marca [Alerta]', () => {
  const amb = criarAmbiente();
  lancar(amb, { itens: [item(6000001, 10120, 'TONELADA', 110), item(5000001, 400, 'ENTREGA', 95, { repeticaoCategoria: 'Reentrega', repeticaoTexto: 'cliente não estava no local' })] });
  assert.strictEqual(celula(amb, 5, 'N'),
    '[Alerta] Frete acima do piso: R$ 1.208,20, piso do TOCO R$ 1.100,00 (R$ 108,20 a mais) | [Alerta] Peso acima da capacidade: carga 10.520 kg, TOCO 10.000 kg (520 kg a mais)');
  assert.strictEqual(celula(amb, 6, 'N'), 'Reenvio, 2ª entrega (anterior: manifesto 170.001, 01/09/2026, Manual): Reentrega, cliente não estava no local');
});

teste('o alerta vem depois da justificativa escrita, some quando a edição resolve e a edição continua liberada', () => {
  const amb = criarAmbiente({ usuario: TR });
  const reg = lancar(amb, { frete: 1300, motivoViagem: 'ajuda de custo combinada hoje', itens: [item(6000001, 10500, 'TONELADA', 110)] });
  assert.match(celula(amb, 5, 'N'), /^Frete: ajuda de custo combinada hoje \| \[Alerta\] Frete acima do piso.* \| \[Alerta\] Peso acima/);
  const r = j(amb.ctx.lancSalvar(editar(reg, { itens: [item(6000001, 3000, 'TONELADA', 110)] })));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(celula(amb, 5, 'N'), '');
});

// ── pedidos com mais de uma viagem ──────────────────────────────────────────
teste('retorno de manifesto: o motivo da lista basta; sem motivo ou "Outro" sem frase não passa', () => {
  const R = criarAmbiente().ctx.regrasLancamento_();
  const problemas = (extra) => R.avaliarItem(Object.assign({ pedido: 1, peso: 10, repeticaoCategoria: R.CATEGORIA_RETORNO, repeticaoTexto: '' }, extra), { frota: true, anteriores: [{ manifesto: 1 }] }).problemas.map((p) => p.campo);
  assert.deepStrictEqual(Array.from(problemas({ repeticaoTexto: 'Avaria' })), []);
  assert.deepStrictEqual(Array.from(problemas({})), ['retornoMotivo']);
  assert.deepStrictEqual(Array.from(problemas({ retornoMotivo: 'Outro' })), ['repeticaoTexto']);
  assert.deepStrictEqual(Array.from(problemas({ repeticaoTexto: 'obra estava fechada no dia' })), []);
});
const reenvio = (pedido) => item(pedido, 60, 'ENTREGA', 95, { repeticaoCategoria: 'Reentrega', repeticaoTexto: 'cliente não estava no local' });
const diaAtras = (k) => { const d = new Date(Date.now() - k * 86400000), z = (x) => String(x).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); };
const brDe = (iso) => iso.split('-').reverse().join('/');

teste('o Motivo conta as viagens e aponta a mais recente; o que saiu ou foi excluído não conta como viagem', () => {
  const amb = criarAmbiente();
  lancar(amb, { itens: [item(6000060, 50, 'ENTREGA', 95)] });
  lancar(amb, { numero: 175002, motorista: { nome: 'Rui', placa: 'CCC-0C03' }, itens: [reenvio(6000060)] });
  lancar(amb, { numero: 175003, itens: [reenvio(6000060)] });
  const linha = doManifesto(amb, 175003)[0][0];
  assert.match(celula(amb, linha, 'N'), /^Reenvio, 3ª entrega \(anterior: manifesto 175\.00[12], \d{2}\/\d{2}\/\d{4}, (Rui|Zeca)\): Reentrega, cliente não estava no local$/);
  // só em manifesto excluído: não vira "2ª entrega"
  const outro = criarAmbiente();
  lancar(outro, { itens: [item(6000061, 50, 'ENTREGA', 95)] });
  outro.ctx.lancCancelar({ idEnvio: 'repet-excl-1', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 1, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Outro erro' });
  lancar(outro, { numero: 175002, itens: [reenvio(6000061)] });
  assert.strictEqual(celula(outro, doManifesto(outro, 175002)[0][0], 'N'), 'Reenvio (estava no manifesto 175.001, excluído): Reentrega, cliente não estava no local');
});

teste('relatório de pedidos repetidos: inclui o digitado à mão, conta por manifesto e pela data da viagem, e aponta sem motivo', () => {
  const antigo = new Date(2026, 8, 1), agora = new Date(); agora.setHours(0, 0, 0, 0);
  const amb = criarAmbiente({ manuais: [
    { pedido: 5000001, manifesto: 170001, data: antigo, motorista: 'Zeca', custo: 95, responsavel: 'Ana Teste' },
    { pedido: 5000001, manifesto: 170005, data: agora, motorista: 'Rui', custo: 95, motivo: '[Alerta] Peso acima da capacidade: carga 1 kg', responsavel: 'Bia Teste' },
    { pedido: 5000002, manifesto: 170002, data: antigo }, { pedido: 5000002, manifesto: 170002, data: antigo },   // duas linhas no mesmo manifesto
    { pedido: 5000003, manifesto: 170003, data: antigo }, { pedido: 5000003, manifesto: 170004, data: antigo, motivo: 'entrega parcial combinada' }
  ] });
  lancar(amb, { numero: 175001, itens: [reenvio(5000001)] });
  const r = j(comoGestor(amb, mesAtual)).repetidos;
  assert.deepStrictEqual(r.totais, { pedidos: 1, viagens: 2, valor: 190, semMotivo: 1 });
  const p = r.pedidos[0];
  assert.deepStrictEqual([p.pedido, p.viagens.length, p.valorTotal, p.valorDasSeguintes], [5000001, 3, 285, 190]);
  assert.deepStrictEqual(p.viagens.map((v) => [v.ordem, v.manifesto, v.motorista, v.responsavel, v.comMotivo, v.causa, v.origem]), [
    [1, 170001, 'Zeca', 'Ana Teste', false, '', 'Planilha'], [2, 170005, 'Rui', 'Bia Teste', false, '', 'Planilha'], [3, 175001, 'Zeca', 'Ana Teste', true, 'Reentrega', 'Tela']
  ]);
  const setembro = j(comoGestor(amb, '2026-09'));
  assert.deepStrictEqual(setembro.repetidos.pedidos.map((x) => [x.pedido, x.semMotivoNoMes]), [[5000003, 0]]);
  assert.ok(setembro.meses.includes('2026-09'));
});

teste('alterar e excluir exigem o nome de quem fez, que aparece no histórico, na base e no relatório', () => {
  const amb = criarAmbiente(), reg = lancar(amb, { responsavel: 'Ana Teste' }), antes = copia(amb);
  for (const alteradoPor of ['', 'Fulano de Fora']) {
    assert.match(j(amb.ctx.lancSalvar(editar(reg, { itens: [DOIS()[0]], alteradoPor }))).problemas[0], /quem está alterando/);
    assert.match(j(amb.ctx.lancCancelar({ idEnvio: 'quem-0001', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 1, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Outro erro', alteradoPor })).problemas[0], /quem está excluindo/);
  }
  assert.strictEqual(copia(amb), antes);
  const e = j(amb.ctx.lancSalvar(editar(reg, { itens: [DOIS()[0]], alteradoPor: 'Bia Teste', categoriaErro: 'Não coube no veículo' })));
  assert.deepStrictEqual([e.registro.responsavelDoLancamento, e.registro.alteracoes[0].nome, e.registro.alteracoes[0].categoria], ['Ana Teste', 'Bia Teste', 'Não coube no veículo']);
  const c = j(amb.ctx.lancCancelar({ idEnvio: 'quem-0002', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 2, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Outro erro', alteradoPor: 'Bia Teste' }));
  assert.strictEqual(c.registro.cancelado.nome, 'Bia Teste');
  assert.deepStrictEqual(base(amb).map((o) => [o.responsavel, o.alteradoPor]), [['Ana Teste', 'Bia Teste'], ['Ana Teste', 'Bia Teste']]);
  assert.deepStrictEqual(j(amb.ctx.repoLerPedidosFora_()).map((p) => p.alteradoPor), ['Bia Teste', 'Bia Teste']);
  assert.strictEqual(j(comoGestor(amb, mesAtual)).ocorrencias[0].alteradoPor, 'Bia Teste');
});

teste('o Relatório é só da transportesr@: as outras contas são recusadas pelo servidor', () => {
  const amb = criarAmbiente(), antes = amb.sessao.usuario;
  lancar(amb);
  for (const conta of ['colaborador@soreparos.com.br', 'pcp@soreparos.com.br', '']) {
    amb.entrar(conta);
    assert.throws(() => amb.ctx.lancRelatorio(''), /Relatório é só da conta transportesr@soreparos\.com\.br/);
    assert.strictEqual(amb.ctx.podeVerRelatorio_(conta), false);
  }
  amb.entrar('TransporteSR@soreparos.com.br ');
  assert.strictEqual(j(amb.ctx.lancRelatorio('')).mes, mesAtual);
  amb.entrar(antes);
});

// ── linhas apagadas à mão ───────────────────────────────────────────────────
const excluir = (amb, extra) => j(amb.ctx.lancCancelar(Object.assign({ idEnvio: 'apagada-0001', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 1, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Outro erro' }, extra)));
const daLista = (amb) => j(amb.ctx.lancDadosIniciais()).lancamentos.find((r) => r.numero === 175001);

teste('todas as linhas apagadas à mão: a lista avisa, a exclusão é registrada sem mexer na planilha', () => {
  const amb = criarAmbiente(), reg = lancar(amb, { motorista: { nome: 'Ficticio', placa: 'TOC-01(F)' } });
  assert.strictEqual(daLista(amb).semLinhas, false);
  amb.entregas.deleteRows(5, 2);
  assert.strictEqual(daLista(amb).semLinhas, true);
  assert.match(j(amb.ctx.lancSalvar(editar(reg, { itens: [DOIS()[0]] }))).problemas[0], /foram apagadas direto.*use "Excluir"/);
  const antes = copia(amb), escritas = amb.entregas.escritas;
  const r = excluir(amb);
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(copia(amb), antes);
  assert.strictEqual(amb.entregas.escritas, escritas);
  const o = base(amb)[0];
  assert.deepStrictEqual([o.tipo, o.categoria, o.freteDepois, o.diferenca], ['Exclusão', 'Outro erro', 0, -425]);
  assert.match(o.mudancas, /já tinham sido apagadas direto/);
  assert.strictEqual(daLista(amb).semLinhas, false);
  lancar(amb, { numero: 175002, motorista: { nome: 'Ficticio', placa: 'TOC-01(F)' }, itens: [item(6000030, 50, 'ENTREGA', 95)] });
});

teste('só o número trocado nas linhas: continua bloqueado e diz onde está o pedido', () => {
  const amb = criarAmbiente();
  lancar(amb);
  amb.entregas.celulas[4][col('I')] = 175999;
  amb.entregas.celulas[5][col('I')] = '';
  const antes = copia(amb), r = excluir(amb);
  assert.strictEqual(r.ok, false);
  assert.match(r.problemas[0], /pedido 6000001 do manifesto 175001 continua.*linha 5, manifesto 175999/);
  assert.strictEqual(copia(amb), antes);
  assert.deepStrictEqual(versoes(amb), ['1:Ativo:Gravado']);
});

teste('linhas apagadas de um manifesto pago continuam protegidas', () => {
  const amb = criarAmbiente({ pagamentos: [[175001, 'Sim', 'k', 'NF-9']] });
  lancar(amb);
  amb.entregas.deleteRows(5, 2);
  assert.match(excluir(amb).problemas[0], /já está pago/);
  assert.deepStrictEqual(versoes(amb), ['1:Ativo:Gravado']);
});

// ── pedido leve cobrado por tonelada ────────────────────────────────────────
teste('qualquer conta cobra por tonelada um pedido leve, sem justificativa; o motivo é gravado sozinho', () => {
  const amb = criarAmbiente();
  const reg = lancar(amb, { itens: [item(6000001, 3000, 'TONELADA', 110), item(6000002, 125, 'TONELADA', 110)] });
  assert.strictEqual(reg.frete, 343.75);
  assert.strictEqual(celula(amb, 6, 'G'), 'TONELADA');
  assert.strictEqual(celula(amb, 6, 'N'), 'Cobrado por tonelada (economia de R$ 81,25 sobre a entrega)');
  assert.strictEqual(celula(amb, 5, 'N'), '');
});

teste('vale em viagem só de pedidos leves e quando sai mais caro que a entrega', () => {
  const amb = criarAmbiente();
  const reg = lancar(amb, { itens: [item(6000001, 999, 'TONELADA', 110)] });
  assert.strictEqual(reg.frete, 109.89);
  assert.strictEqual(celula(amb, 5, 'N'), 'Cobrado por tonelada (R$ 14,89 a mais que a entrega)');
  // editar outra coisa depois não passa a pedir justificativa
  const r = j(amb.ctx.lancSalvar(editar(reg, { itens: [item(6000001, 999, 'TONELADA', 110), item(6000002, 125, 'TONELADA', 110)] })));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
});

teste('o que continua restrito: motoboy, tonelada acima da tarifa, Noturna e Interestadual', () => {
  const amb = criarAmbiente();
  const recusa = (itens, motorista, parte) => {
    const r = j(amb.ctx.lancSalvar(envio({ itens, motorista: motorista || ZECA })));
    assert.strictEqual(r.ok, false, JSON.stringify(r));
    assert.match(r.problemas.join(' '), parte);
  };
  recusa([item(6000001, 125, 'TONELADA', 110)], { nome: 'MOTOBOY', placa: 'DDD-0D04' }, /pode trocar o tipo/);
  recusa([item(6000001, 125, 'TONELADA', 120)], null, /acima de R\$ 110/);
  recusa([item(6000001, 125, 'NOTURNA', 300, { obs: 'viagem combinada para a noite' })], null, /Noturna e Interestadual/);
  // tarifa abaixo da tabela continua pedindo explicação
  recusa([item(6000001, 125, 'TONELADA', 90)], null, /explique o valor diferente/);
});

// ── fila ────────────────────────────────────────────────────────────────────
teste('quem é lançado sai da fila da data', () => {
  const amb = criarAmbiente();
  amb.ctx.lancFilaMarcar(hoje, ZECA);
  amb.ctx.lancFilaMarcar(hoje, { nome: 'Rui', placa: 'CCC-0C03' });
  lancar(amb);
  const f = j(amb.ctx.lancFila(hoje));
  assert.deepStrictEqual(f.naFila.map((x) => x.nome), ['Rui']);
  assert.deepStrictEqual(f.roteirizados.map((x) => [x.nome, x.manifesto]), [['Zeca', 175001]]);
});

const COM_PROVISORIO = [['Ficticio', '', '', '', 'Sim'], ['Zeca', 'AAA-0A01', 'TOCO', 10000, 'Sim'], ['Rui', 'CCC-0C03', 'TRUCK', 15000, 'Sim']];
const PROVISORIO = { nome: 'Ficticio', placa: 'TOC-01(F)' };
const RUI = { nome: 'Rui', placa: 'CCC-0C03' };
const naFila = (amb) => j(amb.ctx.lancFila(hoje)).naFila.map((x) => x.nome);

teste('fictícios vêm da CONFIG, cada um com o seu tipo; placas e a linha "Ficticio" do cadastro são ignoradas', () => {
  const amb = criarAmbiente({ motoristas: COM_PROVISORIO, ficticios: ['TOC-02(F)', 'toc-10(F) ', 'TRC-01(F)', 'DEL-01(F)', 'FQM-01(F)', 'XYZ-01(F)', 'TOC-02(F)'] });
  assert.deepStrictEqual(j(amb.ctx.lancDadosIniciais()).motoristas.filter((m) => m.nome === 'Ficticio').map((m) => [m.placa, m.tipoVeiculo, m.capacidade]), [
    ['DEL-01(F)', 'Caminhão pequeno', 5000], ['FQM-01(F)', 'Picape grande', 3000], ['TOC-02(F)', 'TOCO', 10000], ['TOC-10(F)', 'TOCO', 10000],
    ['TRC-01(F)', 'TRUCK', 15000], ['XYZ-01(F)', 'XYZ', null]
  ]);
  assert.match(amb.ctx.conferirPlanilha(), /Fictícios na aba CONFIG: TOC-02\(F\) = TOCO/);
});

teste('o fictício grava "Ficticio" na planilha e guarda o código e o tipo no histórico', () => {
  const amb = criarAmbiente();
  const reg = lancar(amb, { motorista: { nome: 'Ficticio', placa: 'DEL-01(F)' }, itens: [item(6000001, 400, 'ENTREGA', 95)] });
  assert.strictEqual(celula(amb, 5, 'J'), 'Ficticio');
  assert.deepStrictEqual(reg.motorista, { nome: 'Ficticio', placa: 'DEL-01(F)', tipoVeiculo: 'Caminhão pequeno' });
});

teste('um código vale um manifesto por data: outro código, outra data ou o cancelamento liberam', () => {
  const amb = criarAmbiente();
  const um = lancar(amb, { motorista: PROVISORIO });
  const outro = { numero: 175002, itens: [item(6000008, 50, 'ENTREGA', 95)] };
  assert.match(j(amb.ctx.lancSalvar(envio(Object.assign({ motorista: PROVISORIO }, outro)))).problemas[0], /TOC-01\(F\) já está no manifesto 175001/);
  lancar(amb, Object.assign({ motorista: { nome: 'Ficticio', placa: 'TOC-02(F)' } }, outro));
  const amanha = (() => { const d = new Date(Date.now() + 86400000), z = (x) => String(x).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); })();
  lancar(amb, { numero: 175003, data: amanha, motorista: PROVISORIO, itens: [item(6000009, 50, 'ENTREGA', 95)] });
  // editar o próprio manifesto, mantendo o código, continua valendo
  const editado = j(amb.ctx.lancSalvar(editar(um, { motorista: PROVISORIO, itens: [DOIS()[0]] })));
  assert.strictEqual(editado.ok, true, JSON.stringify(editado));
  assert.strictEqual(j(amb.ctx.lancCancelar({ idEnvio: 'cancela-0008', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 2, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Outro erro' })).ok, true);
  lancar(amb, { numero: 175004, motorista: PROVISORIO, itens: [item(6000010, 50, 'ENTREGA', 95)] });
});

teste('o provisório não entra na fila de chegada', () => {
  const amb = criarAmbiente();
  assert.throws(() => amb.ctx.lancFilaMarcar(hoje, PROVISORIO), /não entra na fila/);
  assert.deepStrictEqual(naFila(amb), []);
});

teste('quem assume um manifesto do provisório sai da fila, ligado ao manifesto', () => {
  const amb = criarAmbiente({ motoristas: COM_PROVISORIO });
  amb.ctx.lancFilaMarcar(hoje, ZECA);
  amb.ctx.lancFilaMarcar(hoje, RUI);
  const reg = lancar(amb, { motorista: PROVISORIO });
  assert.deepStrictEqual(naFila(amb), ['Zeca', 'Rui']);
  assert.strictEqual(celula(amb, 5, 'J'), 'Ficticio');
  const r = j(amb.ctx.lancSalvar(editar(reg, { motorista: ZECA, motivoAlteracao: 'terceiro confirmou disponibilidade hoje' })));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(celula(amb, 5, 'J'), 'Zeca');
  const f = j(amb.ctx.lancFila(hoje));
  assert.deepStrictEqual(f.naFila.map((x) => x.nome), ['Rui']);
  assert.deepStrictEqual(f.roteirizados.map((x) => [x.nome, x.manifesto]), [['Zeca', 175001]]);
});

teste('troca que falha não mexe na fila', () => {
  const amb = criarAmbiente({ motoristas: COM_PROVISORIO });
  const reg = lancar(amb, { motorista: PROVISORIO });
  amb.ctx.lancFilaMarcar(hoje, ZECA);
  amb.entregas.falhas = [amb.entregas.escritas + 2];
  assert.throws(() => amb.ctx.lancSalvar(editar(reg, { motorista: ZECA })), /falha simulada/);
  assert.deepStrictEqual(naFila(amb), ['Zeca']);
});

const roteirizados = (amb) => j(amb.ctx.lancFila(hoje)).roteirizados.map((x) => [x.nome, x.manifesto]);
const marcarTodos = (amb) => { amb.ctx.lancFilaMarcar(hoje, ZECA); amb.ctx.lancFilaMarcar(hoje, RUI); amb.ctx.lancFilaMarcar(hoje, { nome: 'MOTOBOY', placa: 'DDD-0D04' }); };
const excluirDaFila = (amb, idEnvio) => j(amb.ctx.lancCancelar({ idEnvio: idEnvio || 'fila-excluir-1', alteradoPor: 'Ana Teste', numero: 175001, versaoBase: 1, motivo: 'viagem não aconteceu hoje', categoriaErro: 'Outro erro' }));

teste('excluir o manifesto devolve o motorista à mesma posição, com o horário que tinha', () => {
  const amb = criarAmbiente();
  marcarTodos(amb);
  const chegada = j(amb.ctx.lancFila(hoje)).naFila[1].chegada;
  lancar(amb, { motorista: RUI });
  assert.deepStrictEqual(naFila(amb), ['Zeca', 'MOTOBOY']);
  assert.strictEqual(excluirDaFila(amb).ok, true);
  const f = j(amb.ctx.lancFila(hoje));
  assert.deepStrictEqual(f.naFila.map((x) => x.nome), ['Zeca', 'Rui', 'MOTOBOY']);
  assert.deepStrictEqual([f.naFila[1].chegada, f.naFila[1].manifesto], [chegada, null]);
  assert.deepStrictEqual(f.roteirizados, []);
});

teste('trocar o motorista: o anterior volta a esperar e o novo sai da fila', () => {
  const amb = criarAmbiente();
  marcarTodos(amb);
  const reg = lancar(amb);
  assert.strictEqual(j(amb.ctx.lancSalvar(editar(reg, { motorista: RUI }))).ok, true);
  assert.deepStrictEqual(naFila(amb), ['Zeca', 'MOTOBOY']);
  assert.deepStrictEqual(roteirizados(amb), [['Rui', 175001]]);
});

teste('mudar a data devolve o motorista na data antiga; editar só pedidos não mexe na fila', () => {
  const amb = criarAmbiente(), reg = (marcarTodos(amb), lancar(amb));
  const so = j(amb.ctx.lancSalvar(editar(reg, { itens: [DOIS()[0]] })));
  assert.deepStrictEqual(roteirizados(amb), [['Zeca', 175001]]);
  const ontem = (() => { const d = new Date(Date.now() - 86400000), z = (x) => String(x).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); })();
  assert.strictEqual(j(amb.ctx.lancSalvar(editar(so.registro, { itens: [DOIS()[0]], data: ontem }))).ok, true);
  assert.deepStrictEqual(naFila(amb), ['Zeca', 'Rui', 'MOTOBOY']);
  assert.deepStrictEqual(roteirizados(amb), []);
});

teste('se ele já marcou outra chegada, volta uma vez só, na posição mais antiga', () => {
  const amb = criarAmbiente();
  marcarTodos(amb);
  lancar(amb);
  amb.ctx.lancFilaMarcar(hoje, ZECA);
  assert.deepStrictEqual(naFila(amb), ['Rui', 'MOTOBOY', 'Zeca']);
  excluirDaFila(amb);
  assert.deepStrictEqual(naFila(amb), ['Zeca', 'Rui', 'MOTOBOY']);
});

teste('exclusão recusada não mexe na fila; o setup conserta o que tinha ficado para trás', () => {
  const amb = criarAmbiente({ pagamentos: [[175001, 'Sim', 'k', 'NF-9']] });
  marcarTodos(amb);
  lancar(amb);
  assert.strictEqual(excluirDaFila(amb).ok, false);
  assert.deepStrictEqual(roteirizados(amb), [['Zeca', 175001]]);
  // como ficou antes desta versão: manifesto excluído no histórico e motorista ainda "Roteirizado"
  const l = amb.pcp.getSheetByName('APP_LANCAMENTOS').celulas, cab = l[0];
  const copiaDaVersao = l[1].slice();
  [['Envio', 'antigo-0001'], ['Versão', 2], ['Situação', 'Cancelado']].forEach(([t, v]) => { copiaDaVersao[cab.indexOf(t)] = v; });
  l[2] = copiaDaVersao;
  assert.match(amb.ctx.setup(), /Fila: 1 motorista/);
  assert.deepStrictEqual(naFila(amb), ['Zeca', 'Rui', 'MOTOBOY']);
  assert.doesNotMatch(amb.ctx.setup(), /Fila: /);
});

teste('setup oculta as abas do sistema e a CONFIG, e só elas', () => {
  const amb = criarAmbiente();
  amb.pcp.getSheets().forEach((s) => { s.oculta = false; });   // o ambiente já nasce com o setup rodado
  assert.match(amb.ctx.setup(), /Abas ocultadas: .*CONFIG/);
  amb.pcp.getSheets().forEach((s) => assert.strictEqual(s.isSheetHidden(), /^APP_|^LOG_APP$|^CONFIG$/.test(s.getName()), s.getName()));
  assert.doesNotMatch(amb.ctx.setup(), /Abas ocultadas/);
});

teste('setup segue quando uma aba protegida não deixa ocultar, e diz qual é', () => {
  const amb = criarAmbiente();
  amb.pcp.getSheets().forEach((s) => { s.oculta = false; });
  amb.pcp.getSheetByName('CONFIG').hideSheet = () => { throw new Error('célula protegida'); };
  const msg = amb.ctx.setup();
  assert.match(msg, /Não consegui ocultar \(aba protegida\): CONFIG\./);
  assert.strictEqual(amb.pcp.getSheetByName('APP_LANCAMENTOS').isSheetHidden(), true);
  assert.match(msg, /APP_RESUMO_ERROS e APP_EXCLUIDOS_ALTERADOS atualizadas/);
});

teste('a Programação diz quando cada manifesto foi gerado e quais pedidos tem, e editar não muda a hora', () => {
  const amb = criarAmbiente(), reg = lancar(amb);
  const ver = () => j(amb.ctx.lancProgramacao(amb.ctx.agoraTexto_('yyyy-MM-dd'))).viagens;
  const antes = j(amb.ctx.progViagens_(reg.data, amb.ctx.lancLer_().grupos, amb.ctx.repoLerProgramacao_(), amb.ctx.progInfoPedidos_()))[0];
  assert.match(antes.gerado, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  assert.deepStrictEqual(antes.numeros, [6000001, 6000002]);
  assert.strictEqual(amb.ctx.progGerado_(null, { id: 'frota-lf-' + Date.UTC(2026, 0, 15, 12).toString(36) + '-abcd1234' }).slice(0, 10), '2026-01-15');
});

teste('grava o nome curto da lista quando o cadastro tem o completo, e a edição continua valendo', () => {
  const amb = criarAmbiente({ validacoes: { 10: { lista: ['Zeca Silva', 'Zeca', 'Rui'], recusa: true } } });
  assert.strictEqual(amb.ctx.ehNomeCurtoDe_('Ney Rocha', 'NEY ROCHA DE MATOS SOBRINHO'), true);
  assert.strictEqual(amb.ctx.ehNomeCurtoDe_('Ney', 'NEY ROCHA'), false);
  assert.strictEqual(amb.ctx.ehNomeCurtoDe_('Rocha Matos', 'NEY ROCHA DE MATOS'), false);
  const lida = amb.ctx.repoLerEntregas_();
  assert.strictEqual(amb.ctx.nomeNaColuna_(lida, 'ZECA SILVA DOS SANTOS'), 'Zeca Silva');
  assert.strictEqual(amb.ctx.nomeNaColuna_(lida, 'ZECA PEREIRA'), 'ZECA PEREIRA');
});

teste('nome trocado à mão pelo curto não bloqueia a edição', () => {
  const amb = criarAmbiente();
  const um = [{ motorista: 'Ney Rocha' }], outro = [{ motorista: 'NEY ROCHA DE MATOS SOBRINHO' }];
  assert.strictEqual(amb.ctx.entregasIguais_(um, outro), true);
  assert.strictEqual(amb.ctx.entregasIguais_([{ motorista: 'Ney Souza' }], outro), false);
});

teste('motorista novo entra no cadastro como "Sim"', () => {
  const amb = criarAmbiente();
  const r = j(amb.ctx.lancAdicionarMotorista({ nome: 'Novo Nome', placa: 'abc1d23', tipoVeiculo: 'HR' }));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.ok(r.motoristas.some((m) => m.nome === 'Novo Nome' && m.placa === 'ABC-1D23'));
});

// ── preparação ──────────────────────────────────────────────────────────────
teste('conferirPlanilha só lê e aponta fórmula com fim fixo e células soltas', () => {
  const amb = criarAmbiente({ formulaFim: 24, soltas: { 20: 175208 } }), antes = copia(amb);
  const msg = amb.ctx.conferirPlanilha();
  assert.match(msg, /última na linha 4/);
  assert.match(msg, /Células soltas.*20/);
  assert.match(msg, /param na linha 24 \(restam 20 linhas\)/);
  assert.strictEqual(copia(amb), antes);
});

teste('importarMotoristas: "Sim" só quando o nome bate com a coluna Motorista; não roda duas vezes', () => {
  const recente = new Date();
  const amb = criarAmbiente({
    motoristas: [],
    manuais: [{ pedido: 5000001, manifesto: 170001, motorista: 'Zeca', data: recente }, { pedido: 5000002, manifesto: 170002, motorista: 'Avulso', data: recente }],
    terceiros: [['zeca', 'AAA-0A01', 'toco', 'Sim'], ['José da Silva Teste', 'CCC0C03', 'TRUCK', ''], ['Saiu', 'ZZZ-0Z00', 'TOCO', 'Não']],
    abas: [criarAba('Fila ', [['DATA:'], ['N°', 'Caminhão', 'Peso', 'Placa'], [1, 'Zeca', 10000, 'aaa0a01']], { colunas: 6 })]
  });
  amb.ctx.importarMotoristas();
  assert.deepStrictEqual(j(amb.ctx.repoLerMotoristas_()).map((m) => [m.nome, m.placa, m.tipoVeiculo, m.capacidade, m.ativo]), [
    ['Zeca', 'AAA-0A01', 'TOCO', 10000, 'Sim'],
    ['José da Silva Teste', 'CCC0C03', 'TRUCK', null, 'Revisar'],
    ['Avulso', '', '', null, 'Revisar']
  ]);
  assert.throws(() => amb.ctx.importarMotoristas(), /já tem linhas/);
});

teste('sem PLANILHA_ID não abre planilha nenhuma', () => {
  const amb = criarAmbiente({ semSetup: true, props: { PLANILHA_ID: '' } });
  assert.throws(() => amb.ctx.setup(), /PLANILHA_ID/);
});

// ── programação ─────────────────────────────────────────────────────────────
const prog = (amb, data) => j(amb.ctx.lancProgramacao(data || hoje)).viagens;
const frota = (o) => Object.assign({ id: 'frota-teste-0001', data: hoje, manifesto: 175900, placa: 'jhv9h16', rota: 'POSSE', d1: 4, peso: 5000, responsavel: 'Ana Teste', observacao: '5 nf' }, o || {});
const resumo = (v) => [v.origem, v.manifesto, v.placa, v.rota, [v.d, v.d1, v.d3].join('/'), v.entregas, v.peso];

teste('programação: o lançamento aparece na data com rota, prazo e entregas = nº de pedidos', () => {
  const amb = criarAmbiente();
  lancar(amb, { programacao: { rota: 'SUL', observacao: '2 nf' } });
  assert.deepStrictEqual(prog(amb).map(resumo), [['Lançamento', 175001, 'AAA-0A01', 'SUL', '0/0/2', 2, 3400]]);
  assert.strictEqual(prog(amb)[0].observacao, '2 nf');
});

teste('programação: segue a edição e a exclusão do manifesto, sem perder rota', () => {
  const amb = criarAmbiente();
  const reg = lancar(amb, { programacao: { rota: 'UNAI' } });
  const r = j(amb.ctx.lancSalvar(editar(reg, { itens: DOIS().concat(item(6000003, 50, 'ENTREGA', 95)) })));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.deepStrictEqual(prog(amb).map(resumo), [['Lançamento', 175001, 'AAA-0A01', 'UNAI', '0/0/3', 3, 3450]]);
  amb.ctx.lancCancelar({ idEnvio: 'cancela-prog-1', numero: 175001, versaoBase: r.registro.versao, motivo: 'viagem não vai acontecer', categoriaErro: 'Cliente cancelou ou remarcou', alteradoPor: 'Ana Teste' });
  assert.deepStrictEqual(prog(amb), []);
});

teste('programação: sem rota informada a viagem aparece, e o ajuste não mexe no frete nem na planilha', () => {
  const amb = criarAmbiente();
  lancar(amb);
  assert.deepStrictEqual(prog(amb).map(resumo), [['Lançamento', 175001, 'AAA-0A01', '', '0/0/2', 2, 3400]]);
  const antes = copia(amb), v = versoes(amb);
  assert.strictEqual(j(amb.ctx.lancProgramacaoAjustar({ data: hoje, manifesto: 175001, rota: 'inventada' })).ok, false);
  const r = j(amb.ctx.lancProgramacaoAjustar({ data: hoje, manifesto: 175001, rota: 'FORMOSA', d1: 1, observacao: '=1+1' }));
  assert.deepStrictEqual(r.viagens.map(resumo), [['Lançamento', 175001, 'AAA-0A01', 'FORMOSA', '0/1/0', 1, 3400]]);
  assert.strictEqual(amb.ctx.progCampos_({ observacao: '=1+1' }).observacao.charAt(0), "'");   // não vira fórmula na célula
  assert.strictEqual(copia(amb), antes);
  assert.deepStrictEqual(versoes(amb), v);
  assert.strictEqual(amb.ctx.repoLerProgramacao_().length, 1);
});

teste('programação: viagem da frota entra, altera e sai, sem tocar na ENTREGA & TONELADA 2', () => {
  const amb = criarAmbiente(), antes = copia(amb);
  assert.deepStrictEqual(j(amb.ctx.lancProgramacaoFrota(frota())).viagens.map(resumo), [['Frota', 175900, 'JHV-9H16', 'POSSE', '0/4/0', 4, 5000]]);
  j(amb.ctx.lancProgramacaoFrota(frota()));   // reenvio
  assert.deepStrictEqual(j(amb.ctx.lancProgramacaoFrota(frota({ peso: 5100 }))).viagens.map((x) => x.peso), [5100]);
  assert.strictEqual(amb.ctx.repoLerProgramacao_().length, 1);
  assert.deepStrictEqual(prog(amb, '2026-01-05'), []);
  assert.deepStrictEqual(j(amb.ctx.lancProgramacaoExcluirFrota({ id: 'frota-teste-0001', data: hoje })).viagens, []);
  assert.strictEqual(j(amb.ctx.lancProgramacaoFrota(frota())).ok, false);   // excluída não volta por reenvio
  assert.strictEqual(j(amb.ctx.lancProgramacaoFrota(frota({ id: 'frota-teste-0002' }))).ok, true);   // número livre
  assert.strictEqual(copia(amb), antes);
});

teste('programação: um manifesto não é de frota e de terceiro ao mesmo tempo', () => {
  const amb = criarAmbiente();
  lancar(amb);
  assert.match(amb.ctx.lancProgramacaoFrota(frota({ manifesto: 175001 })).problemas.join(' '), /já foi lançado/);
  assert.match(amb.ctx.lancProgramacaoFrota(frota({ manifesto: 170001 })).problemas.join(' '), /de terceiros/);
  assert.strictEqual(amb.ctx.lancProgramacaoFrota(frota()).ok, true);
  assert.match(amb.ctx.lancProgramacaoFrota(frota({ id: 'frota-teste-0002' })).problemas.join(' '), /outra entrega da frota/);
  assert.match(amb.ctx.lancSalvar(envio({ numero: 175900, itens: [item(6000009, 3000, 'TONELADA', 110)] })).problemas.join(' '), /entrega da frota/);
});

teste('programação: campos obrigatórios da frota', () => {
  const amb = criarAmbiente();
  const r = amb.ctx.lancProgramacaoFrota(frota({ placa: 'x', manifesto: 12, rota: '', d1: 0, peso: -1, responsavel: 'Fulano' }));
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.problemas.length, 6, r.problemas.join(' | '));
});

teste('programação: sem a aba (antes do setup) o frete continua sendo lançado', () => {
  const amb = criarAmbiente();
  amb.pcp.getSheets().splice(amb.pcp.getSheets().findIndex((a) => a.nome === 'APP_PROGRAMACAO'), 1);
  lancar(amb, { programacao: { rota: 'SUL' } });
  assert.throws(() => amb.ctx.lancProgramacao(hoje), /setup/);
});

teste('bot de ligações: mesmo grupo é uma entrega; D1 vale mais que D, que vale mais que D3', () => {
  const amb = criarAmbiente({ pedidosBot: [[6000001, 'D3', 'g1'], [6000002, 'D1', 'g1'], [6000003, 'D', 'g2'], [6000004, 'D3', 'g2'], [6000005, 'D3', 'g3']] });
  const r = j(amb.ctx.lancPrazos([6000001, 6000002, 6000003, 6000004, 6000005, 6000099, 6000099]));
  assert.deepStrictEqual(r, { indisponivel: '', juntos: [[6000001, 6000002], [6000003, 6000004]], d: 1, d1: 1, d3: 2, faltando: [6000099], rota: '', rotas: {} });
});

teste('bot de ligações: sem a planilha, cada pedido vira uma entrega D3 e a tela é avisada', () => {
  const amb = criarAmbiente();
  const r = j(amb.ctx.lancPrazos([6000001, 6000002]));
  assert.deepStrictEqual([r.d, r.d1, r.d3], [0, 0, 2]);
  assert.match(r.indisponivel, /PEDIDOS_PLANILHA_ID/);
  assert.match(j(amb.ctx.lancProgramacao(hoje)).botIndisponivel, /PEDIDOS_PLANILHA_ID/);
});

teste('programação: o calculado segue o bot e a edição; o corrigido à mão fica, e dá para voltar', () => {
  const amb = criarAmbiente({ pedidosBot: [[6000001, 'D1', 'g1'], [6000002, 'D3', 'g1'], [6000003, 'D', 'g2']] });
  const reg = lancar(amb, { programacao: { rota: 'SUL' } });
  assert.deepStrictEqual(prog(amb).map(resumo), [['Lançamento', 175001, 'AAA-0A01', 'SUL', '0/1/0', 1, 3400]]);
  amb.ctx.lancSalvar(editar(reg, { itens: DOIS().concat(item(6000003, 50, 'ENTREGA', 95)) }));
  assert.deepStrictEqual(prog(amb).map((v) => [v.d, v.d1, v.d3, v.entregas, v.manual]), [[1, 1, 0, 2, false]]);
  amb.ctx.lancProgramacaoAjustar({ data: hoje, manifesto: 175001, rota: 'SUL', d: 0, d1: 0, d3: 5 });
  assert.deepStrictEqual(prog(amb).map((v) => [v.entregas, v.manual, v.auto.d1]), [[5, true, 1]]);
  amb.ctx.lancProgramacaoAjustar({ data: hoje, manifesto: 175001, rota: 'SUL' });
  assert.deepStrictEqual(prog(amb).map((v) => [v.entregas, v.manual]), [[2, false]]);
});

// ── cópia nas abas da equipe ────────────────────────────────────────────────
function comAbas(o, listas) {
  const [quadro, historico] = abasDaEquipe(listas);
  const amb = criarAmbiente(Object.assign({ abas: [quadro, historico] }, o || {}));
  amb.ctx.CONFIG.ESPELHO.forEach((a) => { if (a.ABA === 'PROGRAMAÇÃO') a.ATIVA = true; });   // desligada no app; estes testes cobrem a cópia dela
  return Object.assign(amb, { quadro, historico });
}
const noQuadro = (amb, linha) => [20, 21, 22, 23, 25, 26, 27, 34, 35].map((c) => amb.quadro.celulas[linha - 1][c]);
const noHistorico = (amb, linha) => [1, 2, 3, 4, 5, 6, 7, 8, 15, 16].map((c) => amb.historico.celulas[linha - 1][c]);
const intocado = (amb) => JSON.stringify([amb.quadro.celulas.map((l) => l.slice(0, 20).concat(l[24], l.slice(28, 34), l[36])), amb.historico.celulas.slice(0, 7)]);

teste('cópia: o lançamento entra na 1ª linha livre do quadro e no fim do histórico, só nas colunas combinadas', () => {
  const amb = comAbas(), antes = intocado(amb);
  const r = j(amb.ctx.lancSalvar(envio({ programacao: { rota: 'SUL', observacao: '2 nf' } })));
  assert.deepStrictEqual(r.avisos, []);
  assert.deepStrictEqual(noQuadro(amb, 3), ['AAA-0A01', '', '', 2, 'SUL', 175001, 3400, 'Ana Teste', '2 nf']);
  assert.deepStrictEqual(noHistorico(amb, 8), ['AAA-0A01', '', '', 2, 2, 'SUL', 175001, 3400, 'Ana Teste', '2 nf']);
  assert.strictEqual(amb.historico.celulas[7][0].getDate(), new Date().getDate());
  assert.strictEqual(intocado(amb), antes);
});

teste('cópia: com a PROGRAMAÇÃO desligada (padrão) só o histórico recebe, sem aviso', () => {
  const [quadro, historico] = abasDaEquipe();
  const amb = criarAmbiente({ abas: [quadro, historico] }), antes = JSON.stringify(quadro.celulas);
  const r = j(amb.ctx.lancSalvar(envio({ programacao: { rota: 'SUL' } })));
  assert.deepStrictEqual(r.avisos, []);
  assert.strictEqual(JSON.stringify(quadro.celulas), antes);
  assert.strictEqual(historico.celulas[7][7], 175001);
});

teste('cópia: com a PROGRAMAÇÃO desligada (padrão) só o histórico recebe, sem aviso', () => {
  const [quadro, historico] = abasDaEquipe();
  const amb = criarAmbiente({ abas: [quadro, historico] }), antes = JSON.stringify(quadro.celulas);
  const r = j(amb.ctx.lancSalvar(envio({ programacao: { rota: 'SUL' } })));
  assert.deepStrictEqual(r.avisos, []);
  assert.strictEqual(JSON.stringify(quadro.celulas), antes);
  assert.strictEqual(historico.celulas[7][7], 175001);
});

teste('cópia: edição atualiza a mesma linha, mantém anotação feita à mão; exclusão limpa sem apagar linha', () => {
  const amb = comAbas(), antes = intocado(amb), tamanho = amb.quadro.celulas.length;
  const reg = lancar(amb, { programacao: { rota: 'SUL' } });
  amb.quadro.celulas[2][35] = 'falta um piso';
  const r = j(amb.ctx.lancSalvar(editar(reg, { itens: DOIS().concat(item(6000003, 50, 'ENTREGA', 95)) })));
  assert.deepStrictEqual(r.avisos, []);
  assert.deepStrictEqual(noQuadro(amb, 3), ['AAA-0A01', '', '', 3, 'SUL', 175001, 3450, 'Ana Teste', 'falta um piso']);
  assert.deepStrictEqual(noHistorico(amb, 8).slice(3, 8), [3, 3, 'SUL', 175001, 3450]);
  const x = j(amb.ctx.lancCancelar({ idEnvio: 'cancela-copia-1', numero: 175001, versaoBase: r.registro.versao, motivo: 'viagem não vai acontecer', categoriaErro: 'Cliente cancelou ou remarcou', alteradoPor: 'Ana Teste' }));
  assert.deepStrictEqual(x.avisos, []);
  assert.deepStrictEqual(noQuadro(amb, 3), ['', '', '', '', '', '', '', '', 'falta um piso']);
  assert.strictEqual(noHistorico(amb, 8)[6], '');
  assert.strictEqual(amb.quadro.celulas.length, tamanho);
  assert.strictEqual(intocado(amb), antes);
});

teste('cópia: linha digitada ou alterada à mão não é sobrescrita nem repetida', () => {
  const amb = comAbas();
  amb.quadro.celulas[2][20] = 'JEU-1045'; amb.quadro.celulas[2][26] = 175001; amb.quadro.celulas[2][27] = 999;
  const r = j(amb.ctx.lancSalvar(envio({ programacao: { rota: 'SUL' } })));
  assert.match(r.avisos.join(' '), /já estava digitado na aba PROGRAMAÇÃO/);
  assert.deepStrictEqual(noQuadro(amb, 3).slice(0, 7), ['JEU-1045', '', '', '', '', 175001, 999]);
  assert.strictEqual(noQuadro(amb, 4)[5], '');
  amb.historico.celulas[7][8] = 1;   // alguém corrige o peso no histórico
  const a = j(amb.ctx.lancProgramacaoAjustar({ data: hoje, manifesto: 175001, rota: 'NORTE' }));
  assert.match(a.avisos.join(' '), /alterado à mão na aba Roteirização 2/);
  assert.deepStrictEqual(noHistorico(amb, 8).slice(5, 8), ['SUL', 175001, 1]);
});

teste('cópia: quadro limpo no fim do dia não recebe a viagem de volta', () => {
  const amb = comAbas();
  lancar(amb, { programacao: { rota: 'SUL' } });
  [20, 21, 22, 23, 25, 26, 27, 34, 35].forEach((c) => { amb.quadro.celulas[2][c] = ''; });
  const a = j(amb.ctx.lancProgramacaoAjustar({ data: hoje, manifesto: 175001, rota: 'NORTE' }));
  assert.match(a.avisos.join(' '), /apagada na aba PROGRAMAÇÃO/);
  assert.strictEqual(noQuadro(amb, 3)[5], '');
  assert.strictEqual(noHistorico(amb, 8)[5], 'NORTE');
});

teste('cópia: frota entra, troca de número e sai das duas abas', () => {
  const amb = comAbas();
  assert.deepStrictEqual(j(amb.ctx.lancProgramacaoFrota(frota())).avisos, []);
  assert.deepStrictEqual(noQuadro(amb, 3).slice(0, 7), ['JHV-9H16', '', 4, '', 'POSSE', 175900, 5000]);
  assert.deepStrictEqual(j(amb.ctx.lancProgramacaoFrota(frota({ manifesto: 175901 }))).avisos, []);
  assert.deepStrictEqual(amb.quadro.celulas.map((l) => l[26]).filter((v) => typeof v === 'number'), [175901]);
  assert.deepStrictEqual(amb.historico.celulas.map((l) => l[7]).filter((v) => typeof v === 'number'), [170500, 175901]);
  assert.deepStrictEqual(j(amb.ctx.lancProgramacaoExcluirFrota({ id: 'frota-teste-0001', data: hoje })).avisos, []);
  assert.deepStrictEqual(amb.quadro.celulas.map((l) => l[26]).filter((v) => typeof v === 'number'), []);
});

teste('cópia: lista suspensa usa a grafia dela; fora da lista fica em branco com aviso', () => {
  const amb = comAbas({}, { quadro: { 35: { lista: ['ANA TESTE'], recusa: true }, 26: { lista: ['NORTE'], recusa: true } } });
  const r = j(amb.ctx.lancSalvar(envio({ programacao: { rota: 'SUL' } })));
  assert.deepStrictEqual(noQuadro(amb, 3).slice(4, 8), ['', 175001, 3400, 'ANA TESTE']);
  assert.match(r.avisos.join(' '), /não aceitou: ROTA "SUL"/);
});

teste('cópia: lista vinda de um intervalo também vale, e a célula que recusa outra coisa fica em branco sem parar a cópia', () => {
  // 35 = roteirizador (lista num intervalo); 28 = peso, com uma lista que não tem o valor
  const amb = comAbas({}, { quadro: { 35: { lista: ['ANA TESTE'], recusa: true, intervalo: true }, 28: { lista: ['1'], recusa: true, intervalo: true } } });
  const r = j(amb.ctx.lancSalvar(envio({ programacao: { rota: 'SUL' } })));
  assert.deepStrictEqual(noQuadro(amb, 3).slice(4, 8), ['SUL', 175001, '', 'ANA TESTE']);
  assert.match(r.avisos.join(' '), /PROGRAMAÇÃO \(linha 3\) não aceitou: PESO "3400"/);
  assert.strictEqual(noHistorico(amb, 8)[6], 175001);
  // a próxima alteração não confunde o campo em branco com alteração feita à mão
  const a = j(amb.ctx.lancProgramacaoAjustar({ data: hoje, manifesto: 175001, rota: 'NORTE' }));
  assert.doesNotMatch(a.avisos.join(' '), /alterado à mão/);
  assert.strictEqual(noQuadro(amb, 3)[4], 'NORTE');
});

teste('cópia: falha na aba da equipe não desfaz o frete', () => {
  const amb = comAbas();
  amb.quadro.getRange = () => { throw new Error('Você não tem permissão para editar'); };
  const r = j(amb.ctx.lancSalvar(envio({ programacao: { rota: 'SUL' } })));
  assert.strictEqual(r.ok, true);
  assert.match(r.avisos.join(' '), /PROGRAMAÇÃO.*permissão/);
  assert.deepStrictEqual(versoes(amb), ['1:Ativo:Gravado']);
  assert.strictEqual(noHistorico(amb, 8)[6], 175001);
});

teste('demanda finalizada: marca por data, repetir não troca quem fez, reabre, e não mexe em viagem nem nas abas', () => {
  const amb = comAbas();
  lancar(amb, { programacao: { rota: 'SUL' } });
  const antes = JSON.stringify([amb.quadro.celulas, amb.historico.celulas, amb.entregas.celulas]), viagens = JSON.stringify(prog(amb));
  assert.strictEqual(amb.ctx.lancDemanda(hoje).finalizada, false);
  assert.strictEqual(amb.ctx.lancDemandaMarcar({ data: hoje, finalizada: true }).finalizada, true);
  amb.entrar(TR);
  assert.strictEqual(amb.ctx.lancDemandaMarcar({ data: hoje, finalizada: true }).por, 'colaborador@soreparos.com.br');
  assert.strictEqual(amb.ctx.lancDemanda('2026-01-05').finalizada, false);
  assert.strictEqual(amb.ctx.lancDemandaMarcar({ data: hoje, finalizada: false }).finalizada, false);
  assert.strictEqual(amb.ctx.repoLerProgramacao_().filter((l) => l.origem === 'Demanda').length, 1);
  assert.strictEqual(JSON.stringify(prog(amb)), viagens);
  assert.strictEqual(JSON.stringify([amb.quadro.celulas, amb.historico.celulas, amb.entregas.celulas]), antes);
});

// ── os dois quadros ─────────────────────────────────────────────────────────
const dia = (n) => { const d = new Date(Date.now() + n * 864e5), z = (x) => String(x).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); };
const noDia = (amb, numero, data) => j(amb.ctx.lancProgramacaoFrota(frota({ id: 'frota-quadro-' + numero, manifesto: numero, data })));
const linhaDo = (amb, numero) => amb.quadro.celulas.findIndex((l) => l[26] === numero) + 1;

teste('quadro: o dia mais antigo fica em cima e o mais novo embaixo', () => {
  const amb = comAbas();
  assert.deepStrictEqual(noDia(amb, 175901, dia(-1)).avisos, []);
  assert.deepStrictEqual(noDia(amb, 175902, dia(0)).avisos, []);
  noDia(amb, 175903, dia(-1)); noDia(amb, 175904, dia(0));
  assert.deepStrictEqual([175901, 175902, 175903, 175904].map((n) => linhaDo(amb, n)), [3, 44, 4, 45]);
});

teste('quadro: linha digitada à mão em cima conta pela data que está no histórico', () => {
  const amb = comAbas();
  amb.quadro.celulas[2][20] = 'ABC-1234'; amb.quadro.celulas[2][26] = 170500;   // no histórico, é de 01/09
  noDia(amb, 175901, dia(0));
  assert.strictEqual(linhaDo(amb, 175901), 44);
});

teste('quadro: limparam em cima e não subiram, o dia de baixo continua junto; terceiro dia avisa', () => {
  const amb = comAbas();
  noDia(amb, 175901, dia(-1)); noDia(amb, 175902, dia(0));
  [20, 21, 22, 23, 25, 26, 27, 34, 35].forEach((c) => { amb.quadro.celulas[2][c] = ''; });
  assert.deepStrictEqual(noDia(amb, 175903, dia(0)).avisos, []);
  assert.strictEqual(linhaDo(amb, 175903), 45);
  assert.match(noDia(amb, 175904, dia(1)).avisos.join(' '), /Falta subir/);
  assert.strictEqual(linhaDo(amb, 175904), 46);
});

teste('quadro: depois que a equipe sobe as linhas, a edição acompanha e o próximo dia vai para baixo', () => {
  const amb = comAbas();
  noDia(amb, 175902, dia(0));
  noDia(amb, 175903, dia(1));
  assert.strictEqual(linhaDo(amb, 175903), 44);
  [20, 21, 22, 23, 25, 26, 27, 34, 35].forEach((c) => { amb.quadro.celulas[2][c] = amb.quadro.celulas[43][c]; amb.quadro.celulas[43][c] = ''; });
  assert.deepStrictEqual(j(amb.ctx.lancProgramacaoFrota(frota({ id: 'frota-quadro-175903', manifesto: 175903, data: dia(1), peso: 5100 }))).avisos, []);
  assert.strictEqual(amb.quadro.celulas[2][27], 5100);
  noDia(amb, 175904, dia(2));
  assert.strictEqual(linhaDo(amb, 175904), 44);
});

// ── frota no "Lançar novo": pedidos, sem frete ──────────────────────────────
const FROTA = { nome: 'Frota da casa', placa: 'JHV-9H16', tipoVeiculo: '', frota: true };
const dadosFrota = (o) => Object.assign({ id: 'frota-lancar-0001', data: hoje, manifesto: 175910, placa: 'JHV-9H16', responsavel: 'Ana Teste', rota: 'SUL',
  itens: [{ pedido: 6000001, peso: 800 }, { pedido: 6000002, peso: 450.5 }] }, o || {});

teste('frota: a tela recebe as placas da frota e as regras não pedem tipo, valor nem frete', () => {
  const amb = criarAmbiente();
  assert.deepStrictEqual(j(amb.ctx.lancDadosIniciais()).frota, ['JHV-9H16', 'XXO-9999']);
  const R = amb.ctx.regrasLancamento_();
  const r = R.avaliarLancamento({ numero: '175910', data: hoje, motorista: FROTA, itens: [{ pedido: 6000001, peso: 800, tipo: '', custo: null }] }, { conta: 'ana@teste', hoje, anterior: null, historico: [], numerosUsados: [] });
  assert.strictEqual(JSON.stringify(r.errosManifesto.concat(r.viagem.problemas)), '[]');
  assert.strictEqual(r.soma, 0); assert.strictEqual(r.peso, 800);
  // terceiro continua exigindo valor
  const t = R.avaliarLancamento({ numero: '175911', data: hoje, motorista: Object.assign({}, FROTA, { frota: false }), itens: [{ pedido: 6000001, peso: 800, tipo: '', custo: null }] }, { conta: 'ana@teste', hoje, anterior: null, historico: [], numerosUsados: [] });
  assert.ok(t.errosManifesto.length > 0);
});

teste('frota: entrega com pedidos soma o peso e divide D, D1 e D3 pelo bot, sem tocar na ENTREGA & TONELADA 2', () => {
  const amb = criarAmbiente({ pedidosBot: [[6000001, 'D1', 'g1'], [6000002, 'D1', 'g1']] }), antes = copia(amb);
  const r = j(amb.ctx.lancProgramacaoFrota(dadosFrota()));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.deepStrictEqual(r.viagens.map(resumo), [['Frota', 175910, 'JHV-9H16', 'SUL', '0/1/0', 1, 1250.5]]);
  assert.deepStrictEqual(r.viagens[0].pedidos.map((p) => p.pedido), [6000001, 6000002]);
  assert.strictEqual(r.viagens[0].manual, false);
  assert.strictEqual(copia(amb), antes);
  assert.strictEqual(j(amb.ctx.lancProgramacaoFrota(dadosFrota())).ok, true);   // reenvio
  assert.strictEqual(amb.ctx.repoLerProgramacao_().length, 1);
});

teste('frota: placa fora da lista, pedido repetido, peso em branco e entrega sem pedido são recusados', () => {
  const amb = criarAmbiente();
  const recusa = (o, texto) => { const r = j(amb.ctx.lancProgramacaoFrota(dadosFrota(o))); assert.strictEqual(r.ok, false); assert.match(r.problemas.join(' '), texto); };
  recusa({ placa: 'ABC-1D23' }, /não está na lista da frota/);
  recusa({ itens: [{ pedido: 6000001, peso: 10 }, { pedido: 6000001, peso: 20 }] }, /repetido/);
  recusa({ itens: [{ pedido: 6000001, peso: 0 }] }, /Informe o peso do pedido/);
  recusa({ itens: [] }, /pelo menos um pedido/);
  recusa({ itens: [{ pedido: 12, peso: 5 }] }, /inválido/);
  assert.strictEqual(amb.ctx.repoLerProgramacao_().length, 0);
});

teste('frota: quantidades digitadas valem no lugar das do bot; as abas da equipe recebem a entrega', () => {
  const amb = comAbas({ pedidosBot: [[6000001, 'D', 'g1']] });
  const r = j(amb.ctx.lancProgramacaoFrota(dadosFrota({ d: 1, d3: 2 })));
  assert.deepStrictEqual(r.avisos, []);
  assert.deepStrictEqual(r.viagens.map(resumo), [['Frota', 175910, 'JHV-9H16', 'SUL', '1/0/2', 3, 1250.5]]);
  assert.strictEqual(r.viagens[0].manual, true);
  assert.deepStrictEqual(noQuadro(amb, 3).slice(0, 7), ['JHV-9H16', 1, '', 2, 'SUL', 175910, 1250.5]);
});

teste('frota na fila de chegada: marca a chegada, sai ao lançar a entrega e volta se a entrega for excluída', () => {
  const amb = criarAmbiente({ motoristas: COM_PROVISORIO });
  const frota = { nome: 'Frota da casa', placa: 'JHV-9H16' };
  assert.throws(() => amb.ctx.lancFilaMarcar(hoje, { nome: 'Frota da casa', placa: 'ABC-1D23' }), /não está no cadastro/);   // só placa da lista da frota
  amb.ctx.lancFilaMarcar(hoje, ZECA);
  amb.ctx.lancFilaMarcar(hoje, frota);
  amb.ctx.lancFilaMarcar(hoje, frota);   // marcar de novo não duplica
  assert.deepStrictEqual(naFila(amb), ['Zeca', 'Frota da casa']);
  const r = j(amb.ctx.lancProgramacaoFrota(dadosFrota()));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.deepStrictEqual(naFila(amb), ['Zeca']);
  assert.deepStrictEqual(j(amb.ctx.lancFila(hoje)).roteirizados.map((x) => [x.nome, x.placa, x.manifesto]), [['Frota da casa', 'JHV-9H16', 175910]]);
  // excluir a entrega devolve o carro à fila, na posição de antes
  assert.strictEqual(j(amb.ctx.lancProgramacaoExcluirFrota({ id: 'frota-lancar-0001', data: hoje })).ok, true);
  assert.deepStrictEqual(naFila(amb), ['Zeca', 'Frota da casa']);
  // entrega lançada sem ele estar na fila não mexe na fila
  const outro = j(amb.ctx.lancProgramacaoFrota(dadosFrota({ id: 'frota-lancar-0002', manifesto: 175911, placa: 'XXO-9999' })));
  assert.strictEqual(outro.ok, true, JSON.stringify(outro));
  assert.deepStrictEqual(naFila(amb), ['Zeca', 'Frota da casa']);
});

teste('frota: a última rota usada pelo carro vem sugerida na lista de dados', () => {
  const amb = comAbas({ pedidosBot: [[6000001, 'D', 'g1']] });
  assert.deepStrictEqual(j(amb.ctx.lancDadosIniciais()).rotasFrota, {});
  j(amb.ctx.lancProgramacaoFrota(dadosFrota({ d: 1 })));
  assert.deepStrictEqual(j(amb.ctx.lancDadosIniciais()).rotasFrota, { 'JHV-9H16': 'SUL' });
});

teste('rota: vem do bot (TAGUATINGA vira TAGUA), a mais comum entre os pedidos; sem a coluna, fica vazia', () => {
  const amb = criarAmbiente({ pedidosBot: [[6000001, 'D', 'g1', 100, 'SUL'], [6000002, 'D', 'g2', 100, 'TAGUATINGA'], [6000003, 'D', 'g3', 100, 'taguatinga'], [6000004, 'D', 'g4', 100, ''], [6000005, 'D', 'g5', 100, 'LUA']] });
  assert.strictEqual(j(amb.ctx.lancPrazos([6000001])).rota, 'SUL');
  assert.strictEqual(j(amb.ctx.lancPrazos([6000001, 6000002, 6000003])).rota, 'TAGUA');
  assert.strictEqual(j(amb.ctx.lancPrazos([6000004, 6000005])).rota, '');
  assert.strictEqual(j(amb.ctx.lancPrazos([6000009])).rota, '');
  assert.deepStrictEqual(j(amb.ctx.lancPrazos([6000001, 6000002, 6000003])).rotas, { SUL: 1, TAGUA: 2 });
  assert.strictEqual(j(amb.ctx.lancPedidoNaLista(6000002)).rota, 'TAGUA');
  assert.strictEqual(j(criarAmbiente({ pedidosBot: [[6000001, 'D', 'g1', 100]] }).ctx.lancPrazos([6000001])).rota, '');
  assert.strictEqual(j(criarAmbiente({ pedidosBot: [[6000001, 'D', 'g1']] }).ctx.lancPrazos([6000001])).rota, '');
});

teste('painel do dia: total, gerado e pendente dos pedidos do bot com entrega na data', () => {
  const dia = hoje.slice(8, 10) + '/' + hoje.slice(5, 7) + '/' + hoje.slice(0, 4);
  const amb = comAbas({ pedidosBot: [[6000001, 'D1', 'g1', 100, 'SUL', hoje], [6000002, 'D', 'g2', 200, 'NORTE', dia + ' 19:00:00'], [6000003, 'D3', 'g3', 300.5, 'SUL', hoje], [6000004, 'D3', 'g4', 50, 'SUL', '2000-01-01']] });
  let p = j(amb.ctx.lancProgramacao(hoje)).painel;
  assert.deepStrictEqual(p.total, { pedidos: 3, entregas: 3, peso: 600.5, d: 1, d1: 1, d3: 1 });
  assert.deepStrictEqual(p.gerado, { pedidos: 0, entregas: 0, peso: 0, d: 0, d1: 0, d3: 0 });
  assert.deepStrictEqual(p.pendente, p.total);
  lancar(amb, { itens: [item(6000001, 100, 'ENTREGA', 95)] });                     // terceiro
  j(amb.ctx.lancProgramacaoFrota(dadosFrota({ itens: [{ pedido: 6000002, peso: 200 }] })));   // frota
  p = j(amb.ctx.lancProgramacao(hoje)).painel;
  assert.deepStrictEqual(p.gerado, { pedidos: 2, entregas: 2, peso: 300, d: 1, d1: 1, d3: 0 });
  assert.deepStrictEqual(p.pendente, { pedidos: 1, entregas: 1, peso: 300.5, d: 0, d1: 0, d3: 1 });
  assert.strictEqual(j(criarAmbiente().ctx.lancProgramacao ? comAbas().ctx.lancProgramacao(hoje) : {}).painel, null);   // sem a lista do bot
  // a faixa do topo recebe o mesmo painel junto com a marca da demanda
  assert.deepStrictEqual(j(amb.ctx.lancDemanda(hoje)).painel.pendente, p.pendente);
  assert.strictEqual(j(comAbas().ctx.lancDemanda(hoje)).painel, null);
});

teste('painel do dia: pedidos do mesmo grupo são uma entrega, pendente enquanto faltar um; a viagem conta os pedidos', () => {
  const amb = comAbas({ pedidosBot: [[6000001, 'D3', 'g1', 100, 'SUL', hoje], [6000002, 'D3', 'g1', 200, 'SUL', hoje], [6000003, 'D3', '', 50, 'SUL', hoje], [6000004, 'D3', '', 50, 'SUL', hoje]] });
  let r = j(amb.ctx.lancProgramacao(hoje));
  assert.deepStrictEqual([r.painel.total.pedidos, r.painel.total.entregas, r.painel.pendente.entregas], [4, 3, 3]);
  lancar(amb, { itens: [item(6000001, 100, 'ENTREGA', 95)] });
  r = j(amb.ctx.lancProgramacao(hoje));
  assert.deepStrictEqual([r.painel.pendente.pedidos, r.painel.pendente.entregas, r.painel.gerado.entregas], [3, 3, 0]);
  assert.deepStrictEqual([r.viagens[0].qtdPedidos, r.viagens[0].entregas], [1, 1]);
  j(amb.ctx.lancProgramacaoFrota(dadosFrota({ itens: [{ pedido: 6000002, peso: 200 }] })));
  r = j(amb.ctx.lancProgramacao(hoje));
  assert.deepStrictEqual([r.painel.pendente.entregas, r.painel.gerado.entregas], [2, 1]);
});

teste('painel do dia: pedido lançado só em outra data não conta como gerado, e é avisado', () => {
  const amb = comAbas({ pedidosBot: [[6000001, 'D3', 'g1', 100, 'SUL', hoje]] });
  const r = j(amb.ctx.lancProgramacaoFrota(dadosFrota({ data: '2026-01-05', itens: [{ pedido: 6000001, peso: 100 }] })));
  assert.strictEqual(r.ok, true);
  const p = j(amb.ctx.lancProgramacao(hoje)).painel;
  assert.deepStrictEqual([p.gerado.pedidos, p.pendente.pedidos, p.emOutraData.map((x) => [x.pedido, x.data])], [0, 1, [[6000001, '2026-01-05']]]);
});

teste('lista do bot: devolve o peso do pedido quando o bot manda (e funciona sem a coluna)', () => {
  const com = j(criarAmbiente({ pedidosBot: [[6000001, 'D1', 'g1', 1250.5], [6000002, 'D', 'g2']] }).ctx.lancPedidoNaLista(6000001));
  assert.strictEqual(com.peso, 1250.5);
  assert.strictEqual(j(criarAmbiente({ pedidosBot: [[6000001, 'D1', 'g1', 1250.5], [6000002, 'D', 'g2']] }).ctx.lancPedidoNaLista(6000002)).peso, 0);
  const sem = j(criarAmbiente({ pedidosBot: [[6000001, 'D1', 'g1']] }).ctx.lancPedidoNaLista(6000001));
  assert.deepStrictEqual([sem.encontrado, sem.peso], [true, 0]);
});

teste('fictício que vira frota: o frete sai da ENTREGA & TONELADA 2, a troca não conta como erro e a entrega passa para a frota', () => {
  const amb = comAbas({ pedidosBot: [[6000001, 'D1', 'g1', 900, 'SUL'], [6000002, 'D', 'g2', 400, 'SUL']] });
  const reg = lancar(amb, { motorista: PROVISORIO, programacao: { rota: 'NORTE', observacao: '7 nf' } });
  assert.strictEqual(doManifesto(amb, 175001).length, 2);
  const conv = (o) => Object.assign({ idEnvio: 'conv-teste-0001', numero: 175001, placa: 'JHV-9H16', alteradoPor: 'Ana Teste', versaoBase: reg.versao }, o || {});
  // só fictício, só placa da frota, só com quem está alterando
  const dois = j(amb.ctx.lancConverterParaFrota(conv({ placa: 'ABC-1D23' })));
  assert.match(dois.problemas.join(' '), /lista da frota/);
  assert.match(j(amb.ctx.lancConverterParaFrota(conv({ alteradoPor: '' }))).problemas.join(' '), /quem está alterando/);
  assert.strictEqual(doManifesto(amb, 175001).length, 2);
  const r = j(amb.ctx.lancConverterParaFrota(conv()));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(doManifesto(amb, 175001).length, 0);          // o frete saiu da planilha
  assert.strictEqual(r.registro.frete, 0);
  assert.ok(r.registro.cancelado);
  // a entrega está na Programação, como da frota, com a rota que a viagem já tinha
  const v = j(amb.ctx.lancProgramacao(hoje)).viagens.filter((x) => x.manifesto === 175001);
  assert.deepStrictEqual(v.map((x) => [x.origem, x.placa, x.rota, x.peso, x.observacao]), [['Frota', 'JHV-9H16', 'NORTE', 3400, '7 nf']]);
  assert.deepStrictEqual(v[0].pedidos.map((p) => p.pedido), [6000001, 6000002]);
  // não conta como erro nem como exclusão
  assert.deepStrictEqual(base(amb).map((o) => [o.tipo, o.categoria]), [['Troca de fictício', '']]);
  assert.deepStrictEqual(bloco(amb, 'Tipo de erro'), [['Total', 0, 0, 0, 0]]);
  // reenvio não repete; a entrega da frota pode ser editada com o mesmo número
  assert.strictEqual(j(amb.ctx.lancConverterParaFrota(conv())).repetido, true);
  assert.strictEqual(amb.ctx.repoLerProgramacao_().filter((l) => l.origem === 'Frota').length, 1);
  const ed = j(amb.ctx.lancProgramacaoFrota(dadosFrota({ id: 'conv-conv-teste-0001', manifesto: 175001, rota: 'SUL' })));
  assert.strictEqual(ed.ok, true, JSON.stringify(ed));
  // terceiro de verdade não vira frota
  const real = lancar(amb, { numero: 175002, itens: [item(6000008, 50, 'ENTREGA', 95)] });
  assert.match(j(amb.ctx.lancConverterParaFrota(conv({ idEnvio: 'conv-teste-0002', numero: 175002, versaoBase: real.versao }))).problemas.join(' '), /fictício/);
});

teste('lista do bot: informa se o pedido digitado está na lista, sem bloquear nada', () => {
  const amb = criarAmbiente({ pedidosBot: [[6000001, 'D1', 'g1']] });
  const achou = j(amb.ctx.lancPedidoNaLista(6000001));
  assert.deepStrictEqual([achou.ok, achou.encontrado, achou.prazo], [true, true, 'D1']);
  const nao = j(amb.ctx.lancPedidoNaLista(6678961));
  assert.deepStrictEqual([nao.ok, nao.encontrado, nao.indisponivel], [true, false, '']);
  assert.strictEqual(j(amb.ctx.lancPedidoNaLista(123)).ok, false);
  const semLista = j(criarAmbiente().ctx.lancPedidoNaLista(6000001));
  assert.strictEqual(semLista.encontrado, false);
  assert.match(semLista.indisponivel, /PEDIDOS_PLANILHA_ID/);
});

// ── viagens (Cronograma de viagens 2) ───────────────────────────────────────

/** A conta dos testes entra na lista de quem grava. */
const comEditor = (o) => { const a = criarAmbiente(o); a.ctx.CONFIG.VIAGENS.EDITORES.push('colaborador@soreparos.com.br'); return a; };
const doMes = (dia) => new Date(2026, 10, dia);
const cronograma = () => abaDeViagens([
  [doMes(3), 8000001, 4000, 'JHV-9H16', 'POSSE-GO', 'TUBO'],
  [doMes(3), 8000002, 3000.5, 'jhv 9h16', 'Posse (GO)'],
  [doMes(3), 8000003, 11500, 'TOC-01(F)', 'UNAI - MG'],
  [doMes(3), 8000004, 700, '', 'FORMOSA/GO'],
  [doMes(3), 8000005, 800, '', 'formosa go'],
  [doMes(3), 8000006, 11000000, '', 'FORMOSA-GO'],
  ['04/11/2026', 8000001, 100, '', 'CRISTALINA-GO'],
  ['31/11/2026', 8000007, 100, '', 'POSSE-GO'],
  [new Date(2026, 8, 10), 8000008, 50, '', 'POSSE-GO'],
  [doMes(5), '', '', '', '']
]);

teste('viagens: o mês agrupado por dia, placa e destino, sem escrever na aba', () => {
  const aba = cronograma(), amb = comEditor({ abas: [aba], motoristas: [] });
  const r = j(amb.ctx.lancViagens('2026-11'));
  assert.deepStrictEqual([r.primeiro <= '2026-09', r.ultimo >= '2026-11'], [true, true]);
  assert.deepStrictEqual(r.dias.map((d) => [d.d, d.pedidos, d.peso, d.semPlaca]), [['2026-11-03', 6, 20000.5, 3], ['2026-11-04', 1, 100, 1]]);
  const dia = r.dias[0];
  assert.deepStrictEqual(dia.viagens.map((v) => [v.placa, v.pedidos, v.peso, v.capacidade, v.acima, v.locais]), [
    ['JHV-9H16', 2, 7000.5, 0, false, ['POSSE-GO']],
    ['TOC-01(F)', 1, 11500, 10000, true, ['UNAI-MG']]
  ]);
  assert.deepStrictEqual(dia.semCarro.map((g) => [g.local, g.pedidos, g.peso]), [['FORMOSA-GO', 3, 1500]]);
  assert.strictEqual(dia.viagens[0].linhas[0].obs, 'TUBO');
  assert.strictEqual(aba.escritas, 0);
  assert.ok(!JSON.stringify(r).includes('não é lido'));
});

teste('viagens: aponta peso impossível, data inválida e pedido repetido', () => {
  const amb = comEditor({ abas: [cronograma()] });
  const r = j(amb.ctx.lancViagens('2026-11'));
  assert.deepStrictEqual(r.pesosErrados.map((x) => [x.linha, x.pedido, x.peso]), [[22, '8000006', '11000000']]);
  assert.deepStrictEqual(r.datasErradas, [{ linha: 24, data: '31/11/2026', pedido: '8000007' }]);
  assert.strictEqual(r.repetidos, 2);
  assert.deepStrictEqual(r.dias[0].viagens[0].linhas[0].repetido, [{ data: '2026-11-04', placa: '', linha: 23 }]);
  assert.strictEqual(r.dias[0].conferir, 2);
});

teste('viagens: planilha sem a aba (ou sem o cabeçalho) explica em vez de quebrar', () => {
  assert.match(j(criarAmbiente().ctx.lancViagens('')).indisponivel, /Cronograma de viagens 2/);
  const torta = criarAba('Cronograma de viagens 2', [['qualquer coisa']]);
  assert.match(j(comEditor({ abas: [torta] }).ctx.lancViagens('')).indisponivel, /cabeçalho/);
});

const marcada = (d, i) => { const g = d.viagens.concat(d.semCarro)[i]; const l = g.linhas[0]; return { linha: l.linha, pedido: l.pedido, peso: l.peso, local: l.local }; };

teste('viagens: mudar a data escreve só a coluna Data, e nada se a linha mudou na planilha', () => {
  const aba = cronograma(), amb = comEditor({ abas: [aba] });
  const dia = j(amb.ctx.lancViagens('2026-11')).dias[0], m = marcada(dia, 0);
  const envio = { de: '2026-11-03', para: '2026-11-09', linhas: [m] };
  const torto = j(amb.ctx.lancViagensMudarData({ de: envio.de, para: envio.para, linhas: [m, Object.assign({}, m, { linha: m.linha + 1 })] }));
  assert.deepStrictEqual([torto.ok, aba.escritas], [false, 0]);
  assert.match(torto.problemas[0], /A planilha mudou/);
  assert.strictEqual(j(amb.ctx.lancViagensMudarData(envio)).ok, true);
  assert.deepStrictEqual([...aba.colunasEscritas], [1]);
  assert.deepStrictEqual([...aba.linhasEscritas], [m.linha]);
  assert.strictEqual(j(amb.ctx.lancViagensMudarData(envio)).repetido, true);
  assert.strictEqual(j(amb.ctx.lancViagens('2026-11')).dias.filter((d) => d.d === '2026-11-09')[0].pedidos, 1);
  assert.strictEqual(j(amb.ctx.lancViagensMudarData({ de: envio.de, para: '31/11/2026', linhas: [m] })).ok, false);
});

teste('viagens: pedido novo vai para a primeira linha livre, sem repetir no mesmo dia', () => {
  const aba = cronograma(), amb = comEditor({ abas: [aba] });
  const novo = { data: '2026-11-12', pedido: '8.100.001', peso: 850, local: 'posse (go)', placa: 'toc-01(f)', obs: '=TUBO' };
  const r = j(amb.ctx.lancViagensAdicionar(novo));
  assert.deepStrictEqual([r.ok, r.linha], [true, 26], JSON.stringify(r));
  assert.deepStrictEqual(aba.celulas[25].slice(1, 6), [8100001, 850, 'TOC-01(F)', 'POSSE-GO', '=TUBO']);
  assert.strictEqual(j(amb.ctx.lancViagensAdicionar(novo)).repetido, true);
  assert.match(j(amb.ctx.lancViagensAdicionar(Object.assign({}, novo, { peso: 900 }))).problemas[0], /já está neste dia/);
  const outroDia = Object.assign({}, novo, { data: '2026-11-13', placa: '' });
  assert.match(j(amb.ctx.lancViagensAdicionar(outroDia)).confirmar, /12\/11\/2026/);
  assert.strictEqual(j(amb.ctx.lancViagensAdicionar(Object.assign({ confirmado: true }, outroDia))).linha, 27);
  assert.strictEqual(j(amb.ctx.lancViagensAdicionar(Object.assign({}, novo, { pedido: '8100002', placa: 'ZZZ-0000' }))).ok, false);
  assert.deepStrictEqual(j(amb.ctx.lancViagensAdicionar({ data: '2026-11-12', pedido: '12', peso: 0, local: '' })).problemas.length, 3);
});

teste('viagens: pedido novo preenche as colunas da planilha, com a caixa "status" saindo da placa', () => {
  const aba = cronograma(), amb = comEditor({ abas: [aba] });
  assert.strictEqual(j(amb.ctx.lancViagens('2026-11')).tituloDaPlaca, 'TOC-03(F)');
  const r = j(amb.ctx.lancViagensAdicionar({ data: '2026-11-12', pedido: '8100009', peso: 10, local: 'POSSE-GO', placa: '', obs: 'TUBO', retorno: true, frete: '=Cliente X' }));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  const l = aba.celulas[r.linha - 1];
  assert.deepStrictEqual([l[5], l[6], l[7], l[10]], ['TUBO', true, 0, '=Cliente X']);
  assert.ok(!aba.colunasEscritas.has(9) && !aba.colunasEscritas.has(10));
  const s = j(amb.ctx.lancViagensAdicionar({ data: '2026-11-12', pedido: '8100010', peso: 10, local: 'POSSE-GO' }));
  assert.deepStrictEqual(aba.celulas[s.linha - 1].slice(6, 8), ['', '']);
  // com placa a viagem já está gerada: a caixa "status" vai marcada
  const p = j(amb.ctx.lancViagensAdicionar({ data: '2026-11-12', pedido: '8100011', peso: 10, local: 'POSSE-GO', placa: 'XXO-9999' }));
  assert.strictEqual(aba.celulas[p.linha - 1][7], true);
  assert.ok(!aba.colunasEscritas.has(9));
});

teste('viagens: número de pedido em célula formatada como data volta a ser número', () => {
  const serial = 6701301, data = new Date(1899, 11, 30 + serial);
  const amb = comEditor({ abas: [abaDeViagens([[new Date(2026, 10, 3), data, 10, '', 'POSSE-GO']])] });
  assert.strictEqual(j(amb.ctx.lancViagens('2026-11')).dias[0].semCarro[0].linhas[0].pedido, String(serial));
});

/** O JavaScript da tela, juntado como o servidor junta (as partes de LancarFrete.html, na ordem). */
const lerArquivoDaTela = (nome) => require('fs').readFileSync(require('path').join(__dirname, '..', nome + '.html'), 'utf8');
function scriptDaTela() {
  const partes = [...lerArquivoDaTela('LancarFrete').matchAll(/incluirScript_\('(\w+)'\)/g)].map((m) => m[1]);
  const amb = criarAmbiente();
  amb.ctx.incluir_ = lerArquivoDaTela;
  return { partes, codigo: partes.map((p) => amb.ctx.incluirScript_(p)).join('\n') };
}

teste('a tela em partes: todo arquivo Tela*.html é incluído, e juntos formam um JavaScript válido', () => {
  const { partes, codigo } = scriptDaTela();
  const arquivos = require('fs').readdirSync(require('path').join(__dirname, '..')).filter((a) => /^Tela\w+\.html$/.test(a)).map((a) => a.slice(0, -5));
  assert.deepStrictEqual(partes.slice().sort(), arquivos.sort());
  assert.ok(!codigo.includes('<script>') && !codigo.includes('</script>'));
  new (require('vm').Script)('(function () {' + codigo + '})');
});

teste('a tela não tem duas funções com o mesmo nome (a segunda apagaria a primeira sem avisar)', () => {
  const tela = scriptDaTela().codigo;
  const nomes = [...tela.matchAll(/^  function ([A-Za-z_0-9]+)\(/gm)].map((m) => m[1]);
  assert.ok(nomes.length > 100);
  assert.deepStrictEqual(nomes.filter((x, i) => nomes.indexOf(x) !== i), []);
});

teste('viagens: placa em pedidos escreve a placa e a caixa "status", e nada se a linha mudou', () => {
  const aba = cronograma(), amb = comEditor({ abas: [aba] });
  const g = j(amb.ctx.lancViagens('2026-11')).dias[0].semCarro[0];
  const linhas = g.linhas.map((l) => ({ linha: l.linha, pedido: l.pedido, peso: l.peso, local: l.local, placa: '' }));
  const envio = { data: '2026-11-03', placa: 'xxo-9999', linhas };
  assert.strictEqual(j(amb.ctx.lancViagensPlaca(Object.assign({}, envio, { placa: 'ZZZ-0000' }))).ok, false);
  assert.match(j(amb.ctx.lancViagensPlaca({ data: '2026-11-03', placa: 'XXO-9999', linhas: [Object.assign({}, linhas[0], { placa: 'JHV-9H16' })] })).problemas[0], /A planilha mudou/);
  assert.strictEqual(aba.escritas, 0);
  assert.strictEqual(j(amb.ctx.lancViagensPlaca(envio)).ok, true);
  assert.deepStrictEqual([[...aba.colunasEscritas], aba.escritas], [[4, 8], 6]);
  assert.deepStrictEqual(linhas.map((l) => aba.celulas[l.linha - 1][7]), [true, true, true]);
  assert.strictEqual(j(amb.ctx.lancViagensPlaca(envio)).repetido, true);
  const dia = j(amb.ctx.lancViagens('2026-11')).dias[0];
  assert.deepStrictEqual([dia.semPlaca, dia.viagens.filter((v) => v.placa === 'XXO-9999')[0].pedidos], [0, 3]);
  const tirar = { data: '2026-11-03', placa: '', linhas: linhas.map((l) => Object.assign({}, l, { placa: 'XXO-9999' })) };
  assert.strictEqual(j(amb.ctx.lancViagensPlaca(tirar)).ok, true);
  assert.strictEqual(j(amb.ctx.lancViagens('2026-11')).dias[0].semPlaca, 3);
  assert.deepStrictEqual(linhas.map((l) => aba.celulas[l.linha - 1][7]), [false, false, false]);
});

teste('viagens: enviar para a separação grava só número, data e quem mandou na planilha do bot', () => {
  const dia = new Date(); dia.setDate(dia.getDate() + 1);
  const iso = formatarData(dia, 'yyyy-MM-dd'), d = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate());
  const aba = abaDeViagens([[d, 8100001, 100, '', 'POSSE-GO'], [d, '', 0, '', 'POSSE-GO'], [d, 8100002, 5, 'XXO-9999', 'UNAI-MG'], [d, 8100001, 20, '', 'UNAI-MG']]);
  const amb = comEditor({ abas: [aba], pedidosBot: [] });
  const x = j(amb.ctx.lancViagens(iso.slice(0, 7))).dias[0];
  const linhas = x.semCarro.concat(x.viagens).reduce((l, g) => l.concat(g.linhas), []).map((l) => ({ linha: l.linha, pedido: l.pedido, peso: l.peso, local: l.local }));
  const envio = { idEnvio: 'lf-teste-000001', data: iso, linhas };
  const r = j(amb.ctx.lancViagensSeparacao(envio));
  assert.deepStrictEqual([r.ok, r.enviados, r.fora.length], [true, 2, 1], JSON.stringify(r));
  const sh = amb.pedidosBot.getSheetByName('SEPARACAO'), gravadas = sh.celulas.slice(0, sh.getLastRow());
  assert.deepStrictEqual(gravadas[0].slice(0, 5), ['Envio', 'Pedido', 'Data da entrega', 'Enviado em', 'Enviado por']);
  assert.deepStrictEqual(gravadas.slice(1).map((l) => [l[0], String(l[1]), l[2], l[4]]).sort(), [8100001, 8100002].map((p) => ['lf-teste-000001', String(p), iso, 'colaborador@soreparos.com.br']));
  assert.strictEqual(aba.escritas, 0);
  // reenvio do mesmo envio não repete; linha que mudou na planilha e data passada são recusadas
  assert.strictEqual(j(amb.ctx.lancViagensSeparacao(envio)).repetido, true);
  assert.strictEqual(sh.getLastRow(), 3);
  assert.match(j(amb.ctx.lancViagensSeparacao({ idEnvio: 'lf-teste-000002', data: iso, linhas: [Object.assign({}, linhas[0], { local: 'OUTRO' })] })).problemas[0], /A planilha mudou/);
  assert.match(j(amb.ctx.lancViagensSeparacao({ idEnvio: 'lf-teste-000003', data: formatarData(new Date(Date.now() - 86400000), 'yyyy-MM-dd'), linhas })).problemas[0], /já passou/);
  const sem = comEditor({ abas: [abaDeViagens([[d, 8100001, 100, '', 'POSSE-GO']])] });
  assert.throws(() => sem.ctx.lancViagensSeparacao({ idEnvio: 'lf-teste-000004', data: iso, linhas: [{ linha: 17, pedido: '8100001', peso: 100, local: 'POSSE-GO' }] }), /PEDIDOS_PLANILHA_ID/);
});

teste('viagens: a situação da separação junta o que foi enviado com o que o bot devolveu', () => {
  const dia = new Date(); dia.setDate(dia.getDate() + 1);
  const iso = formatarData(dia, 'yyyy-MM-dd'), d = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate());
  const amb = comEditor({ abas: [abaDeViagens([[d, 8100001, 100, '', 'POSSE-GO'], [d, 8100002, 5, '', 'POSSE-GO']])], pedidosBot: [] });
  assert.deepStrictEqual(j(amb.ctx.lancViagensSeparacaoSituacao(iso)).pedidos, {});
  const x = j(amb.ctx.lancViagens(iso.slice(0, 7))).dias[0];
  const linhas = x.semCarro.reduce((l, g) => l.concat(g.linhas), []).map((l) => ({ linha: l.linha, pedido: l.pedido, peso: l.peso, local: l.local }));
  amb.ctx.lancViagensSeparacao({ idEnvio: 'lf-teste-000009', data: iso, linhas });
  let r = j(amb.ctx.lancViagensSeparacaoSituacao(iso)).pedidos;
  assert.deepStrictEqual([r['8100001'].situacao, r['8100002'].situacao], ['enviado', 'enviado']);
  // o que o bot grava: aba criada por ele
  const aba = amb.pedidosBot.insertSheet('SEPARACAO_STATUS');
  aba.getRange(1, 1, 3, 4).setValues([['Pedido', 'Data da entrega', 'Situação', 'Atualizado em'], ['8100001', iso, 'liberado', '04/12/2026 10:05'], ['8100002', '2020-01-01', 'na tela', '']]);
  r = j(amb.ctx.lancViagensSeparacaoSituacao(iso)).pedidos;
  assert.deepStrictEqual([r['8100001'].situacao, r['8100001'].em, r['8100002'].situacao], ['liberado', '04/12/2026 10:05', 'enviado']);
  const sem = comEditor({ abas: [abaDeViagens([])] });
  assert.strictEqual(j(sem.ctx.lancViagensSeparacaoSituacao(iso)).desligado, true);
});

const CAB_STATUS = ['Pedido', 'Data da entrega', 'Status', 'Não separados', 'Aguardando separação', 'Em separação', 'Aguardando conferência', 'Em conferência', 'Pronto para gerar', 'Outras cores', 'Grade incompleta', 'Lido em'];
function abaStatus(amb, linhas, cab = CAB_STATUS) {
  amb.pedidosBot.insertSheet('STATUS').getRange(1, 1, linhas.length + 1, cab.length).setValues([cab].concat(linhas));
}

teste('separação no armazém: conta pedidos por status da data, soma peso e linhas de produto', () => {
  const br = hoje.slice(8, 10) + '/' + hoje.slice(5, 7) + '/' + hoje.slice(0, 4);
  const amb = comAbas({ pedidosBot: [[6000001, 'D', 'g1', 100, 'SUL', hoje], [6000002, 'D3', 'g2', 200.5, 'NORTE', hoje], [6000003, 'D3', 'g3', 0, '', hoje], [6000004, 'D3', 'g4', 0, '', br], [6000005, 'D3', 'g5', 0, '', hoje], [6000007, 'D3', 'g7', 10, '', hoje]] });
  abaStatus(amb, [
    [6000008, hoje, 'Aberto', 7, '', '', '', '', '', '', 'Sim', br + ' 15:00'],
    [6000001, hoje, 'Parcial', 2, 1, '', '', '', '', '', 'Sim', br + ' 09:00'],
    [6000002, br, 'Em conferência', '', '', '', '', 3, 2, 1, '', br + ' 14:05'],
    [6000003, hoje, 'Já gerado', 5, 5, 5, 5, 5, 5, 5, '', br + ' 10:00'],
    [6000004, hoje, 'Sem leitura', '', '', '', '', '', '', '', '', ''],
    [6000005, hoje, 'Pronto para gerar', '', '', '', '', '', 4, '', '', br + ' 11:00'],
    [6000007, hoje, 'Coisa nova', 1, '', '', '', '', '', '', '', br + ' 11:00'],
    [6000006, '2000-01-01', 'Aberto', 9, '', '', '', '', '', '', '', br + ' 11:00']]);
  const r = j(amb.ctx.lancSeparacaoStatus(hoje));
  assert.deepStrictEqual([r.estado, r.total, r.semConfirmacao, r.lidos, r.incompletas, r.fora, r.semValidos], ['ok', 5, 1, 5, 0, [6000008], '']);
  assert.deepStrictEqual(r.situacoes.map((s) => [s.status, s.pedidos, s.peso]), [['Em conferência', 1, 200.5], ['Pronto para gerar', 1, 0], ['Já gerado', 1, 0], ['Outro', 1, 10], ['Sem leitura', 1, 0]]);
  assert.deepStrictEqual(r.produtos, { naoSeparados: 1, aguardandoSeparacao: 0, emSeparacao: 0, aguardandoConferencia: 0, emConferencia: 3, prontoParaGerar: 6, outrasCores: 1 });
  assert.deepStrictEqual([r.lidoDe, r.lidoAte], [br + ' 10:00', br + ' 14:05']);
  assert.deepStrictEqual(r.situacoes[0].lista, [{ pedido: 6000002, rota: 'NORTE', incompleta: false }]);
  assert.strictEqual(r.aba.de, '2000-01-01');
});

teste('separação no armazém: avisa o pedido que a STATUS mostra com outra data', () => {
  const amb = comAbas({ pedidosBot: [[6000001, 'D', 'g1', 0, '', hoje], [6000002, 'D', 'g2', 0, '', hoje]] });
  abaStatus(amb, [[6000001, hoje, 'Em separação', '', '', 1, '', '', '', '', '', ''], [6000002, '2000-01-01', 'Em conferência', 1, '', '', '', '', '', '', '', '']]);
  const r = j(amb.ctx.lancSeparacaoStatus(hoje));
  assert.deepStrictEqual([r.total, r.outraData, r.fora], [2, [6000002], []]);
});

teste('aberto e parcial contam no Resumo do dia, como no bot, e são mostrados à parte enquanto não estão num manifesto', () => {
  const amb = comAbas({ pedidosBot: [[6000001, 'D', 'g1', 100, '', hoje], [6000002, 'D', 'g2', 200, '', hoje], [6000003, 'D', 'g3', 300, '', hoje]] });
  abaStatus(amb, [[6000001, hoje, 'Aberto', 1, '', '', '', '', '', '', '', ''], [6000002, hoje, 'Parcial', 1, '', '', '', '', '', '', '', ''], [6000003, hoje, 'Em separação', '', '', 1, '', '', '', '', '', '']]);
  const p = j(amb.ctx.lancDemanda(hoje)).painel;
  assert.deepStrictEqual([p.total.pedidos, p.total.entregas, p.total.peso, p.pendente.pedidos, p.semConfirmacao], [3, 3, 600, 3, 2]);
  assert.deepStrictEqual(p.abertos, { pedidos: 2, entregas: 2, peso: 300 });
  assert.deepStrictEqual(p.pedidosAbertos.map((x) => [x.pedido, x.status, x.peso]), [[6000001, 'Aberto', 100], [6000002, 'Parcial', 200]]);
  const junto = comAbas({ pedidosBot: [[6000001, 'D', 'g1', 100, '', hoje], [6000002, 'D', 'g1', 200, '', hoje]] });   // mesma entrega
  abaStatus(junto, [[6000001, hoje, 'Aberto', 1, '', '', '', '', '', '', '', '']]);
  j(junto.ctx.lancProgramacaoFrota(dadosFrota({ data: '2026-01-05', itens: [{ pedido: 6000001, peso: 100 }] })));
  const q = j(junto.ctx.lancProgramacao(hoje)).painel;
  assert.deepStrictEqual([q.abertos.entregas, q.total.entregas, q.emOutraData.map((x) => x.pedido)], [0, 1, [6000001]]);   // avisa mesmo sem confirmação
});

teste('"Já gerado" do bot conta como gerado, mesmo sem lançamento no app', () => {
  const amb = comAbas({ pedidosBot: [[6000001, 'D', 'g1', 100, '', hoje], [6000002, 'D', 'g1', 200, '', hoje], [6000003, 'D', 'g3', 300, '', hoje]] });
  abaStatus(amb, [[6000001, hoje, 'Já gerado', '', '', '', '', '', '', '', '', ''], [6000003, hoje, 'Já gerado', '', '', '', '', '', '', '', '', '']]);
  const p = j(amb.ctx.lancDemanda(hoje)).painel;
  assert.deepStrictEqual([p.total.pedidos, p.gerado.pedidos, p.gerado.peso, p.pendente.pedidos, p.pendente.peso], [3, 2, 400, 1, 200]);
  assert.deepStrictEqual([p.total.entregas, p.gerado.entregas, p.pendente.entregas], [2, 1, 1]);   // a entrega com um pedido por gerar segue pendente
});

teste('separação no armazém: colunas pelo nome; sem a aba ou sem a planilha não é erro', () => {
  const amb = comAbas({ pedidosBot: [[6000001, 'D', 'g1', 0, '', hoje]] });
  assert.strictEqual(j(amb.ctx.lancSeparacaoStatus(hoje)).estado, 'sem_aba');
  const cab = CAB_STATUS.slice().reverse().concat('Coluna nova');
  abaStatus(amb, [[hoje + ' 08:00', '', '', '', '', '', '', '', 4, 'Em separação', hoje, 6000001, 'x']], cab);
  const r = j(amb.ctx.lancSeparacaoStatus(hoje));
  assert.deepStrictEqual([r.total, r.situacoes[0].status, r.produtos.naoSeparados], [1, 'Em separação', 4]);
  assert.strictEqual(j(comAbas().ctx.lancSeparacaoStatus(hoje)).estado, 'desligado');
  const antiga = comAbas({ pedidosBot: [[6000001, 'D', 'g1', 0, '', hoje]] });   // sem a coluna "Pronto para gerar"
  abaStatus(antiga, [[6000001, hoje, 'Em separação', 2, '', '', '', '', '', '', '']], CAB_STATUS.filter((c) => c !== 'Pronto para gerar'));
  assert.deepStrictEqual([j(antiga.ctx.lancSeparacaoStatus(hoje)).total, j(antiga.ctx.lancSeparacaoStatus(hoje)).produtos.naoSeparados], [1, 2]);
  const ruim = comAbas({ pedidosBot: [] });
  abaStatus(ruim, [], ['Pedido', 'Status']);
  const e = j(ruim.ctx.lancSeparacaoStatus(hoje));
  assert.strictEqual(e.estado, 'erro');
  assert.match(e.motivo, /Data da entrega/);
});

teste('viagens: editar grava só o que mudou, e só a conta da Logística grava', () => {
  const aba = abaDeViagens([[new Date(2026, 10, 9), 6000001, 500, '', 'POSSE-GO', 'TUBO'], [new Date(2026, 10, 9), 6000002, 700, '', 'UNAI-MG']]);
  const amb = criarAmbiente({ abas: [aba], usuario: 'comercial@soreparos.com.br' });
  const tentar = (f) => { try { return j(f()); } catch (e) { return { ok: false, problemas: [e.message] }; } };
  assert.match(JSON.stringify(tentar(() => amb.ctx.lancViagensFormulario(17))), /só consulta/);
  assert.match(JSON.stringify(tentar(() => amb.ctx.lancViagensAdicionar({ data: '2026-11-10', pedido: '6000003', peso: 1, local: 'X', placa: 'TOC-01(F)' }))), /só consulta/);
  amb.entrar('transportesr@soreparos.com.br');
  const antes = j(amb.ctx.lancViagensFormulario(17)).registro;
  assert.deepStrictEqual([antes.pedido, antes.peso, antes.obs, antes.data], ['6000001', 500, 'TUBO', '2026-11-09']);
  assert.match(j(amb.ctx.lancViagensEditar({ linha: 17, antes, novo: Object.assign({}, antes, { pedido: '6000002' }) })).problemas[0], /já está nesse dia/);
  assert.strictEqual(aba.escritas, 0);
  const envio = { linha: 17, antes, novo: Object.assign({}, antes, { peso: 650, obs: '', retorno: true }) };
  assert.strictEqual(j(amb.ctx.lancViagensEditar(envio)).ok, true);
  assert.deepStrictEqual([...aba.colunasEscritas].sort((a, b) => a - b), [3, 6, 7]);
  assert.strictEqual(j(amb.ctx.lancViagensEditar(envio)).repetido, true);
  assert.match(j(amb.ctx.lancViagensEditar({ linha: 17, antes, novo: Object.assign({}, antes, { peso: 800 }) })).problemas[0], /A planilha mudou/);
});

teste('viagens: consulta por pedido traz todas as linhas, e não escreve na aba', () => {
  const amb = criarAmbiente({ abas: [abaDeViagens([[new Date(2026, 10, 9), 6000001, 500, 'JHV-9H16', 'POSSE-GO', 'TUBO'], [new Date(2026, 10, 12), 6000001, 500, '', 'POSSE-GO'], [new Date(2026, 10, 10), 6000002, 1200, 'JHV-9H16', 'UNAI-MG']])] });
  const aba = amb.pcp.getSheetByName('Cronograma de viagens 2'), antes = JSON.stringify(aba.celulas);
  const r = j(amb.ctx.lancViagensConsultar('6.000.001'));
  assert.deepStrictEqual(r.linhas.map((l) => [l.data, l.placa, l.peso, l.obs]), [['2026-11-12', '', 500, ''], ['2026-11-09', 'JHV-9H16', 500, 'TUBO']]);
  assert.strictEqual(j(amb.ctx.lancViagensConsultar('6999999')).linhas.length, 0);
  assert.strictEqual(j(amb.ctx.lancViagensConsultar('abc')).ok, false);
  assert.strictEqual(JSON.stringify(aba.celulas), antes);
});

teste('mensagem do WhatsApp: agrupa por data, veículo e destino, com o total de cada carro', () => {
  const R = criarAmbiente().ctx.regrasLancamento_();
  const l = (data, pedido, placa, local, peso) => ({ data, pedido, placa, local, peso });
  const texto = R.mensagemDeViagens([l('2026-11-10', '6000003', '', 'UNAI-MG', 0), l('2026-11-09', '6000001', 'JHV-9H16', 'POSSE-GO', 500), l('2026-11-09', '6000002', 'JHV-9H16', 'POSSE-GO', 700.5)]);
  assert.strictEqual(texto, ['*PROGRAMAÇÃO DE VIAGENS*', '', '📅 *segunda, 09/11*', '', '🚚 Veículo: JHV-9H16', '📍 Destino: POSSE-GO', 'Pedidos:', '• 6.000.001 — 500 kg', '• 6.000.002 — 700,5 kg', '⚖️ Peso total: 1.200,5 kg',
    '', '📅 *terça, 10/11*', '', '🚚 Veículo: a definir', '📍 Destino: UNAI-MG', 'Pedidos:', '• 6.000.003 — peso não informado', '⚖️ Peso total: 0 kg'].join('\n'));
});

teste('pedidos a gerar: a lista leva a rota e o peso, sem o que já foi gerado', () => {
  const amb = comAbas({ pedidosBot: [[6000001, 'D1', 'g1', 100, 'SUL', hoje], [6000002, 'D', 'g2', 900, 'NORTE', hoje], [6000003, 'D3', 'g3', 300, 'SUL', hoje]] });
  abaStatus(amb, [[6000003, hoje, 'Já gerado', '', '', '', '', '', '', '', '', '']]);
  const p = j(amb.ctx.lancDemanda(hoje)).painel;
  assert.deepStrictEqual(p.aGerar.map((x) => [x.pedido, x.rota, x.peso, x.prazo]), [[6000001, 'SUL', 100, 'D1'], [6000002, 'NORTE', 900, 'D']]);
});

teste('pendência do bot soma no a gerar, é entrega à parte e não é escondida pelo "Já gerado" antigo', () => {
  const amb = comAbas({ pedidosBot: [[6000001, 'D', 'g1', 100, '', hoje], [6000002, 'D3', 'P:g1', 900, '', hoje]] });
  abaStatus(amb, [[6000002, '02/01/2026', 'Já gerado', '', '', '', '', '', '', '', '', '']]);
  const p = j(amb.ctx.lancDemanda(hoje)).painel;
  assert.deepStrictEqual([p.pendente.pedidos, p.pendente.entregas, p.pendente.peso], [2, 2, 1000]);
  assert.deepStrictEqual(p.pendencias, { pedidos: 1, entregas: 1, peso: 900 });
});

teste('viagens: pedido sem número entra só com dia, peso e local, e o limite de peso avisa antes de gravar', () => {
  const aba = cronograma(), amb = comEditor({ abas: [aba] });
  const lim = j(amb.ctx.lancViagensLimite({ local: 'posse (go)', limite: 1000 }));
  assert.deepStrictEqual(lim.limites, { 'POSSE-GO': 1000 });
  const novo = { data: '2026-11-12', pedido: '', peso: 900, local: 'POSSE-GO' };
  const a = j(amb.ctx.lancViagensAdicionar(Object.assign({ confirmado: true }, novo)));
  assert.strictEqual(a.ok, true, JSON.stringify(a));
  assert.deepStrictEqual(j(amb.ctx.lancViagens('2026-11')).limites, { 'POSSE-GO': 1000 });
  const b = j(amb.ctx.lancViagensAdicionar(novo));
  assert.match(b.confirmar, /sem número/);
  assert.match(b.confirmar, /acima do limite de 1000 kg/);
  assert.strictEqual(j(amb.ctx.lancViagensAdicionar(Object.assign({ confirmado: true }, novo))).linha, a.linha + 1);
  assert.deepStrictEqual(j(amb.ctx.lancViagensLimite({ local: 'POSSE-GO', limite: 0 })).limites, {});
  // conta comum: adiciona pedido simples e cadastra limite, mas não grava veículo na viagem
  amb.entrar('pcp@soreparos.com.br');
  assert.strictEqual(j(amb.ctx.lancViagensLimite({ local: 'POSSE-GO', limite: 5000 })).ok, true);
  assert.strictEqual(j(amb.ctx.lancViagensAdicionar({ data: '2026-11-13', pedido: '', peso: 10, local: 'UNAI-MG' })).ok, true);
  assert.match(JSON.stringify((() => { try { return amb.ctx.lancViagensAdicionar({ data: '2026-11-13', peso: 10, local: 'UNAI-MG', placa: 'TOC-01(F)' }); } catch (e) { return e.message; } })()), /só consulta/);
});

teste('viagens: qualquer conta corrige o peso, só com a linha como estava', () => {
  const amb = criarAmbiente({ abas: [cronograma()] });
  const l = j(amb.ctx.lancViagensQuadro('2026-11-03')).cartoes[0];
  const envio = { data: '2026-11-03', linha: l.linha, pedido: l.pedido, local: l.local, antes: l.peso, peso: 1234.5 };
  assert.strictEqual(j(amb.ctx.lancViagensPeso(Object.assign({}, envio, { peso: 0 }))).ok, false);
  assert.strictEqual(j(amb.ctx.lancViagensPeso(Object.assign({}, envio, { antes: l.peso + 1 }))).ok, false);
  assert.strictEqual(j(amb.ctx.lancViagensPeso(envio)).ok, true);
  assert.strictEqual(j(amb.ctx.lancViagensQuadro('2026-11-03')).cartoes[0].peso, 1234.5);
  assert.strictEqual(j(amb.ctx.lancViagensPeso(envio)).repetido, true);
  const outro = { data: '2026-11-03', linha: l.linha, pedido: l.pedido, local: l.local, antes: 1234.5, destino: 'unai (mg)' };
  assert.strictEqual(j(amb.ctx.lancViagensPeso(Object.assign({}, outro, { destino: ' ' }))).ok, false);
  assert.strictEqual(j(amb.ctx.lancViagensPeso(Object.assign({}, outro, { local: 'OUTRO' }))).ok, false);
  assert.strictEqual(j(amb.ctx.lancViagensPeso(outro)).ok, true);
  const depois = j(amb.ctx.lancViagensQuadro('2026-11-03')).cartoes.find((c) => c.linha === l.linha);
  assert.strictEqual(depois.local, 'UNAI-MG');
  assert.strictEqual(depois.peso, 1234.5);
});

teste('viagens: o manifesto gerado põe a placa só nos pedidos que foram nele', () => {
  const amb = criarAmbiente({ abas: [cronograma()] });
  const cartoes = j(amb.ctx.lancViagensQuadro('2026-11-03')).cartoes.filter((c) => !c.placa && c.pedido);
  assert.ok(cartoes.length >= 1, 'precisa de pedido sem placa no dia');
  const viagem = { data: '2026-11-03', linhas: cartoes.map((c) => ({ linha: c.linha, pedido: c.pedido, local: c.local })) };
  assert.deepStrictEqual(j(amb.ctx.viagensMarcarGeradas_(viagem, 'XXO-9999', [], 'a@soreparos.com.br')), []);
  assert.strictEqual(j(amb.ctx.lancViagensQuadro('2026-11-03')).cartoes.find((c) => c.linha === cartoes[0].linha).placa, '');
  assert.deepStrictEqual(j(amb.ctx.viagensMarcarGeradas_(viagem, 'XXO-9999', [cartoes[0].pedido], 'a@soreparos.com.br')), []);
  assert.strictEqual(j(amb.ctx.lancViagensQuadro('2026-11-03')).cartoes.find((c) => c.linha === cartoes[0].linha).placa, 'XXO-9999');
  assert.match(j(amb.ctx.viagensMarcarGeradas_(viagem, 'ZZZ-0000', [cartoes[0].pedido], 'a@soreparos.com.br'))[0], /não está na lista/);
});

teste('viagens: pedido gerado sai do veículo ou é excluído por qualquer conta; sem veículo nada disso vale', () => {
  const amb = criarAmbiente({ abas: [cronograma()] });
  const cartoes = () => j(amb.ctx.lancViagensQuadro('2026-11-03')).cartoes;
  const gerado = cartoes().find((c) => c.placa), aberto = cartoes().find((c) => !c.placa);
  const envio = (c, acao) => ({ data: '2026-11-03', linha: c.linha, pedido: c.pedido, local: c.local, placa: c.placa, acao });
  assert.strictEqual(j(amb.ctx.lancViagensRemover(envio(aberto, 'excluir'))).ok, false);
  assert.strictEqual(j(amb.ctx.lancViagensRemover(envio(Object.assign({}, gerado, { local: 'OUTRO' }), 'veiculo'))).ok, false);
  assert.strictEqual(j(amb.ctx.lancViagensFormulario(aberto.linha)).ok, false);
  assert.strictEqual(j(amb.ctx.lancViagensFormulario(gerado.linha)).ok, true);
  const total = cartoes().length;
  assert.strictEqual(j(amb.ctx.lancViagensRemover(envio(gerado, 'veiculo'))).ok, true);
  const solto = cartoes().find((c) => c.linha === gerado.linha);
  assert.strictEqual(solto.placa, '');
  assert.strictEqual(cartoes().length, total);
});

teste('viagens: excluir um pedido gerado esvazia a linha', () => {
  const amb = criarAmbiente({ abas: [cronograma()] });
  const cartoes = () => j(amb.ctx.lancViagensQuadro('2026-11-03')).cartoes;
  const c = cartoes().find((x) => x.placa), total = cartoes().length;
  assert.strictEqual(j(amb.ctx.lancViagensRemover({ data: '2026-11-03', linha: c.linha, pedido: c.pedido, local: c.local, placa: c.placa, acao: 'excluir' })).ok, true);
  assert.strictEqual(cartoes().length, total - 1);
});

teste('quadro: qualquer conta move o cartão, o veículo tira do quadro e a planilha mudada não move nada', () => {
  const aba = cronograma(), amb = criarAmbiente({ abas: [aba] });
  const ler = () => j(amb.ctx.lancViagensQuadro('2026-11-03'));
  const inicio = ler();
  assert.strictEqual(inicio.veiculos.length, 0);
  const solto = inicio.cartoes.filter((c) => !c.placa)[0];
  assert.strictEqual(solto.etapa, 'falta');
  assert.strictEqual(inicio.cartoes.filter((c) => c.placa)[0].etapa, 'gerado');
  assert.strictEqual(j(amb.ctx.lancViagensEtapa({ data: '2026-11-03', etapa: 'separacao', cartoes: [solto] })).ok, true);
  assert.strictEqual(j(amb.ctx.lancViagensEtapa({ data: '2026-11-03', etapa: 'pronto', cartoes: [solto] })).ok, true);
  const depois = ler().cartoes.filter((c) => c.linha === solto.linha)[0];
  assert.deepStrictEqual([depois.etapa, depois.por], ['pronto', 'colaborador@soreparos.com.br']);
  const errado = Object.assign({}, solto, { pedido: '9999999' });
  assert.strictEqual(j(amb.ctx.lancViagensEtapa({ data: '2026-11-03', etapa: 'falta', cartoes: [errado] })).ok, false);
});

// ── capacidade do dia ───────────────────────────────────────────────────────
const hojeBR = hoje.slice(8, 10) + '/' + hoje.slice(5, 7) + '/' + hoje.slice(0, 4);
const CAMINHOES = () => abaDeVeiculos([
  ['AAA-0A01', 'TOCO', 10000, '10 PALETES'], ['FIC-1A11', new Date(2025, 3, 3), 5000, '6 PALETES'], ['FIC-2B22', 'TRUCK', 11000, '12 PALETES'],
  ['FIC-3C33', 'CAÇAMBA', 10000, '2 PALETES'], ['FIC-4D44', 'TOCO', 10000, '08 PALETES'], ['FIC-5E55', 'TOCO', 10000, '08 PALETES'],
  ['FIC-6F66', 'TRUCK', 12000, '12 PALETES'], ['FIC-7G77', 'TOCO', 10000, '08 PALETES'], ['XXO-0000', 'Motoboy', '20 kg', '', 'MOTOBOY'], ['JJJ-0J00', 'TOCO', 12000, '08 PALETES', 'CASA']]);
const ESCALA = (dia) => abaDeEscala(dia || hojeBR, [
  ['FIC-1A11', 'Mot A', 'Aj A', 'Aj B'], ['FIC-2B22', 'Mot B', 'Aj C', 'Transf/Sul/Norte'], ['FIC-3C33', 'Mot C'],
  ['FIC-4D44', 'Mot D', 'OBJETIVA/TRANSF.X'], ['FIC-5E55', 'MANUTENÇÃO', 'MANUTENÇÃO', 'MANUTENÇÃO'], ['FIC-6F66', 'Mot E', 'Aj D', '', 'CIDADE-GO'],
  ['FIC-7G77', '', 'Aj E'], ['FIC-8H88', 'Mot F'], ['FIC-9I99']]);
const comEscala = (o = {}) => comAbas(Object.assign({ escala: { 'Escala': ESCALA() }, veiculos: CAMINHOES() }, o));

teste('capacidade: quem está disponível na escala, com o motivo de cada um; caçamba sem ajudante e sem paletes', () => {
  const r = j(comEscala().ctx.lancCapacidade(hoje));
  assert.strictEqual(r.estado, 'ok', r.motivo);
  assert.deepStrictEqual(r.casa.map((v) => [v.tipo, v.motivo]), [['3/4', ''], ['TRUCK', 'transferência'], ['CAÇAMBA', ''], ['TOCO', 'transferência'], ['TOCO', 'manutenção'], ['TRUCK', 'em viagem'], ['TOCO', 'sem motorista']]);
  assert.deepStrictEqual([r.casaDisponivel.peso, r.casaDisponivel.paletes, r.foraDoCadastro], [15000, 6, ['FIC-8H88', 'FIC-9I99']]);
  // terceiros da planilha: só AAA-0A01 (motoboy e os da casa ficam fora)
  assert.deepStrictEqual([r.terceiros.map((v) => v.placa), r.projecao.possivel.peso, r.projecao.possivel.paletes, r.agora.possivel.peso], [['AAA-0A01'], 25000, 16, 15000]);
  assert.strictEqual(r.escalaData, hoje);
  assert.ok(!JSON.stringify(r).includes('Mot A'), 'nomes não saem do servidor');
});

teste('capacidade: sem ajudante deixa o carro de fora', () => {
  const amb = comEscala({ escala: { 'Escala': abaDeEscala(hojeBR, [['FIC-1A11', 'Mot A']]) } });
  assert.strictEqual(j(amb.ctx.lancCapacidade(hoje)).casa[0].motivo, 'sem ajudante');
});

teste('capacidade: compara com o pendente e encaixa D1, D e D3 sem dividir a entrega', () => {
  // livres: 3/4 de 5 t e caçamba de 10 t
  const amb = comEscala({ pedidosBot: [[6000001, 'D3', 'g1', 9000, '', hoje], [6000002, 'D1', 'g2', 3000, '', hoje], [6000003, 'D3', 'g2', 4000, '', hoje], [6000004, 'D', 'g3', 4000, '', hoje], [6000005, 'D3', 'g4', 800, '', hoje], [6000006, 'D3', 'g5', 0, '', hoje]] });
  const r = j(amb.ctx.lancCapacidade(hoje));
  assert.deepStrictEqual([r.demanda.pedidos, r.demanda.peso, r.agora.saldo, r.projecao.saldo], [6, 20800, -5800, 4200]);
  assert.deepStrictEqual(r.agora.encaixe.cabe, { pedidos: 5, entregas: 4, peso: 11800, d1: 2, d: 1, d3: 2 });
  assert.deepStrictEqual([r.agora.encaixe.fora.pedidos, r.agora.encaixe.fora.peso, r.agora.encaixe.semPeso, r.agora.encaixe.grandes], [1, 9000, 1, 0]);
  assert.strictEqual(r.projecao.encaixe.fora.pedidos, 0);
});

teste('capacidade: terceiro da fila soma como livre; com manifesto ou entrega da frota na data não soma', () => {
  const amb = comEscala({ pedidosBot: [[6000001, 'D', 'g1', 100, '', hoje]], ficticios: ['TOC-01(F)', 'FIC-3C33'] });
  j(amb.ctx.lancFilaMarcar(hoje, { nome: 'Rui', placa: 'CCC-0C03' }));
  let r = j(amb.ctx.lancCapacidade(hoje));
  assert.deepStrictEqual(r.terceiros.filter((v) => v.veio), [{ placa: 'CCC-0C03', tipo: 'TRUCK', peso: 15000, paletes: 0, comCarga: false, veio: true, nome: 'Rui' }]);
  assert.deepStrictEqual([r.agora.livre.peso, r.projecao.livre.peso], [30000, 40000]);
  lancar(amb);   // Zeca (AAA-0A01): a placa está nos caminhões, vale a capacidade e os paletes de lá
  const f = j(amb.ctx.lancProgramacaoFrota(dadosFrota({ data: hoje, placa: 'FIC-3C33', itens: [{ pedido: 6000009, peso: 800 }] })));
  assert.ok(f.ok, JSON.stringify(f));
  r = j(amb.ctx.lancCapacidade(hoje));
  assert.deepStrictEqual(r.terceiros.map((v) => [v.placa, v.paletes, v.comCarga]), [['AAA-0A01', 10, true], ['CCC-0C03', 0, false]]);
  // possível conta também quem já tem carga; livre não
  assert.deepStrictEqual([r.emUso.peso, r.emUso.veiculos], [20000, 2]);   // caçamba da casa + TOCO do Zeca
  assert.deepStrictEqual([r.casaComCarga.peso, r.agora.possivel.peso, r.agora.livre.peso, r.projecao.livre.peso, r.terceirosComCarga], [10000, 40000, 20000, 20000, 1]);
});

teste('capacidade: manifesto com terceiro a definir reserva um veículo de terceiro', () => {
  const amb = comEscala({ veiculos: CAMINHOES().concat([['FIC-T001', 'TRUCK', 15000, '', '12 PALETES', 'Fulano']]), pedidosBot: [[6000001, 'D', 'g1', 100, '', hoje]] });
  const antes = j(amb.ctx.lancCapacidade(hoje)).projecao.livre.peso;
  lancar(amb, { motorista: { nome: 'Ficticio', placa: 'TOC-01(F)' } });   // 3.400 kg: cabe no menor terceiro, o TOCO de 10 t
  const r = j(amb.ctx.lancCapacidade(hoje));
  assert.deepStrictEqual([antes, r.projecao.livre.peso, r.aDefinir, r.agora.livre.peso], [40000, 30000, { manifestos: 1, peso: 3400 }, 15000]);
});

teste('capacidade: escala de outra data não vale; com várias abas, usa a da data', () => {
  const outra = comEscala({ escala: { 'Escala': ESCALA('01/01/2026') }, pedidosBot: [[6000001, 'D', 'g1', 100, '', hoje]] });
  const r = j(outra.ctx.lancCapacidade(hoje));
  assert.deepStrictEqual([r.escalaData, r.casa, r.projecao.saldo, r.projecao.encaixe, r.demanda.pedidos, r.projecao.possivel.peso], ['2026-01-01', [], 9900, r.projecao.encaixe, 1, 10000]);
  assert.strictEqual(r.projecao.encaixe.cabe.pedidos, 1);   // sem a escala do dia, compara só com os terceiros
  const varias = comEscala({ escala: { 'Capa': [['nada']], 'ontem': ESCALA('01/01/2026'), 'hoje': ESCALA() } });
  assert.strictEqual(j(varias.ctx.lancCapacidade(hoje)).casa.length, 7);
});

teste('capacidade: sem configurar fica desligada; planilha errada avisa; nada é escrito nas planilhas lidas', () => {
  assert.strictEqual(j(comAbas().ctx.lancCapacidade(hoje)).estado, 'desligado');
  const amb = comEscala({ veiculos: [['coisa']] });
  assert.match(j(amb.ctx.lancCapacidade(hoje)).motivo, /TIPO e TARA/);
  const semAcesso = comEscala({ props: { ESCALA_PLANILHA_ID: 'nada' } });
  assert.match(j(semAcesso.ctx.lancCapacidade(hoje)).motivo, /ESCALA_PLANILHA_ID/);
  const ok = comEscala();
  j(ok.ctx.lancCapacidade(hoje));
  assert.ok(ok.escala.getSheets().concat(ok.veiculos.getSheets()).every((a) => !a.escritas));
});

// ── mesmo cliente e endereço: uma entrega só ─────────────────────────────────
const avaliarJuntos = (itens, juntos, motorista) => {
  const R = criarAmbiente().ctx.regrasLancamento_();
  return j(R.avaliarLancamento({ numero: '175950', data: hoje, motorista: motorista || { nome: 'Zeca', placa: 'AAA-0A01', tipoVeiculo: 'TOCO' }, itens },
    { conta: 'ana@teste', hoje, anterior: null, historico: [], numerosUsados: [], juntos }));
};

teste('mesma entrega: dois pedidos leves pagam uma Entrega, no primeiro pedido', () => {
  const r = avaliarJuntos([item(6000001, 400, 'ENTREGA', 95), item(6000002, 300, 'ENTREGA', 95)], [[6000001, 6000002]]);
  assert.deepStrictEqual(r.avaliados.map((a) => [a.valor, a.juntoCom, a.item.custo]), [[95, 0, 95], [0, 6000001, 0]]);
  assert.strictEqual(r.soma, 95);
  assert.deepStrictEqual(r.errosManifesto, []);
  assert.deepStrictEqual(r.avaliados[0].entrega.pedidos, [6000001, 6000002]);
  // sem o grupo, cada um é uma entrega
  assert.strictEqual(avaliarJuntos([item(6000001, 400, 'ENTREGA', 95), item(6000002, 300, 'ENTREGA', 95)], []).soma, 190);
});

teste('mesma entrega: o tipo sai do peso somado; por tonelada cada linha leva o próprio peso', () => {
  const R = criarAmbiente().ctx.regrasLancamento_();
  const r = avaliarJuntos([item(6000001, 600, 'TONELADA', 110), item(6000002, 500, 'ENTREGA', 95)], [[6000001, 6000002]]);
  assert.strictEqual(r.avaliados[0].tipoSugerido, 'TONELADA');
  assert.deepStrictEqual(r.avaliados.map((a) => [a.item.tipo, a.valor]), [['TONELADA', 66], ['TONELADA', 55]]);
  assert.strictEqual(r.soma, 121);
  assert.strictEqual(r.avaliados[0].trocaParaTonelada, null);
  assert.deepStrictEqual(r.errosManifesto, []);
  // leve demais para tonelada mesmo junto: segue a regra de troca, com o valor da entrega inteira
  const leve = avaliarJuntos([item(6000001, 300, 'TONELADA', 110), item(6000002, 200, 'ENTREGA', 95)], [[6000001, 6000002]]);
  assert.strictEqual(leve.avaliados[0].trocaParaTonelada, R.arred(95 - 55));
});

teste('mesma entrega: juntar à mão, sem o bot; pedidos fora do grupo continuam separados', () => {
  const r = avaliarJuntos([item(6000001, 400, 'ENTREGA', 95), item(6000003, 100, 'ENTREGA', 95), item(6000002, 300, 'ENTREGA', 95, { junto: 6000001 })], []);
  assert.deepStrictEqual(r.avaliados.map((a) => [a.valor, a.juntoCom]), [[95, 0], [95, 0], [0, 6000001]]);
  assert.strictEqual(r.soma, 190);
  // juntar a um pedido que não está no manifesto não faz nada
  assert.strictEqual(avaliarJuntos([item(6000001, 400, 'ENTREGA', 95, { junto: 6000777 })], []).soma, 95);
});

teste('mesma entrega: frota não muda; o pedido de depois não pede observação de valor', () => {
  const FROTA = { nome: 'Frota', placa: 'FRO-0A01', tipoVeiculo: 'TOCO', frota: true };
  assert.deepStrictEqual(avaliarJuntos([item(6000001, 400, '', null), item(6000002, 300, '', null)], [[6000001, 6000002]], FROTA).avaliados.map((a) => a.juntoCom), [0, 0]);
  const r = avaliarJuntos([item(6000001, 400, 'ENTREGA', 120, { obs: 'cliente fica longe da rota' }), item(6000002, 300, 'ENTREGA', 120)], [[6000001, 6000002]]);
  assert.deepStrictEqual(r.errosManifesto, []);
  assert.deepStrictEqual(r.avaliados.map((a) => a.valor), [120, 0]);
});

teste('mesma entrega: gravação pega o grupo do bot, põe o valor na primeira linha e explica a segunda', () => {
  const amb = criarAmbiente({ pedidosBot: [[6000001, 'D', 'g1'], [6000002, 'D', 'g1']] });
  const reg = lancar(amb, { itens: [item(6000001, 400, 'ENTREGA', 95), item(6000002, 300, 'ENTREGA', 95)] });
  assert.strictEqual(reg.frete, 95);
  assert.deepStrictEqual(reg.itens.map((i) => [i.pedido, i.custo, i.valor, i.junto]), [[6000001, 95, 95, 0], [6000002, 0, 0, 6000001]]);
  const linhas = amb.ctx.repoLerEntregas_().linhas.filter((l) => l.manifesto === 175001);
  assert.deepStrictEqual(linhas.map((l) => l.custo), [95, 0]);
  assert.match(linhas[1].motivo, /Mesma entrega do pedido 6\.000\.001 \(mesmo cliente e endereço\)/);
});

teste('frota: número já usado avisa placa e data; a busca de Editar acha a entrega da frota', () => {
  const amb = criarAmbiente();
  j(amb.ctx.lancProgramacaoFrota(frota()));
  const r = j(amb.ctx.lancSalvar(envio({ numero: 175900 })));
  assert.strictEqual(r.ok, false);
  const dia = hoje.split('-').reverse().join('/');
  assert.match(r.problemas[0], new RegExp('175\.900 já é da entrega da frota JHV-9H16 de ' + dia.replace(/\//g, '\/')));
  assert.deepStrictEqual(j(amb.ctx.lancBuscarFrota('175.900')), [{ manifesto: 175900, data: hoje, placa: 'JHV-9H16' }]);
  assert.deepStrictEqual(j(amb.ctx.lancBuscarFrota('175901')), []);
});

teste('capacidade: manifesto com placa diferente da planilha acha o caminhão pelo nome do motorista', () => {
  const caminhoes = abaDeVeiculos([['ZZZ-9Z99', 'TOCO', 12000, '10 PALETES', 'ZÉCA'], ['FIC-T002', 'TRUCK', 15000, '12 PALETES', 'Outro'], ['JJJ-0J00', 'TOCO', 12000, '08 PALETES', 'CASA']]);
  const amb = comEscala({ veiculos: caminhoes, pedidosBot: [[6000001, 'D', 'g1', 100, '', hoje]] });
  lancar(amb);   // Zeca com a placa AAA-0A01 no cadastro do app; na planilha ele é o ZZZ-9Z99
  const r = j(amb.ctx.lancCapacidade(hoje));
  assert.deepStrictEqual(r.terceiros.map((v) => [v.placa, v.peso, v.comCarga]), [['ZZZ-9Z99', 12000, true], ['FIC-T002', 15000, false]]);
  assert.deepStrictEqual([r.emUso.peso, r.foraDaPlanilha], [12000, []]);
  assert.ok(!JSON.stringify(r).includes('Outro'), 'nomes da planilha dos caminhões não saem do servidor');
  // sem o nome na planilha: soma pelo cadastro e avisa
  const sem = comEscala({ veiculos: abaDeVeiculos([['FIC-T002', 'TRUCK', 15000, '12 PALETES', 'Outro']]), pedidosBot: [[6000001, 'D', 'g1', 100, '', hoje]] });
  lancar(sem);
  assert.deepStrictEqual(j(sem.ctx.lancCapacidade(hoje)).foraDaPlanilha.map((v) => [v.nome, v.placa, v.comCarga]), [['Zeca', 'AAA-0A01', true]]);
});

teste('capacidade: terceiro marcado como "não vem hoje" sai da projeção só naquela data; desmarcar volta', () => {
  const caminhoes = abaDeVeiculos([['FIC-T001', 'TOCO', 11000, '10 PALETES', 'Arthur'], ['FIC-T002', 'TRUCK', 15000, '12 PALETES', 'Outro'], ['JJJ-0J00', 'TOCO', 12000, '08 PALETES', 'CASA']]);
  const amb = comEscala({ veiculos: caminhoes, pedidosBot: [[6000001, 'D', 'g1', 100, '', hoje]] });
  const antes = j(amb.ctx.lancCapacidade(hoje)).projecao.livre.peso;
  // sem motivo não retira
  const semMotivo = j(amb.ctx.lancCapacidadeNaoVem({ data: hoje, placa: 'fic-t001', naoVem: true, motivo: '  ' }));
  assert.strictEqual(semMotivo.ok, false);
  assert.match(semMotivo.problemas[0], /motivo/);
  const r = j(amb.ctx.lancCapacidadeNaoVem({ data: hoje, placa: 'fic-t001', naoVem: true, motivo: 'Não tem peso suficiente para este motorista' }));
  assert.deepStrictEqual([antes - r.projecao.livre.peso, r.naoVem.map((v) => [v.placa, v.motivo]), r.terceiros.map((v) => v.placa)], [11000, [['FIC-T001', 'Não tem peso suficiente para este motorista']], ['FIC-T002']]);
  const amanha = formatarData(new Date(Date.now() + 864e5), 'yyyy-MM-dd');
  assert.deepStrictEqual(j(amb.ctx.lancCapacidade(amanha)).naoVem, []);
  assert.strictEqual(j(amb.ctx.lancCapacidadeNaoVem({ data: hoje, placa: 'JJJ-0J00', naoVem: true, motivo: 'x' })).ok, false);   // casa não
  assert.strictEqual(j(amb.ctx.lancCapacidadeNaoVem({ data: hoje, placa: 'FIC-T001', naoVem: false })).projecao.livre.peso, antes);
  // gravado no formato antigo (só a placa): continua valendo, com o motivo padrão
  amb.ctx.PropertiesService.getScriptProperties().setProperty('CAPACIDADE_NAO_VEM', JSON.stringify({ [hoje]: ['FICT002'] }));
  assert.deepStrictEqual(j(amb.ctx.lancCapacidade(hoje)).naoVem.map((v) => [v.placa, v.motivo]), [['FIC-T002', 'Motorista não está disponível']]);
});

teste('frota: placa que é de um terceiro (cadastro do app ou planilha dos caminhões) sai da lista da frota', () => {
  assert.deepStrictEqual(j(criarAmbiente().ctx.lancDadosIniciais()).frota, ['JHV-9H16', 'XXO-9999']);
  const peloCadastro = criarAmbiente({ motoristas: [['Ney', 'XXO-9999', 'TOCO', 11000, 'Sim'], ['Velho', 'JHV-9H16', 'TOCO', 11000, 'Não']] });
  assert.deepStrictEqual(j(peloCadastro.ctx.lancDadosIniciais()).frota, ['JHV-9H16']);   // inativo não tira
  const pelaPlanilha = comEscala({ veiculos: abaDeVeiculos([['JHV-9H16', 'TOCO', 11000, '10 PALETES', 'Alan'], ['XXO-9999', 'TOCO', 11000, '10 PALETES', 'CASA']]) });
  assert.deepStrictEqual(j(pelaPlanilha.ctx.lancDadosIniciais()).frota, ['XXO-9999']);
});

teste('capacidade: com cache, a aba da escala da data é lida direto e os caminhões ficam guardados', () => {
  const amb = comEscala({ cache: true, escala: { 'Capa': [['nada']], 'ontem': ESCALA('01/01/2026'), 'hoje': ESCALA() } });
  const antes = j(amb.ctx.lancCapacidade(hoje));
  assert.strictEqual(antes.casa.length, 7);
  // da segunda vez, as outras abas nem são abertas
  amb.escala.getSheets().filter((a) => a.getName() !== 'hoje').forEach((a) => { a.getRange = () => { throw new Error('leu outra aba'); }; });
  const depois = j(amb.ctx.lancCapacidade(hoje));
  assert.deepStrictEqual(depois.casa, antes.casa);
  // os caminhões vêm do cache: a planilha nem é aberta
  amb.veiculos.getSheets().forEach((a) => { a.getRange = () => { throw new Error('leu os caminhões'); }; });
  assert.deepStrictEqual(j(amb.ctx.lancCapacidade(hoje)).terceiros, antes.terceiros);
});

// ── pedido removido do manifesto antigo ─────────────────────────────────────
const removido = (p, peso, tipo, custo, o) => item(p, peso, tipo, custo, Object.assign({ repeticaoCategoria: 'Pedido removido do manifesto antigo', repeticaoTexto: 'caminhão lotou, foi em outro', retirarErro: 'Pedido errado ou esquecido' }, o));
const novoCom = (itens) => envio({ numero: 175009, itens: itens });

teste('removido do manifesto antigo: sai de lá, o frete é recalculado e fica no histórico', () => {
  const amb = criarAmbiente();
  lancar(amb);
  const r = j(amb.ctx.lancSalvar(novoCom([removido(6000001, 3000, 'TONELADA', 110)])));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  const antigo = r.outros[0];
  assert.deepStrictEqual([antigo.numero, antigo.versao, antigo.frete, antigo.itens.length, antigo.itens[0].pedido !== 6000001], [175001, 2, 95, 1, true]);
  assert.match(antigo.alteracoes[0].motivo, /passou para o manifesto 175\.009: caminhão lotou/);
  assert.match(antigo.alteracoes[0].linhas.join(' '), /Saiu o pedido 6\.000\.001/);
  assert.deepStrictEqual(doManifesto(amb, 175001).length, 1);
  assert.deepStrictEqual(doManifesto(amb, 175009).length, 1);
  assert.match(celula(amb, doManifesto(amb, 175009)[0][0], 'N'), /saiu do manifesto 175\.001 numa edição/);
  assert.match(r.avisos.join(' '), /Frete dele: de R\$.425,00 para R\$.95,00/);
});

teste('removido do manifesto antigo: sem dizer o que aconteceu, ou sendo o único pedido, nada é gravado', () => {
  const amb = criarAmbiente();
  lancar(amb);
  let antes = copia(amb);
  assert.match(j(amb.ctx.lancSalvar(novoCom([removido(6000001, 3000, 'TONELADA', 110, { retirarErro: '' })]))).problemas.join(' '), /o que aconteceu no manifesto antigo/);
  assert.strictEqual(copia(amb), antes);
  const dois = j(amb.ctx.lancSalvar(novoCom(DOIS().map((i) => removido(i.pedido, i.peso, i.tipo, i.custo)))));
  assert.match(dois.problemas.join(' '), /único dele/);
  assert.strictEqual(copia(amb), antes);
});

teste('mudar só a data: as linhas passam para o novo dia e o frete fica como estava', () => {
  const amb = criarAmbiente();
  const reg = lancar(amb), nova = formatarData(new Date(Date.now() + 2 * 86400000), 'yyyy-MM-dd');
  const r = j(amb.ctx.lancSalvar(editar(reg, { data: nova, motivoAlteracao: 'lançado no dia errado' })));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.deepStrictEqual([r.registro.data, r.registro.frete], [nova, reg.frete]);
  assert.strictEqual(formatarData(celula(amb, doManifesto(amb, 175001)[0][0], 'B'), 'yyyy-MM-dd'), nova);
  assert.match(r.registro.alteracoes[0].linhas.join(' '), /^Data: de /);
});

teste('fictício trocado por motorista real com pedido novo: grava uma vez, e reenviar não duplica', () => {
  const amb = criarAmbiente(), reg = lancar(amb, { motorista: { nome: 'Ficticio', placa: 'TOC-01(F)' } });
  const troca = editar(reg, { motorista: ZECA, itens: DOIS().concat(item(6000003, 50, 'ENTREGA', 95)) });
  const r = j(amb.ctx.lancSalvar(troca));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(j(amb.ctx.lancSalvar(troca)).repetido, true);
  assert.deepStrictEqual([r.registro.motorista.nome, r.registro.itens.length, doManifesto(amb, 175001).length], ['Zeca', 3, 3]);
});

teste('funções de manutenção: quem entra pela tela com outra conta é recusado', () => {
  const amb = criarAmbiente(), antes = copia(amb);
  amb.sessao.dono = 'dono@soreparos.com.br';
  for (const nome of ['setup', 'conferirPlanilha', 'importarMotoristas', 'atualizarBaseDeErros']) assert.throws(() => amb.ctx[nome](), /manutenção/, nome);
  assert.strictEqual(copia(amb), antes);
});

teste('removido do manifesto antigo: se o novo falhar, o antigo volta como estava e reenviar conclui', () => {
  const amb = criarAmbiente();
  const reg = lancar(amb), antes = copia(amb), incluir = amb.ctx.repoIncluirEntregas_;
  amb.ctx.repoIncluirEntregas_ = () => { throw new Error('planilha fora do ar'); };
  const envioNovo = novoCom([removido(6000001, 3000, 'TONELADA', 110)]);
  assert.throws(() => amb.ctx.lancSalvar(envioNovo), /planilha fora do ar.*voltou como estava/);
  assert.strictEqual(copia(amb), antes);
  const antigo = j(amb.ctx.lancDaData(hoje)).filter((x) => x.numero === 175001)[0];
  assert.deepStrictEqual([antigo.versao, antigo.frete, antigo.alteracoes.length], [reg.versao, reg.frete, 0]);
  amb.ctx.repoIncluirEntregas_ = incluir;
  const r = j(amb.ctx.lancSalvar(envioNovo));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.deepStrictEqual([doManifesto(amb, 175001).length, doManifesto(amb, 175009).length, r.outros[0].frete], [1, 1, 95]);
});

teste('velocidade: uma edição lê a APP_LANCAMENTOS uma vez só, e o que fica guardado não passa para a operação seguinte', () => {
  const amb = criarAmbiente();
  const reg = lancar(amb), ler = amb.ctx.lerAba_;
  let leituras = 0;
  amb.ctx.lerAba_ = (nome, ...resto) => { if (nome === 'APP_LANCAMENTOS') leituras++; return ler(nome, ...resto); };
  const r = j(amb.ctx.lancSalvar(editar(reg, { motorista: { nome: 'Rui', placa: 'CCC-0C03' } })));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(leituras, 1);
  assert.deepStrictEqual(r.registro, j(amb.ctx.lancDaData(hoje)).filter((x) => x.numero === r.registro.numero).map((x) => { delete x.semLinhas; return x; })[0]);
  assert.strictEqual(leituras, 2);
});

teste('peso em partes: "+" soma, e soma incompleta ou mal escrita não vale', () => {
  const R = criarAmbiente().ctx.regrasLancamento_();
  const peso = (t) => { const s = R.lerSoma(t); return s && s.total; };
  assert.deepStrictEqual(['120+300', '1.200 + 350,5', '0,1+0,2', '420'].map(peso), [420, 1550.5, 0.3, 420]);
  assert.deepStrictEqual(['120+', '+120', '120++3', '120+0', '144.8+1', ''].map(peso), [null, null, null, null, null, null]);
  assert.strictEqual(R.validarNovoPedido({ pedido: '6000001', peso: '1.000+500' }).peso, 1500);
  assert.strictEqual(R.validarNovoPedido({ pedido: '6000001', peso: '1.000+' }).problemas[0].campo, 'novoPeso');
});

console.log(n + '/' + n + ' testes do Lançar frete (P.C.P) OK');
