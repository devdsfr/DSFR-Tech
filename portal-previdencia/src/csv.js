const cel = (v) => {
  let s = v == null ? '' : String(v)
  // Impede que o Excel execute texto como fórmula.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s
  return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}
export const geraCSV = (cab, linhas) => '\ufeff' + [cab, ...linhas].map((l) => l.map(cel).join(';')).join('\r\n') + '\r\n'

export function leCSV(txt) {
  txt = txt.replace(/^\ufeff/, '')
  const sep = (txt.split('\n')[0].match(/;/g) || []).length ? ';' : ','
  const linhas = []; let l = [], c = '', asp = false
  for (let i = 0; i < txt.length; i++) {
    const x = txt[i]
    if (asp) { if (x === '"') { if (txt[i + 1] === '"') { c += '"'; i++ } else asp = false } else c += x }
    else if (x === '"') asp = true
    else if (x === sep) { l.push(c); c = '' }
    else if (x === '\n') { l.push(c.replace(/\r$/, '')); linhas.push(l); l = []; c = '' }
    else c += x
  }
  if (c || l.length) { l.push(c); linhas.push(l) }
  return linhas.map((r) => r.map((v) => v.trim())).filter((r) => r.some(Boolean))
}
