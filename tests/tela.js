/**
 * Testa os fluxos principais da TELA num navegador sem janela (Edge ou Chrome já instalado; nada para baixar).
 * Sobe a prévia local com dados fictícios, clica como uma pessoa e confere o que ficou na planilha fictícia.
 *   node tests/tela.js            (outro navegador: defina NAVEGADOR com o caminho do executável)
 * Precisa do Node 22 ou mais novo (WebSocket embutido).
 */
const assert = require('assert');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const NAVEGADOR = [process.env.NAVEGADOR,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((c) => c && fs.existsSync(c));

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const portaLivre = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
async function ate(fn, oque) {
  for (let i = 0; i < 150; i++) {
    try { const v = await fn(); if (v) return v; } catch (e) { /* ainda não está pronto */ }
    await dormir(100);
  }
  throw new Error('Esperei e não aconteceu: ' + oque);
}

/** Ajudantes que rodam dentro da página. */
const NA_PAGINA = `
window.T = {
  visivel: (e) => e.offsetParent !== null,
  botao(texto, onde) {
    const b = [...(onde || document).querySelectorAll('button')].find((x) => T.visivel(x) && x.textContent.trim() === texto);
    if (!b) throw new Error('Não achei o botão "' + texto + '"');
    b.click();
  },
  campo(rotulo, onde) {
    const c = [...(onde || document).querySelectorAll('input,select,textarea')].find((x) => T.visivel(x) && x.labels[0] && x.labels[0].textContent.trim().startsWith(rotulo));
    if (!c) throw new Error('Não achei o campo "' + rotulo + '"');
    return c;
  },
  preencher(rotulo, valor, onde) {
    const c = T.campo(rotulo, onde);
    c.value = valor === undefined ? [...c.options].find((o) => o.value).value : valor;   // sem valor = primeira opção
    c.dispatchEvent(new Event('input', { bubbles: true }));
    c.dispatchEvent(new Event('change', { bubbles: true }));
  },
  cartao: (n) => document.querySelector('[data-registro="' + n + '"]'),
  titulo: () => (document.querySelector('main h1') || {}).textContent || ''
};`;

async function main() {
  if (!NAVEGADOR) throw new Error('Não achei Edge nem Chrome. Defina a variável NAVEGADOR com o caminho do executável.');
  const porta = await portaLivre(), perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-tela-'));
  const previa = spawn(process.execPath, [path.join(__dirname, 'previa.js'), '--porta', String(porta), '--atraso', '50'], { stdio: 'ignore' });
  const navegador = spawn(NAVEGADOR, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + perfil, '--no-first-run', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    const endereco = 'http://127.0.0.1:' + porta;
    await ate(async () => (await fetch(endereco + '/planilha')).ok, 'a prévia local subir');
    const depuracao = await ate(() => fs.readFileSync(path.join(perfil, 'DevToolsActivePort'), 'utf8').split('\n')[0], 'o navegador abrir');
    const alvo = await ate(async () => (await (await fetch('http://127.0.0.1:' + depuracao + '/json/list')).json()).find((a) => a.type === 'page'), 'a aba do navegador');
    ws = new WebSocket(alvo.webSocketDebuggerUrl);
    await new Promise((ok, falha) => { ws.onopen = ok; ws.onerror = falha; });

    let id = 0;
    const espera = new Map(), errosDaPagina = [];
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.method === 'Runtime.exceptionThrown') errosDaPagina.push(d.params.exceptionDetails.exception.description || d.params.exceptionDetails.text);
      if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errosDaPagina.push(d.params.args.map((a) => a.value || a.description).join(' '));
      if (espera.has(d.id)) { espera.get(d.id)(d); espera.delete(d.id); }
    };
    const cdp = (method, params) => new Promise((ok, falha) => {
      espera.set(++id, (d) => (d.error ? falha(new Error(d.error.message)) : ok(d.result)));
      ws.send(JSON.stringify({ id, method, params }));
    });
    const rodar = async (expressao) => {
      const r = await cdp('Runtime.evaluate', { expression: expressao, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception.description || r.exceptionDetails.text).split('\n')[0]);
      return r.result.value;
    };
    const esperar = (expressao, oque) => ate(() => rodar(expressao), oque);
    /** Linhas da planilha fictícia de um manifesto (coluna I = número). */
    const linhas = async (n) => (await (await fetch(endereco + '/planilha')).json()).filter((l) => l.valores[8] === n).map((l) => l.valores);

    await cdp('Runtime.enable');
    await cdp('Page.enable');
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: NA_PAGINA });
    await cdp('Page.navigate', { url: endereco + '/?conta=transportesr@soreparos.com.br' });

    let passos = 0;
    const passo = async (nome, fn) => {
      try { await fn(); passos++; console.log('ok  ' + nome); }
      catch (e) {
        const tela = await rodar('document.querySelector("main").innerText.slice(0, 600)').catch(() => '');
        throw new Error(nome + ': ' + e.message + '\n--- na tela:\n' + tela + (errosDaPagina.length ? '\n--- erros:\n' + errosDaPagina.join('\n') : ''));
      }
    };

    await passo('abre na fila e o cadastro chega', () => esperar(`window.T && [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Roteirizar')`, 'o botão Roteirizar'));

    await passo('lançar: motorista, cobrança, manifesto e resumo', async () => {
      await rodar(`T.botao('Roteirizar')`);
      await esperar(`T.titulo() === 'Como a entrega será cobrada?'`, 'a etapa 2');
      await rodar(`T.botao('Continuar')`);
      await esperar(`T.titulo() === 'Adicione o manifesto'`, 'a etapa 3');
      await rodar(`T.preencher('Número do manifesto', '175010'); T.preencher('Responsável');
        T.preencher('Número do pedido', '6000009'); T.preencher('Peso', '1.800+1200'); T.botao('Adicionar pedido')`);
      await esperar(`document.querySelectorAll('[data-item]').length === 1`, 'o pedido entrar na lista');
      await rodar(`T.preencher('Rota'); T.botao('Continuar')`);
      await esperar(`T.titulo() === 'Confira antes de confirmar'`, 'o resumo');
      await rodar(`T.botao('Confirmar')`);
      const l = await ate(async () => { const x = await linhas(175010); return x.length === 1 && x; }, 'o manifesto chegar à planilha');
      assert.strictEqual(l[0][3], 6000009);
      assert.strictEqual(l[0][4], 3000);   // o peso digitado em partes chega somado
    });

    const abrirLancados = async () => {
      await rodar(`T.botao('Editar lançado', document.querySelector('nav'))`);
      await esperar(`!!T.cartao(175010)`, 'o cartão do manifesto em Editar lançado');
    };

    await passo('mudar data pelo cartão', async () => {
      await abrirLancados();
      const antes = (await linhas(175010))[0][1];
      await rodar(`T.botao('Mudar data', T.cartao(175010))`);
      const cartao = `T.cartao(175010)`;
      await esperar(`!!document.querySelector('[data-nova-data]')`, 'os campos da nova data');
      await rodar(`(() => { const d = new Date(Date.now() + 864e5), p = (n) => String(n).padStart(2, '0');
        T.preencher('Nova data da entrega', d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()), ${cartao});
        T.preencher('Quem está alterando', undefined, ${cartao}); T.preencher('O que aconteceu?', undefined, ${cartao});
        T.preencher('Motivo', 'lançado no dia errado', ${cartao}); T.botao('Salvar nova data', ${cartao}); })()`);
      await ate(async () => { const x = await linhas(175010); return x.length === 1 && x[0][1] !== antes; }, 'a data mudar na planilha');
    });

    await passo('excluir pelo cartão, na data nova', async () => {
      // o manifesto mudou de dia: a lista mostra a data do topo, então o topo vai junto
      await rodar(`(() => { const d = new Date(Date.now() + 864e5), p = (n) => String(n).padStart(2, '0'), c = document.getElementById('rotaData');
        c.value = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); c.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await esperar(`!!T.cartao(175010) && !T.cartao(175010).textContent.includes('ainda não foi salva') && !!T.cartao(175010).querySelector('.acoes')`, 'a alteração anterior terminar');
      await rodar(`T.botao('Excluir', T.cartao(175010))`);
      await esperar(`!!document.querySelector('[data-excluir]')`, 'a confirmação de exclusão');
      await rodar(`(() => { const c = T.cartao(175010);
        T.preencher('Quem está excluindo', undefined, c); T.preencher('O que aconteceu?', undefined, c);
        T.preencher('Motivo da exclusão', 'manifesto de teste', c); T.botao('Confirmar exclusão', c); })()`);
      await ate(async () => (await linhas(175010)).length === 0, 'as linhas saírem da planilha');
    });

    await passo('cancelar a edição pelo rodapé pede dois toques e não grava', async () => {
      await rodar(`T.botao('Editar lançado', document.querySelector('nav'))`);
      // o passo anterior deixou o topo no dia seguinte: volta para hoje
      await rodar(`(() => { const d = new Date(), p = (n) => String(n).padStart(2, '0'), c = document.getElementById('rotaData');
        c.value = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); c.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await esperar(`!!T.cartao(175002)`, 'um manifesto para editar');
      const antes = JSON.stringify(await linhas(175002));
      await rodar(`T.botao('Editar', T.cartao(175002))`);
      await esperar(`T.titulo().startsWith('Editar manifesto')`, 'a edição abrir');
      await rodar(`T.botao('Cancelar', document.getElementById('rodape'))`);
      await rodar(`T.botao('Descartar?', document.getElementById('rodape'))`);
      await esperar(`T.titulo() === 'Qual manifesto você vai editar?' && document.getElementById('rodape').hidden`, 'voltar à lista');
      assert.strictEqual(JSON.stringify(await linhas(175002)), antes);
    });

    await passo('Viagens: consultar um pedido e montar a mensagem do WhatsApp', async () => {
      await rodar(`T.botao('Viagens', document.querySelector('nav'))`);
      await esperar(`T.titulo() === 'Viagens'`, 'a seção abrir');
      await rodar(`(() => { const c = document.querySelector('#consulta input'); c.value = '8000001'; c.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await rodar(`T.botao('Consultar', document.getElementById('consulta'))`);
      await esperar(`document.querySelectorAll('#achados .achado').length === 2`, 'as duas linhas do pedido');
      await rodar(`T.botao('Programação', document.querySelector('#conteudo .abas.duas'))`);
      await esperar(`!!document.querySelector('#mes .cal')`, 'o calendário');
      await rodar(`[...document.querySelectorAll('#mes .cal-c')].find((b) => b.className.includes('hoje')).click()`);
      await esperar(`!!document.querySelector('#mes .kanban .cartao-quadro')`, 'o dia em quadro');
      await rodar(`T.botao('Lista', document.querySelector('#mes .visao-do-dia'))`);
      await esperar(`document.querySelectorAll('#mes .carro-do-dia').length > 0 && document.querySelectorAll('#mes .a-gerar-no-dia').length > 0`, 'o dia aberto');
      await rodar(`T.botao('‹ Calendário', document.getElementById('mes'))`);
      await esperar(`!!document.querySelector('#mes .cal')`, 'voltar ao calendário');
    });

    await passo('Viagens: corrigir o peso no quadro e gerar o manifesto com um carro da casa', async () => {
      await rodar(`[...document.querySelectorAll('#mes .cal-c')].find((b) => b.className.includes('hoje')).click()`);
      await rodar(`T.botao('Quadro', document.querySelector('#mes .visao-do-dia'))`);
      const aberto = `[...document.querySelectorAll('#mes .cartao-quadro')].find((c) => c.getAttribute('draggable') === 'true')`;
      await esperar(`!!${aberto}`, 'um pedido sem veículo');
      const linha = await rodar(`${aberto}.dataset.linha`), cartao = `document.querySelector('#mes .cartao-quadro[data-linha="${linha}"]')`;
      await rodar(`${cartao}.querySelector('.peso-do-cartao').click()`);
      await rodar(`(() => { const f = ${cartao}.querySelector('.editar-peso'); f.querySelector('[name=peso]').value = '777'; f.querySelector('[name=destino]').value = 'Teste (GO)'; T.botao('Salvar', f); })()`);
      await esperar(`!!${cartao} && ${cartao}.querySelector('.peso-do-cartao').textContent.startsWith('777 kg') && ${cartao}.querySelector('.destino-do-cartao').textContent.startsWith('TESTE-GO')`, 'o peso e o destino corrigidos');
      await rodar(`T.botao('Gerar manifesto', ${cartao})`);
      await esperar(`!!document.getElementById('buscaCarro') && !!document.querySelector('.gerar-da-viagem')`, 'a escolha do carro');
      await rodar(`(() => { const c = document.getElementById('buscaCarro'); c.value = 'JHV9H16'; c.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('.gerar-da-viagem [data-foco^="carro:"]').click(); })()`);
      await esperar(`T.titulo() === 'Adicione a entrega da frota' && document.querySelectorAll('[data-item]').length === 1`, 'o manifesto com o pedido');
      await rodar(`T.preencher('Número do manifesto', '175020'); T.preencher('Responsável'); T.preencher('Rota'); T.botao('Salvar entrega da frota')`);
      await ate(() => rodar(`new Promise((ok) => google.script.run.withSuccessHandler((r) => ok(r.cartoes.some((c) => c.linha === ${linha} && c.etapa === 'gerado' && c.peso === 777))).lancViagensQuadro(new Date().toLocaleDateString('sv')))`), 'a placa chegar à Cronograma');
    });

    await passo('o chip do topo abre os pedidos a gerar por rota', async () => {
      await rodar(`T.botao('Lançar novo', document.querySelector('nav'))`);
      await esperar(`!document.getElementById('rotaPendentes').hidden`, 'o chip');
      await rodar(`document.getElementById('rotaPendentes').click()`);
      await esperar(`T.titulo() === 'Pedidos a gerar' && document.querySelectorAll('.rota-a-gerar').length > 0`, 'as rotas');
      await rodar(`T.botao('Voltar', document.getElementById('conteudo'))`);
      await esperar(`T.titulo() === 'Fila de chegada'`, 'voltar à fila');
    });

    await passo('as outras seções abrem', async () => {
      await rodar(`T.botao('Programação', document.querySelector('nav'))`);
      await esperar(`T.titulo() === 'Programação do dia' && !!document.querySelector('.painel-dia table')`, 'a Programação');
      await rodar(`T.botao('Relatório', document.querySelector('nav'))`);
      await esperar(`T.titulo() === 'Relatório do mês' && document.querySelector('main').textContent.includes('Exclusões')`, 'o Relatório');
    });

    await passo('nenhum erro de JavaScript', () => assert.deepStrictEqual(errosDaPagina, []));
    console.log(passos + ' fluxos da tela OK');
    await cdp('Browser.close').catch(() => {});
  } finally {
    if (ws) ws.close();
    previa.kill();
    navegador.kill();
    await dormir(500);
    try { fs.rmSync(perfil, { recursive: true, force: true }); } catch (e) { /* o navegador ainda segurava um arquivo */ }
  }
}

main().catch((e) => { console.error('FALHOU ' + e.message); process.exitCode = 1; });
