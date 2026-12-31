import { html, bruto } from './html.js'
import { curto } from './calculo.js'

// Gráficos em SVG gerados no servidor. Toda página que usa um deles mostra também a tabela com os valores exatos.
const n1 = (v) => Number(v.toFixed(1))
function escala(min, max) {
  if (max === min) max = min + 1
  const p = 10 ** Math.floor(Math.log10((max - min) / 4)), r = (max - min) / 4 / p, passo = (r > 5 ? 10 : r > 2 ? 5 : r > 1 ? 2 : 1) * p
  const de = Math.floor(min / passo) * passo, ate = Math.ceil(max / passo) * passo, t = []
  for (let v = de; v <= ate + passo / 2; v += passo) t.push(Math.round(v))
  return { de, ate, t }
}
const L = 560, A = 270, E = 76, B = 30, C = 12
const moldura = (titulo, corpo, alt = A) => html`<svg class="grafico" viewBox="0 0 ${L} ${alt}" role="img" aria-label="${titulo}">${corpo}</svg>`
const eixo = (s, y) => s.t.map((v) => html`<line class="grade${v === 0 ? ' zero' : ''}" x1="${E}" x2="${L}" y1="${n1(y(v))}" y2="${n1(y(v))}"/><text class="eixo" x="${E - 8}" y="${n1(y(v) + 4)}" text-anchor="end">${v === 0 ? '0' : curto(v)}</text>`)
/** Barra com a ponta de dados arredondada e a base reta. */
const coluna = (x, y0, y1, w, c, dica) => {
  const h = Math.abs(y1 - y0), r = Math.min(4, h, w / 2), s = y1 < y0 ? 1 : -1
  return html`<path class="${c}" data-dica="${dica}" d="M${n1(x)} ${n1(y0)}V${n1(y1 + s * r)}Q${n1(x)} ${n1(y1)} ${n1(x + r)} ${n1(y1)}H${n1(x + w - r)}Q${n1(x + w)} ${n1(y1)} ${n1(x + w)} ${n1(y1 + s * r)}V${n1(y0)}Z"/>`
}
/** itens: [{ rotulo, valores: [{ classe, nome, valor }] }] */
export function colunas(titulo, itens) {
  const vs = itens.flatMap((i) => i.valores.map((v) => v.valor)).filter((v) => v != null); if (!vs.length) return ''
  const s = escala(Math.min(0, ...vs), Math.max(0, ...vs)), y = (v) => C + (s.ate - v) / (s.ate - s.de) * (A - B - C), g = (L - E) / itens.length
  return moldura(titulo, html`${eixo(s, y)}${itens.map((it, i) => {
    const q = it.valores.length, w = Math.min(26, (g * 0.7 - 2 * (q - 1)) / q), x0 = E + g * i + (g - (w * q + 2 * (q - 1))) / 2
    return html`${it.valores.map((v, j) => v.valor == null ? '' : coluna(x0 + j * (w + 2), y(0), y(v.valor), w, v.classe || (v.valor < 0 ? 'neg' : 'pos'), `${it.rotulo}, ${v.nome}: ${curto(v.valor)}`))}<text class="eixo" x="${n1(E + g * (i + 0.5))}" y="${A - 8}" text-anchor="middle">${it.rotulo}</text>`
  })}`)
}
/** pontos: [{ rotulo, valor }] em ordem de tempo. */
export function linha(titulo, pontos) {
  if (pontos.length < 2) return ''
  const vs = pontos.map((p) => p.valor), s = escala(Math.min(0, ...vs), Math.max(...vs)), y = (v) => C + (s.ate - v) / (s.ate - s.de) * (A - B - C), x = (i) => E + 10 + i * (L - E - 24) / (pontos.length - 1)
  const cada = Math.ceil(pontos.length / 6), w = (L - E) / pontos.length
  return moldura(titulo, html`${eixo(s, y)}<polyline class="linha" points="${pontos.map((p, i) => `${n1(x(i))},${n1(y(p.valor))}`).join(' ')}"/>${pontos.map((p, i) => html`${(pontos.length - 1 - i) % cada === 0 ? html`<text class="eixo" x="${n1(x(i))}" y="${A - 8}" text-anchor="${i === pontos.length - 1 ? 'end' : 'middle'}">${p.rotulo}</text>` : ''}<g class="ponto" data-dica="${p.rotulo}: ${curto(p.valor)}"><rect x="${n1(x(i) - w / 2)}" y="${C}" width="${n1(w)}" height="${A - B - C}"/><circle cx="${n1(x(i))}" cy="${n1(y(p.valor))}" r="${i === pontos.length - 1 ? 5 : 4}"/></g>`)}`)
}
/** Barras horizontais em uma cor só, com nome e valor escritos. itens: [{ nome, valor, nota }] */
export function barras(itens, classe = 'pos') {
  const max = Math.max(1, ...itens.map((i) => Math.abs(i.valor || 0)))
  return html`<ul class="barras">${itens.map((i) => html`<li><span class="rot">${i.link ? html`<a href="${i.link}">${i.nome}</a>` : i.nome}</span><span class="val">${i.valor == null ? 'Não informado' : curto(i.valor)}${i.nota ? html` <small>${i.nota}</small>` : ''}</span><svg viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect class="trilho" width="100" height="4"/><rect class="${i.valor < 0 ? 'neg' : classe}" width="${n1(Math.abs(i.valor || 0) / max * 100)}" height="4"/></svg></li>`)}</ul>`
}
export const legenda = (l) => html`<p class="legenda2">${l.map(([c, n]) => html`<span><svg viewBox="0 0 10 10" aria-hidden="true"><rect class="${c}" width="10" height="10" rx="2"/></svg>${n}</span>`)}</p>`
export const tabela = (rotulo, corpo) => html`<details class="tabela"><summary>${rotulo}</summary>${corpo}</details>`
export { bruto }
