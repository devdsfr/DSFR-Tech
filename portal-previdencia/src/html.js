class Bruto { constructor(s) { this.s = s } toString() { return this.s } }
export const bruto = (s) => new Bruto(s)
export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const val = (v) => v == null || v === false || v === true ? '' : v instanceof Bruto ? v.s : Array.isArray(v) ? v.map(val).join('') : esc(v)

/** Template com escape automático: tudo que é interpolado é tratado como texto. */
export const html = (p, ...v) => new Bruto(p.reduce((a, s, i) => a + s + (i < v.length ? val(v[i]) : ''), ''))

const linkSeguro = (u) => /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(u)

/** Markdown reduzido: títulos, listas, tabelas, negrito, itálico e links. HTML digitado vira texto. */
export function markdown(txt, base = '') {
  const linha = (s) => esc(s)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => linkSeguro(u.replace(/&amp;/g, '&')) ? `<a href="${u.startsWith('/') ? base + u : u}">${t}</a>` : t)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>')
  const blocos = String(txt || '').replace(/\r/g, '').split(/\n{2,}/)
  return bruto(blocos.map((b) => {
    const ls = b.split('\n').filter((l) => l.trim())
    if (!ls.length) return ''
    let m
    if (ls.length === 1 && (m = ls[0].match(/^(#{2,3}) (.+)/))) return `<h${m[1].length}>${linha(m[2])}</h${m[1].length}>`
    if (ls.every((l) => /^[-*] /.test(l))) return `<ul>${ls.map((l) => `<li>${linha(l.slice(2))}</li>`).join('')}</ul>`
    if (ls.every((l) => /^\d+\. /.test(l))) return `<ol>${ls.map((l) => `<li>${linha(l.replace(/^\d+\. /, ''))}</li>`).join('')}</ol>`
    if (ls.length > 1 && ls.every((l) => l.startsWith('|'))) {
      const cel = (l) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
      const [c, ...r] = ls.filter((l) => !/^[|\s:-]+$/.test(l))
      return `<div class="rola"><table><thead><tr>${cel(c).map((x) => `<th>${linha(x)}</th>`).join('')}</tr></thead><tbody>${r.map((l) => `<tr>${cel(l).map((x) => `<td>${linha(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
    }
    // Título ou lista colados em um parágrafo: separa em blocos próprios.
    if (ls.length > 1 && /^#{2,3} /.test(ls[0])) return markdown(ls[0] + '\n\n' + ls.slice(1).join('\n'), base).s
    const i = ls.findIndex((l) => /^([-*]|\d+\.) /.test(l))
    if (i > 0) return markdown(ls.slice(0, i).join('\n') + '\n\n' + ls.slice(i).join('\n'), base).s
    return `<p>${ls.map(linha).join('<br>')}</p>`
  }).join('\n'))
}

const nf = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const reais = (c) => nf.format((c || 0) / 100)
export const numeroBR = (c) => (c / 100).toFixed(2).replace('.', ',')
export function centavos(t) {
  let s = String(t ?? '').replace(/R\$|\s/g, '')
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null
  const n = Math.round(Number(s) * 100)
  return Number.isSafeInteger(n) ? n : null
}
export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
export const dataBR = (d) => d ? d.slice(0, 10).split('-').reverse().join('/') : ''
export const dataExtenso = (d) => { const [a, m, dia] = d.split('-').map(Number); return `${dia === 1 ? '1º' : dia} de ${MESES[m - 1]} de ${a}` }
export const mesExtenso = (d) => { const [a, m] = d.split('-').map(Number); return `${MESES[m - 1]} de ${a}` }
export const semana = (d) => new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'))
export const dataValida = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d
export const somaDias = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
export function somaMeses(d, n) {
  const [a, m, dia] = d.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m - 1 + n + 1, 0))
  const fimDeMes = dia === new Date(Date.UTC(a, m, 0)).getUTCDate()
  ultimo.setUTCDate(fimDeMes ? ultimo.getUTCDate() : Math.min(dia, ultimo.getUTCDate()))
  return ultimo.toISOString().slice(0, 10)
}
export const slugify = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'item'
/** Texto para busca: sem acento e em minúsculas. */
export const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export const tamanho = (b) => b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'

const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] }
export const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
export const corValida = (c) => /^#[0-9a-f]{6}$/i.test(c)
/** Escurece a cor do fundo até ficar legível sobre branco (7:1, nível AAA). */
export function legivel(h) {
  while (contraste(h, '#ffffff') < 7) h = '#' + [1, 3, 5].map((i) => Math.floor(parseInt(h.slice(i, i + 2), 16) * 0.92).toString(16).padStart(2, '0')).join('')
  return h
}

/** Links para outros sites e para arquivos abrem em nova guia; a navegação interna continua na mesma. */
export const novaGuia = (pagina) => bruto(String(pagina).replace(/<a ([^>]*?)href="(https?:\/\/[^"]*|(?:\/[\w-]+)?\/arquivo\/\d+)"([^>]*)>([\s\S]*?)<\/a>/g,
  (_, antes, url, depois, texto) => `<a ${antes}href="${url}"${depois.replace(/ (rel|target)="[^"]*"/g, '')} target="_blank" rel="noopener noreferrer">${texto}<span class="oculto"> (abre em nova guia)</span></a>`))
