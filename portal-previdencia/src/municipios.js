import fs from 'node:fs'
import path from 'node:path'
import { RAIZ } from './config.js'
import { todos, um, roda, transacao } from './db.js'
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
  return { ref: `${Math.floor(ult / 100)}-${String(ult % 100).padStart(2, '0')}`, total: cent(meses[ult]), segmentos: Object.entries(seg).map(([nome, v]) => ({ nome, valor: cent(v) })).sort((a, b) => b.valor - a.valor) }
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
  return { ano: itens[0].exercicio, bimestre: itens[0].periodo, capitalizacao: f('Previdenciario'), reparticao: f('Financeiro') }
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

async function coletaBasica(m, op) {
  const ano = Number(hoje().slice(0, 4)), f = { nr_cnpj_entidade: m.cnpj }, erros = []
  const tenta = async (chave, fn) => { try { const [url, d] = await fn(); parte(m.ibge, chave, url, d) } catch (e) { falha(m.ibge, chave, e); erros.push(`${chave}: ${e.message}`) } }
  const doAno = async (rota) => { let r; for (const a of [ano, ano - 1]) { r = await cadprev(rota, { ...f, dt_ano: a }, op); if (r.ls.length) break } return r }
  await tenta('crp', async () => { const r = await cadprev('RPPS_CRP', f, op); return [r.url, leCRP(r.ls)] })
  await tenta('regime', async () => { const r = await cadprev('RPPS_REGIME_PREVIDENCIARIO', f, op); return [r.url, leRegime(r.ls)] })
  await tenta('aliquotas', async () => { const r = await cadprev('RPPS_ALIQUOTA', f, op); return [r.url, leAliquotas(r.ls)] })
  await tenta('carteira', async () => { const r = await doAno('DAIR_CARTEIRA'), d = leCarteira(r.ls); return [d ? `${r.url}&dt_mes_bimestre=${Number(d.ref.slice(5))}` : r.url, d] })
  await tenta('orgaos', async () => { const r = await doAno('DIPR'); return [r.url, leOrgaos(r.ls)] })
  await tenta('rreo', async () => {
    const pega = async (a, p) => {
      const url = `${TESOURO}?${new URLSearchParams({ an_exercicio: a, nr_periodo: p, co_tipo_demonstrativo: 'RREO', no_anexo: 'RREO-Anexo 04', co_esfera: 'M', id_ente: m.ibge })}`
      const j = await pagina(url, op.busca, op.pausa, 3)
      if (!Array.isArray(j.items)) throw new Error('Tesouro respondeu em formato inesperado')
      await new Promise((ok) => setTimeout(ok, Math.min(op.pausa, 1100))) // o Tesouro pede no máximo 1 consulta por segundo
      const d = leRREO(j.items)
      return d && { ...d, url }
    }
    const anos = []
    for (let a = ano; a >= ano - 5; a--) for (let p = 6; p >= (a === ano ? 1 : 6); p--) { const d = await pega(a, p); if (d) { anos.push(d); break } }
    return [anos[0]?.url || TESOURO, anos]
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
      try {
        const regs = await contratosDe(x.cnpj, x.de, x.ate, op)
        transacao(() => {
          for (const c of regs.values()) {
            const v = { ...c, previdencia: x.prev || PREV.test(c.unidade) || PREV.test(c.orgao) ? 1 : 0 }, k = Object.keys(v)
            roda(`INSERT INTO contratos_reais (ibge,${k.join(',')}) VALUES (?${',?'.repeat(k.length)}) ON CONFLICT (controle) DO UPDATE SET ${k.map((y) => `${y}=excluded.${y}`).join(',')}`, m.ibge, ...Object.values(v))
          }
          if (regs.size) for (const { id, controle } of todos("SELECT id,controle FROM contratos_reais WHERE substr(controle,1,14)=? AND publicado BETWEEN ? AND ?", x.cnpj, x.de, x.ate)) if (!regs.has(controle)) roda('DELETE FROM contratos_reais WHERE id=?', id)
          roda('INSERT INTO lotes_pncp (ibge,cnpj,de,ate,consultado,erro) VALUES (?,?,?,?,?,NULL) ON CONFLICT (cnpj,de) DO UPDATE SET ate=excluded.ate,consultado=excluded.consultado,erro=NULL', m.ibge, x.cnpj, x.de, x.ate, new Date().toISOString())
        })
      } catch (e) {
        erros.push(`${x.cnpj} ${x.de}: ${e.message}`)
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
  roda('UPDATE municipios SET concluido=? WHERE ibge=?', new Date().toISOString(), ibge)
  console.log(`${m.nome}/${m.uf}: ${um('SELECT count(*) n FROM contratos_reais WHERE ibge=?', ibge).n} contratos${erros.length ? `, ${erros.length} falhas: ${erros.slice(0, 3).join('; ')}` : ''}`)
  return erros
}

/* Uma coleta por vez, para não sobrecarregar as fontes. */
let corrente = Promise.resolve()
const naFila = new Set(), buscando = new Set()
export const emColeta = (ibge) => naFila.has(Number(ibge)) || buscando.has(Number(ibge))
export function enfileira(ibge, op, extra) {
  if (naFila.has(ibge)) return corrente
  naFila.add(ibge)
  corrente = corrente.then(() => coleta(ibge, op, extra)).catch((e) => { console.error(e); return [String(e)] }).finally(() => naFila.delete(ibge))
  return corrente
}
export function inclui(ibge, { coletar = true, op } = {}) {
  const m = cadastro(ibge)
  if (!m) return null
  const novo = roda('INSERT OR IGNORE INTO municipios (ibge,nome,uf,cnpj,populacao,incluido) VALUES (?,?,?,?,?,?)', m.ibge, m.nome, m.uf, m.cnpj, m.populacao, new Date().toISOString()).changes
  if (novo && coletar) {
    // Os dados principais entram na hora, sem esperar a fila; os contratos, que demoram, vão para a fila.
    const linha = um('SELECT * FROM municipios WHERE ibge=?', m.ibge)
    buscando.add(m.ibge)
    coletaBasica(linha, op || OP).catch((e) => console.error(e)).finally(() => { buscando.delete(m.ibge); enfileira(m.ibge, op, { basica: false }) })
  }
  return m
}
export async function atualizaMunicipios() {
  const r = await Promise.all(incluidos().map((m) => enfileira(m.ibge)))
  return r.some((e) => e?.length)
}

/* ---------- Cópia inicial ---------- */
const COPIA = path.join(RAIZ, 'dados-reais/inicial.json')
const TAB = ['municipios', 'blocos', 'contratos_reais', 'lotes_pncp']
export function carregaCopia() {
  if (um('SELECT 1 x FROM municipios') || !fs.existsSync(COPIA)) return
  const c = JSON.parse(fs.readFileSync(COPIA, 'utf8'))
  transacao(() => { for (const t of TAB) for (const l of c[t]) roda(`INSERT INTO ${t} (${Object.keys(l).join(',')}) VALUES (${Object.keys(l).map(() => '?').join(',')})`, ...Object.values(l)) })
}
export function gravaCopia() {
  const c = Object.fromEntries(TAB.map((t) => [t, todos(`SELECT * FROM ${t}`).map(({ id, ...x }) => x)]))
  fs.writeFileSync(COPIA, `{${TAB.map((t) => `"${t}":[\n${c[t].map((l) => JSON.stringify(l)).join(',\n')}\n]`).join(',\n')}}\n`)
}
