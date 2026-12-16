/**
 * Ponto de entrada do Web App. Toda função pública passa por `api_`: erros viram mensagem objetiva para a tela
 * e ficam registrados (LOG_APP + Stackdriver) com um código para localizar.
 */

/** Nenhuma planilha é lida aqui, para a tela aparecer logo: cadastro e manifestos vêm depois, em segundo plano. */
function doGet() {
  var pagina = HtmlService.createTemplateFromFile('LancarFrete');
  var json = function (v) { return JSON.stringify(v).replace(/</g, '\\u003c'); };
  pagina.regras = '(' + criarRegrasLancamento_.toString() + ')(' + json(configRegrasLancamento_()) + ')';
  pagina.sessao = json({ conta: usuario_(), versao: CONFIG.VERSAO, nomeApp: CONFIG.NOME_APP, urlApp: '', provisorio: CONFIG.LANCAMENTO.MOTORISTA_PROVISORIO, nomeFrota: CONFIG.LANCAMENTO.NOME_FROTA, relatorio: podeVerRelatorio_(usuario_()), programacao: CONFIG.PROGRAMACAO, viagens: CONFIG.VIAGENS.NA_TELA, viagensEdicao: CONFIG.VIAGENS.EDICAO, viagensEditor: viagensPodeEditar_(usuario_()) });
  return pagina.evaluate()
    .setTitle('Produção')
    .setFaviconUrl(CONFIG.ICONE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

function incluir_(arquivo) {
  return HtmlService.createHtmlOutputFromFile(arquivo).getContent();
}

/**
 * Uma parte do JavaScript da tela. O arquivo traz <script> em volta, como o HtmlService pede; aqui sai só o conteúdo,
 * para as partes ficarem dentro do mesmo bloco e dividirem as mesmas variáveis.
 */
function incluirScript_(arquivo) {
  return incluir_(arquivo).replace(/^\s*<script>\r?\n/, '').replace(/\r?\n<\/script>\s*$/, '');
}

function usuario_() {
  try { return Session.getActiveUser().getEmail() || ''; } catch (e) { return ''; }
}

function agoraTexto_(formato) {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), formato || 'dd/MM/yyyy HH:mm:ss');
}

/**
 * Funções de manutenção não têm "_" para aparecerem no editor, e por isso a tela também consegue chamá-las.
 * Só passa quando quem chama é a conta que está executando (o editor, um gatilho ou o dono pelo Web App).
 */
function exigirDono_() {
  var quem = usuario_();
  if (!quem || quem !== Session.getEffectiveUser().getEmail()) throw new Error('Esta função é de manutenção: rode pelo editor do Apps Script.');
}

function api_(nome, fn) {
  try {
    return fn();
  } catch (e) {
    var codigo = Utilities.getUuid().slice(0, 8);
    console.error('[' + codigo + '] ' + nome + ': ' + (e && e.stack || e));
    registrarLog_('ERRO ' + nome, usuario_(), '[' + codigo + '] ' + (e && e.message || e) + ' (versão ' + CONFIG.VERSAO + ')');
    throw new Error((e && e.message ? e.message : String(e)) + ' (código ' + codigo + ')');
  }
}
