import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { RAIZ } from './config.js'
import { todos, um, roda, transacao, textoBusca } from './db.js'
import { hoje, slugify, somaDias } from './html.js'
import { pagina, converte } from './pncp.js'

const TESOURO = 'https://apidatalake.tesouro.gov.br/ords/siconfi/tt/rreo'
const CADPREV = 'https://apicadprev.trabalho.gov.br'
const PNCP = 'https://pncp.gov.br/api/consulta/v1/contratos'
const PRIMEIRO_ANO = 2025 // contratos do PNCP

const lista = JSON.parse(fs.readFileSync(path.join(RAIZ, 'dados-reais/municipios.json'), 'utf8')).municipios
  .map(([ibge, nome, uf, cnpj, populacao]) => ({ ibge, nome, uf, cnpj, populacao, chave: slugify(`${nome} ${uf}`) }))
export const cadastro = (ibge) => lista.find((m) => m.ibge === Number(ibge))
export function procura(q) {
  if (/^\d{7}$/.test(q)) return lista.filter((m) => m.ibge === Number(q))
  if (/^[a-z]{2}$/i.test(q)) return lista.filter((m) => m.uf === q.toUpperCase()).sort((a, b) => b.populacao - a.populacao).slice(0, 25)
  const k = slugify(q), s = lista.filter((m) => m.chave.includes(k))
  return s.sort((a, b) => b.chave.startsWith(k) - a.chave.startsWith(k) || b.populacao - a.populacao).slice(0, 25)
}
export const incluidos = () => todos('SELECT * FROM municipios ORDER BY nome,uf')

/* ---------- Leitura das respostas ---------- */
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const cent = (v) => Math.round(num(v) * 100)
const dia = (d) => d ? String(d).slice(0, 10) : ''
const br = (d) => /^\d{2}\/\d{2}\/\d{4}$/.test(d || '') ? d.split('/').reverse().join('-') : ''
const cnpj14 = (v) => String(v ?? '').replace(/\D/g, '').padStart(14, '0')

export function leCRP(ls) {
  const c = ls.map((x) => ({ numero: x.nr_crp, situacao: x.ds_situacao, emissao: br(x.dt_emissao), validade: br(x.dt_validade) })).filter((x) => x.validade)
  return c.length ? c.sort((a, b) => b.validade.localeCompare(a.validade) || b.emissao.localeCompare(a.emissao))[0] : null
}
export function leCarteira(ls) {
  const ref = (x) => num(x.dt_ano) * 100 + num(x.dt_mes_bimestre), meses = {}
  for (const x of ls) meses[ref(x)] = (meses[ref(x)] || 0) + num(x.vl_total_atual)
  const ult = Math.max(0, ...Object.keys(meses).map(Number))
  if (!ult) return null
  const seg = {}
  for (const x of ls) if (ref(x) === ult) seg[x.no_segmento || 'Não informado'] = (seg[x.no_segmento || 'Não informado'] || 0) + num(x.vl_total_atual)
  const ref6 = (n) => `${Math.floor(n / 100)}-${String(n % 100).padStart(2, '0')}`, ap = new Map()
  for (const x of ls) if (ref(x) === ult) {
    const k = [x.no_segmento, x.no_tipo_ativo, x.id_ativo, x.no_fundo].join('|'), y = ap.get(k) || { segmento: x.no_segmento || 'Não informado', tipo: x.no_tipo_ativo || '', ativo: x.id_ativo || '', nome: x.no_fundo || '', v: 0 }
    y.v += num(x.vl_total_atual); ap.set(k, y)
  }
  return { ref: ref6(ult), serie: Object.keys(meses).map(Number).sort((a, b) => a - b).map((n) => ({ ref: ref6(n), total: cent(meses[n]) })), aplicacoes: [...ap.values()].map(({ v, ...x }) => ({ ...x, valor: cent(v) })).sort((a, b) => b.valor - a.valor), total: cent(meses[ult]), segmentos: Object.entries(seg).map(([nome, v]) => ({ nome, valor: cent(v) })).sort((a, b) => b.valor - a.valor) }
}
export const leAliquotas = (ls) => ls.filter((x) => x.id_vigente === 'VIGENTE').map((x) => ({ plano: x.ds_plano_segregacao, quem: x.no_sujeito_passivo, aliquota: num(x.vl_aliquota), desde: dia(x.dt_inicio_vigencia) }))
  .sort((a, b) => String(a.plano).localeCompare(b.plano) || String(a.quem).localeCompare(b.quem))
export function leRegime(ls) {
  const v = ls.filter((x) => !x.dt_fim), t = v.sort((a, b) => dia(b.dt_inicio).localeCompare(dia(a.dt_inicio)))[0]
  return t ? { regime: t.tp_regime, desde: dia(t.dt_inicio), leis: v.filter((x) => x.tp_regime === t.tp_regime).map((x) => ({ tipo: x.no_tipo_legislacao, numero: x.nr_legislacao, data: dia(x.dt_legislacao), vinculo: x.tp_vinculo_legislacao, ementa: (x.te_ementa || '').replace(/^"|"$/g, '').trim() })).sort((a, b) => b.data.localeCompare(a.data)) } : null
}
export function leOrgaos(ls) {
  const m = new Map()
  for (const x of ls) { const c = cnpj14(x.nr_cnpj_orgao); if (c !== '00000000000000' && !m.has(c)) m.set(c, x.no_orgao || '') }
  return [...m].map(([cnpj, nome]) => ({ cnpj, nome }))
}
/** Extrai do Anexo 4 do RREO as linhas dos dois fundos, sem somar nem estimar nada. */
export function leRREO(itens) {
  if (!itens.length) return null
  const L = [['receitas', 'ReceitaDeContribuicoesDosSeguradosBruta'], ['receitas', 'ReceitaDeContribuicoesPatronal'], ['receitas', 'ReceitaPatrimonialRPPSBruta'], ['receitas', 'OutrasReceitasCorrentesRPPSBrutas'], ['receitas', 'TotalReceitasRPPS'],
    ['despesas', 'DespesasPrevidenciariasExcetoIntraOrcamentariasAposentadorias'], ['despesas', 'DespesasExcetoIntraOrcamentariasPessoalCivilPensoesRPPS'], ['despesas', 'DespesasExcetoIntraOrcamentariasOutrasDepesasRPPS'], ['despesas', 'TotalDasDespesasRPPS'], ['resultado', 'RREO4ResultadoRPPS']]
  const f = (sufixo) => {
    const o = {}
    for (const [grupo, cod] of L) {
      const col = grupo === 'receitas' ? /^RECEITAS REALIZADAS ATÉ O BIMESTRE/ : /^DESPESAS LIQUIDADAS ATÉ O BIMESTRE/
      const x = itens.find((i) => i.cod_conta === cod + sufixo && col.test(i.coluna))
      if (x && x.valor != null) o[cod] = cent(x.valor)
    }
    return Object.keys(o).length ? o : null
  }
  const uma = (cod, col) => { const x = itens.find((i) => i.cod_conta === cod && col.test(i.coluna)); return x && x.valor != null ? cent(x.valor) : null }
  return { ano: itens[0].exercicio, bimestre: itens[0].periodo, capitalizacao: f('Previdenciario'), reparticao: f('Financeiro'),
    aporte: uma('AportesParaAPrevidenciaPlanoFinanceiroInsuficienciaFinanceira', /^APORTES REALIZADOS/), adminReceitas: uma('TotalDasReceitasDaAdministracaoRPPS', /^RECEITAS REALIZADAS/), adminDespesas: uma('TotalDasDespesasDaAdministracaoRPPS', /^DESPESAS LIQUIDADAS/) }
}

/* ---------- Coleta ---------- */
const parte = (ibge, chave, url, dados) => roda('INSERT INTO blocos (ibge,chave,dados,url,consultado,erro) VALUES (?,?,?,?,?,NULL) ON CONFLICT (ibge,chave) DO UPDATE SET dados=excluded.dados,url=excluded.url,consultado=excluded.consultado,erro=NULL', ibge, chave, JSON.stringify(dados), url, new Date().toISOString())
const falha = (ibge, chave, e) => roda('INSERT INTO blocos (ibge,chave,erro) VALUES (?,?,?) ON CONFLICT (ibge,chave) DO UPDATE SET erro=excluded.erro', ibge, chave, String(e.message || e).slice(0, 300))
export const blocos = (ibge) => Object.fromEntries(todos('SELECT * FROM blocos WHERE ibge=?', ibge).map((b) => [b.chave, { ...b, dados: b.dados ? JSON.parse(b.dados) : null }]))

async function cadprev(rota, filtro, { busca, pausa }) {
  const url = `${CADPREV}/${rota}?${new URLSearchParams(filtro)}`, tudo = []
  for (let offset = 0; ; offset += 5000) {
    const j = await pagina(offset ? `${url}&offset=${offset}` : url, busca, pausa, 3)
    if (!Array.isArray(j.data)) throw new Error('CADPREV respondeu em formato inesperado')
    tudo.push(...j.data)
    if (j.data.length < 5000) return { url, ls: tudo }
  }
}

// O Tesouro pede no máximo 1 consulta por segundo: todas passam por aqui, uma de cada vez.
let vez = Promise.resolve()
const noTesouro = (fn, pausa) => { const r = vez.then(fn); vez = r.catch(() => {}).then(() => new Promise((ok) => setTimeout(ok, Math.min(pausa, 1100)))); return r }

function cronometro(ibge, fonte, item) {
  const t = Date.now()
  return (registros, e) => roda('INSERT INTO execucoes (ibge,fonte,item,inicio,duracao,registros,erro) VALUES (?,?,?,?,?,?,?)', ibge, fonte, item, new Date(t).toISOString(), Date.now() - t, registros, e ? String(e.message || e).slice(0, 200) : null)
}

async function coletaBasica(m, op) {
  const ano = Number(hoje().slice(0, 4)), f = { nr_cnpj_entidade: m.cnpj }, erros = []
  const tenta = async (chave, fn) => {
    const fim = cronometro(m.ibge, chave === 'rreo' ? 'SICONFI' : 'CADPREV', chave)
    try { const [url, d] = await fn(); parte(m.ibge, chave, url, d); fim(Array.isArray(d) ? d.length : d?.periodos ? d.periodos.length : d ? 1 : 0) } catch (e) { falha(m.ibge, chave, e); fim(null, e); erros.push(`${chave}: ${e.message}`) }
  }
  const doAno = async (rota) => { let r; for (const a of [ano, ano - 1]) { r = await cadprev(rota, { ...f, dt_ano: a }, op); if (r.ls.length) break } return r }
  await tenta('crp', async () => { const r = await cadprev('RPPS_CRP', f, op); return [r.url, leCRP(r.ls)] })
  await tenta('regime', async () => { const r = await cadprev('RPPS_REGIME_PREVIDENCIARIO', f, op); return [r.url, leRegime(r.ls)] })
  await tenta('aliquotas', async () => { const r = await cadprev('RPPS_ALIQUOTA', f, op); return [r.url, leAliquotas(r.ls)] })
  await tenta('carteira', async () => { const r = { url: '', ls: [] }
    for (const a of [ano, ano - 1, ano - 2]) { const x = await cadprev('DAIR_CARTEIRA', { ...f, dt_ano: a }, op); r.ls.push(...x.ls); if (!r.url && x.ls.length) r.url = x.url; r.vazio ||= x.url }
    r.url ||= r.vazio
    const d = leCarteira(r.ls); return [d ? `${r.url}&dt_mes_bimestre=${Number(d.ref.slice(5))}` : r.url, d] })
  await tenta('orgaos', async () => { const r = await doAno('DIPR'); return [r.url, leOrgaos(r.ls)] })
  await tenta('rreo', async () => {
    const pega = async (a, p) => {
      const url = `${TESOURO}?${new URLSearchParams({ an_exercicio: a, nr_periodo: p, co_tipo_demonstrativo: 'RREO', no_anexo: 'RREO-Anexo 04', co_esfera: 'M', id_ente: m.ibge })}`
      const j = await noTesouro(() => pagina(url, op.busca, op.pausa, 3), op.pausa)
      if (!Array.isArray(j.items)) throw new Error('Tesouro respondeu em formato inesperado')
      const d = leRREO(j.items)
      return d && { ...d, url }
    }
    // Guarda o que já foi lido e só refaz tudo uma vez por mês, para pegar retificações.
    const velho = blocos(m.ibge).rreo?.dados, novo = !(velho?.revisado > somaDias(hoje(), -30)), tem = new Map((novo ? [] : velho.periodos).map((x) => [`${x.ano}-${x.bimestre}`, x]))
    const guarda = async (a, p) => { const d = await pega(a, p); if (d) tem.set(`${a}-${p}`, d); return d }
    let ult = 0
    for (let p = 6; p >= 1 && !ult; p--) if (p * 2 <= Number(hoje().slice(5, 7)) && await guarda(ano, p)) ult = p
    const quer = []
    for (let p = ult - 1; p >= 1; p--) quer.push([ano, p])
    for (let p = 6; p >= 1; p--) quer.push([ano - 1, p])
    for (let a = ano - 2; a >= ano - 5; a--) { quer.push([a, 6]); if (ult && ult < 6) quer.push([a, ult]) }
    for (const [a, p] of quer) if (!tem.has(`${a}-${p}`)) await guarda(a, p)
    const periodos = [...tem.values()].sort((x, y) => y.ano - x.ano || y.bimestre - x.bimestre)
    return [periodos[0]?.url || TESOURO, { revisado: novo ? hoje() : velho.revisado, periodos }]
  })
  return erros
}

const ultimoDia = (a, m) => new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)
const mm = (n) => String(n).padStart(2, '0')
/** Busca um período; se o PNCP falhar, divide em trimestres e depois em meses. */
async function contratosDe(cnpj, de, ate, op) {
  const regs = new Map()
  try {
    for (let p = 1, total = 1; p <= total; p++) {
      const j = await pagina(`${PNCP}?${new URLSearchParams({ dataInicial: de.replaceAll('-', ''), dataFinal: ate.replaceAll('-', ''), cnpjOrgao: cnpj, pagina: p, tamanhoPagina: 100 })}`, op.busca, op.pausa, 2)
      total = j.totalPaginas || 0
      for (const x of j.data || []) { const c = converte(x); if (c) regs.set(c.controle, c) }
    }
    return regs
  } catch (e) {
    const a = Number(de.slice(0, 4)), i = Number(de.slice(5, 7)), f = Number(ate.slice(5, 7)), n = f - i + 1
    if (n <= 1) throw e
    const passo = n > 3 ? 3 : 1
    for (let k = i; k <= f; k += passo) { const fim = ultimoDia(a, k + passo - 1); for (const [c, v] of await contratosDe(cnpj, `${a}-${mm(k)}-01`, fim < ate ? fim : ate, op)) regs.set(c, v) }
    return regs
  }
}
const PREV = /PREVID|PREV\b/i
async function coletaContratos(m, op) {
  const d = hoje(), ano = Number(d.slice(0, 4)), erros = [], orgaos = new Map([[m.cnpj, `Município de ${m.nome}`]])
  for (const o of blocos(m.ibge).orgaos?.dados || []) if (!orgaos.has(o.cnpj)) orgaos.set(o.cnpj, o.nome)
  const fila = []
  for (let a = ano; a >= PRIMEIRO_ANO; a--) for (const [de, fim] of [[`${a}-07-01`, `${a}-12-31`], [`${a}-01-01`, `${a}-06-30`]]) if (de <= d) for (const [cnpj, nome] of orgaos) {
    const l = um('SELECT * FROM lotes_pncp WHERE cnpj=? AND de=?', cnpj, de)
    // Período já encerrado e consultado: confere de novo só uma vez por mês.
    if (l?.consultado && !l.erro && fim < somaDias(d, -45) && l.consultado.slice(0, 10) > somaDias(d, -30)) continue
    fila.push({ cnpj, nome, de, ate: fim < d ? fim : d, prev: PREV.test(nome) })
  }
  fila.sort((a, b) => b.prev - a.prev) // o órgão de previdência vem primeiro
  const trabalha = async () => {
    for (let x; (x = fila.shift());) {
      const fim = cronometro(m.ibge, 'PNCP', `${x.cnpj} ${x.de}`)
      try {
        const regs = await contratosDe(x.cnpj, x.de, x.ate, op)
        transacao(() => {
          for (const c of regs.values()) {
            const v = { ...c, previdencia: x.prev || PREV.test(c.unidade) || PREV.test(c.orgao) ? 1 : 0, busca: textoBusca(c) }, k = Object.keys(v)
            roda(`INSERT INTO contratos_reais (ibge,${k.join(',')}) VALUES (?${',?'.repeat(k.length)}) ON CONFLICT (controle) DO UPDATE SET ${k.map((y) => `${y}=excluded.${y}`).join(',')}`, m.ibge, ...Object.values(v))
          }
          if (regs.size) for (const { id, controle } of todos("SELECT id,controle FROM contratos_reais WHERE substr(controle,1,14)=? AND publicado BETWEEN ? AND ?", x.cnpj, x.de, x.ate)) if (!regs.has(controle)) roda('DELETE FROM contratos_reais WHERE id=?', id)
          roda('INSERT INTO lotes_pncp (ibge,cnpj,de,ate,consultado,erro) VALUES (?,?,?,?,?,NULL) ON CONFLICT (cnpj,de) DO UPDATE SET ate=excluded.ate,consultado=excluded.consultado,erro=NULL', m.ibge, x.cnpj, x.de, x.ate, new Date().toISOString())
        })
        fim(regs.size)
      } catch (e) {
        fim(null, e); erros.push(`${x.cnpj} ${x.de}: ${e.message}`)
        roda('INSERT INTO lotes_pncp (ibge,cnpj,de,ate,erro) VALUES (?,?,?,?,?) ON CONFLICT (cnpj,de) DO UPDATE SET erro=excluded.erro', m.ibge, x.cnpj, x.de, x.ate, String(e.message).slice(0, 300))
      }
    }
  }
  await Promise.all([trabalha(), trabalha(), trabalha()])
  return erros
}

const OP = { busca: fetch, pausa: 1500 }
export async function coleta(ibge, op = OP, { basica = true } = {}) {
  const m = um('SELECT * FROM municipios WHERE ibge=?', ibge)
  if (!m) return []
  const erros = [...basica ? await coletaBasica(m, op) : [], ...await coletaContratos(m, op)]
  roda('DELETE FROM execucoes WHERE inicio<?', new Date(Date.now() - 30 * 864e5).toISOString())
  roda('UPDATE municipios SET concluido=? WHERE ibge=?', new Date().toISOString(), ibge)
  console.log(`${m.nome}/${m.uf}: ${um('SELECT count(*) n FROM contratos_reais WHERE ibge=?', ibge).n} contratos${erros.length ? `, ${erros.length} falhas: ${erros.slice(0, 3).join('; ')}` : ''}`)
  return erros
}

/* Uma coleta por vez, para não sobrecarregar as fontes. Quem é visitado passa na frente. */
const fila = [], buscando = new Set()
let ocupado = false
export const emColeta = (ibge) => buscando.has(Number(ibge)) || fila.some((x) => x.ibge === Number(ibge))
async function trabalhaFila() {
  if (ocupado) return
  ocupado = true
  for (let x; (x = fila.shift());) {
    buscando.add(x.ibge)
    let erros
    try { erros = await coleta(x.ibge, x.op, x.extra) } catch (e) { console.error(e); erros = [String(e)] }
    buscando.delete(x.ibge); x.pronto(erros)
  }
  ocupado = false
}
export function enfileira(ibge, { op, extra, frente = false } = {}) {
  let x = fila.find((y) => y.ibge === ibge)
  if (x) { if (frente) { fila.splice(fila.indexOf(x), 1); fila.unshift(x) } return x.promessa }
  x = { ibge, op, extra }
  x.promessa = new Promise((ok) => { x.pronto = ok })
  fila[frente ? 'unshift' : 'push'](x)
  trabalhaFila()
  return x.promessa
}
export function inclui(ibge, { coletar = true, op } = {}) {
  const m = cadastro(ibge)
  if (!m) return null
  const novo = roda('INSERT OR IGNORE INTO municipios (ibge,nome,uf,cnpj,populacao,incluido) VALUES (?,?,?,?,?,?)', m.ibge, m.nome, m.uf, m.cnpj, m.populacao, new Date().toISOString()).changes
  if (novo && coletar) {
    // Os dados principais entram na hora, sem esperar a fila; os contratos, que demoram, vão para a fila.
    buscando.add(m.ibge)
    coletaBasica(um('SELECT * FROM municipios WHERE ibge=?', m.ibge), op || OP).catch((e) => console.error(e)).finally(() => { buscando.delete(m.ibge); enfileira(m.ibge, { op, extra: { basica: false }, frente: true }) })
  }
  return m
}
const VALIDADE = 6 * 3600e3
const velho = (m) => !m.concluido || Date.now() - Date.parse(m.concluido) > VALIDADE
/** Quem abre a página de um município com dados de mais de 6 horas adianta a atualização dele. */
export function visitado(m) { if (fila.length && velho(m) && !buscando.has(m.ibge) && fila[0].ibge !== m.ibge && fila.some((x) => x.ibge === m.ibge)) enfileira(m.ibge, { frente: true }) }
export async function atualizaMunicipios() {
  const r = await Promise.all(incluidos().filter(velho).sort((a, b) => (a.concluido || '').localeCompare(b.concluido || '') || b.populacao - a.populacao).map((m) => enfileira(m.ibge)))
  return r.some((e) => e?.length)
}
const R = JSON.parse(fs.readFileSync(path.join(RAIZ, 'dados-reais/regioes.json'), 'utf8'))
export const regioes = R.regioes, fonteRegioes = { url: R.fonte, consultado: R.consultado }

/* ---------- Cópia inicial ---------- */
const COPIA = path.join(RAIZ, 'dados-reais/inicial.json.gz')
const TAB = ['municipios', 'blocos', 'contratos_reais', 'lotes_pncp']
export function carregaCopia() {
  if (um('SELECT 1 x FROM municipios') || !fs.existsSync(COPIA)) return
  const c = JSON.parse(zlib.gunzipSync(fs.readFileSync(COPIA)))
  transacao(() => { for (const t of TAB) for (const l of c[t]) { if (t === 'contratos_reais') l.busca = textoBusca(l); roda(`INSERT INTO ${t} (${Object.keys(l).join(',')}) VALUES (${Object.keys(l).map(() => '?').join(',')})`, ...Object.values(l)) } })
}
export function gravaCopia() {
  const c = Object.fromEntries(TAB.map((t) => [t, todos(`SELECT * FROM ${t}`)  .map(({ id, busca, ...x }) => x)]))
  fs.writeFileSync(COPIA, zlib.gzipSync(JSON.stringify(c), { level: 9 }))
}

/** Só os dados principais, sem os contratos. Usado para refazer a cópia inicial. */
export const basicos = (ibge) => coletaBasica(um('SELECT * FROM municipios WHERE ibge=?', ibge), OP)
