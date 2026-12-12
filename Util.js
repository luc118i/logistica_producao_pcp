/**
 * Funções puras (sem acesso a planilha) — usadas pelo servidor e pelos testes locais.
 */

/** Maiúsculas, sem acento, só letras/dígitos separados por espaço. */
function normalizar(s) {
  return String(s == null ? '' : s)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
}

/** Chave para comparar cabeçalhos: "% lotação" = "% Lotacao " = "lotação". */
function chaveCabecalho(s) {
  return normalizar(s).replace(/ /g, '');
}

function somenteDigitos(s) {
  return String(s == null ? '' : s).replace(/\D/g, '');
}

/** "1.234,56" | "1234.56" | 1234.56 → 1234.56 ; vazio/ inválido → null */
function numeroBR(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  var s = String(v == null ? '' : v).trim();
  if (!s) return null;
  if (/,/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

/**
 * Número inteiro de identificação (manifesto, pedido). Além de 175259, aceita o texto "175.259" (ponto de milhar, como a planilha
 * mostra): em numeroBR isso viraria 175,259 e o manifesto seria descartado por não ser inteiro. Vazio ou inválido → null.
 */
function inteiroBR(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  var s = String(v == null ? '' : v).trim();
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ''));
  return numeroBR(s);
}

function arredondar2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** Texto livre seguro para a célula: limita tamanho e impede que vire fórmula. */
function textoSeguro(v, limite) {
  var s = String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/ /g, ' ').trim();
  if (limite && s.length > limite) s = s.slice(0, limite);
  if (/^[=+@]/.test(s) || /^-[^\s\d]/.test(s)) s = "'" + s;
  return s;
}

/** Placa só com letras e dígitos, para comparar: " jhd-6019 " = "JHD 6019" = "JHD6019". */
function placaChave(s) {
  return String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Lista de valores de uma célula com vários ("4E35/9H16", "11.177 / 2.030"). */
function listaDeCelula(s, chave) {
  return String(s == null ? '' : s).split(/[\/;,|\n]/).map(function (p) { return chave(p); })
    .filter(function (p, i, a) { return p && a.indexOf(p) === i; });
}

function doisDigitos(n) { return (n < 10 ? '0' : '') + n; }

/**
 * Data/hora do Santri → { iso: 'yyyy-MM-dd', texto: 'dd/MM/yyyy HH:mm:ss' }.
 * Aceita "07/11/2026 09:44:06", "07/11/2026", "2026-11-07T09:44:06" e o número de série do Excel.
 * Vazio → null. Inválida → { invalida: true }.
 */
function dataHoraBR(v) {
  var s = String(v == null ? '' : v).trim();
  if (!s) return null;
  var a, m, d, hh = 0, mi = 0, ss = 0;
  var br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  var iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
  if (br) { d = +br[1]; m = +br[2]; a = +br[3]; hh = +(br[4] || 0); mi = +(br[5] || 0); ss = +(br[6] || 0); }
  else if (iso) { a = +iso[1]; m = +iso[2]; d = +iso[3]; hh = +(iso[4] || 0); mi = +(iso[5] || 0); ss = +(iso[6] || 0); }
  else if (/^\d{5}(\.\d+)?$/.test(s) && Number(s) > 20000 && Number(s) < 80000) {
    // Número de série do Excel: dias desde 30/12/1899.
    var ms = Math.round(Number(s) * 86400) * 1000;
    var dt = new Date(Date.UTC(1899, 11, 30) + ms);
    a = dt.getUTCFullYear(); m = dt.getUTCMonth() + 1; d = dt.getUTCDate(); hh = dt.getUTCHours(); mi = dt.getUTCMinutes(); ss = dt.getUTCSeconds();
  } else return { invalida: true };
  var t = new Date(Date.UTC(a, m - 1, d));
  if (t.getUTCFullYear() !== a || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d || hh > 23 || mi > 59 || ss > 59 || a < 2000 || a > 2100) return { invalida: true };
  return {
    iso: a + '-' + doisDigitos(m) + '-' + doisDigitos(d),
    texto: doisDigitos(d) + '/' + doisDigitos(m) + '/' + a + ' ' + doisDigitos(hh) + ':' + doisDigitos(mi) + ':' + doisDigitos(ss)
  };
}

function isoValida(s) {
  var r = /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? dataHoraBR(s) : null;
  return !!(r && !r.invalida);
}

function utcDeIso_(iso) {
  var p = String(iso).split('-');
  return Date.UTC(+p[0], +p[1] - 1, +p[2]);
}

function isoDeUtc_(ms) {
  var d = new Date(ms);
  return d.getUTCFullYear() + '-' + doisDigitos(d.getUTCMonth() + 1) + '-' + doisDigitos(d.getUTCDate());
}

/** "2026-11-07" + 2 → "2026-11-09". */
function somarDias(iso, n) {
  return isoDeUtc_(utcDeIso_(iso) + n * 86400000);
}

function diasEntre(a, b) {
  return Math.round((utcDeIso_(b) - utcDeIso_(a)) / 86400000);
}

/** Segunda-feira da semana (segunda a domingo) em que a data cai. */
function segundaDaSemana(iso) {
  var dia = new Date(utcDeIso_(iso)).getUTCDay(); // 0 = domingo
  return somarDias(iso, dia === 0 ? -6 : 1 - dia);
}

function isoParaBR(iso) {
  var p = String(iso || '').split('-');
  return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '';
}

/**
 * Mapeia campos → número da coluna (1-based) a partir da linha de cabeçalhos.
 * Casamento exato (sem espaços nas pontas) tem prioridade; depois o normalizado.
 */
function mapearCabecalhos(cabecalhos, colunasDesejadas) {
  var mapa = {}, faltando = [];
  Object.keys(colunasDesejadas).forEach(function (campo) {
    var alvo = colunasDesejadas[campo];
    var idx = cabecalhos.findIndex(function (h) { return String(h).trim() === alvo; });
    if (idx < 0) {
      var k = chaveCabecalho(alvo);
      idx = cabecalhos.findIndex(function (h) { return chaveCabecalho(h) === k; });
    }
    if (idx < 0) faltando.push(alvo); else mapa[campo] = idx + 1;
  });
  return { mapa: mapa, faltando: faltando };
}

/** { id: titulo } de uma lista de campos. */
function titulosDe(campos) {
  var o = {};
  campos.forEach(function (c) { o[c.id] = c.titulo; });
  return o;
}
