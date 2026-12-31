import { todos, um, roda, transacao } from './db.js'
import { hoje } from './html.js'
import { atualizaMunicipios } from './municipios.js'

// Consulta pública do Portal Nacional de Contratações Públicas. Não exige senha.
const API = 'https://pncp.gov.br/api/consulta/v1/contratos'
const HORAS = 6
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms))

export async function pagina(url, busca, pausa, tentativas = 4) {
  let erro, pedido = 0
  for (let i = 0; i < tentativas; i++) {
    // Espera crescente com variação aleatória; se a fonte disser quanto esperar, vale o que ela pediu.
    if (i) await espera(Math.max(pausa * 2 ** i * (0.7 + Math.random() * 0.6), pedido))
    try {
      const r = await busca(url, { signal: AbortSignal.timeout(60e3), headers: { accept: 'application/json' } })
      if (r.status === 204) return { data: [], totalPaginas: 0, totalRegistros: 0 }
      if (r.ok) return await r.json()
      erro = new Error(`${new URL(url).host} respondeu ${r.status}`)
      pedido = r.status === 429 ? Math.min(60, Number(r.headers.get('retry-after')) || 0) * 1000 : 0
      if (r.status < 500 && r.status !== 429) break
    } catch (e) { erro = e }
  }
  throw erro
}

// CPF também aparece no meio do texto, como no nome empresarial de MEI.
const semCPF = (t) => t.replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '(CPF omitido)')
/** Converte um registro do PNCP. O CPF de pessoa física não é guardado. */
export function converte(x) {
  const m = /^(\d{14})-2-(\d+)\/(\d{4})$/.exec(x.numeroControlePNCP || '')
  if (!m || !x.dataAssinatura || !x.dataPublicacaoPncp) return null
  return {
    controle: x.numeroControlePNCP, tipo: x.tipoContrato?.nome || '', orgao: x.orgaoEntidade?.razaoSocial || '', unidade: x.unidadeOrgao?.nomeUnidade || '',
    numero: `${x.numeroContratoEmpenho || Number(m[2])}/${x.anoContrato || m[3]}`, objeto: semCPF((x.objetoContrato || '').trim()),
    contratado: semCPF(x.nomeRazaoSocialFornecedor || 'Não informado').replace(/\b\d{11}\b/g, '(CPF omitido)'), cnpj: x.tipoPessoa === 'PJ' ? x.niFornecedor || '' : '',
    assinatura: x.dataAssinatura.slice(0, 10), inicio: x.dataVigenciaInicio?.slice(0, 10) || '', fim: x.dataVigenciaFim?.slice(0, 10) || '',
    valor: Math.round(Number(x.valorGlobal ?? x.valorInicial ?? 0) * 100),
    link: `https://pncp.gov.br/app/contratos/${m[1]}/${m[3]}/${Number(m[2])}`, publicado: x.dataPublicacaoPncp.slice(0, 10),
  }
}

/** Atualiza um período inteiro. Só grava depois de receber todas as páginas, então uma falha não apaga nada. */
async function periodo(f, de, ate, busca, pausa) {
  const regs = new Map()
  for (let p = 1, total = 1; p <= total; p++) {
    const q = new URLSearchParams({ dataInicial: de.replaceAll('-', ''), dataFinal: ate.replaceAll('-', ''), cnpjOrgao: f.pncp_cnpj, pagina: p, tamanhoPagina: 100 })
    const j = await pagina(`${API}?${q}`, busca, pausa)
    total = j.totalPaginas || 0
    for (const x of j.data || []) {
      if (f.pncp_unidade && x.unidadeOrgao?.codigoUnidade !== f.pncp_unidade) continue
      const c = converte(x)
      if (c) delete c.tipo
      if (c) regs.set(c.controle, c)
    }
  }
  transacao(() => {
    if (regs.size) for (const { id, controle } of todos('SELECT id,controle FROM contratos_pncp WHERE fundo_id=? AND publicado BETWEEN ? AND ?', f.id, de, ate)) if (!regs.has(controle)) roda('DELETE FROM contratos_pncp WHERE id=?', id)
    for (const c of regs.values()) {
      const k = Object.keys(c)
      roda(`INSERT INTO contratos_pncp (fundo_id,${k.join(',')}) VALUES (?${',?'.repeat(k.length)}) ON CONFLICT (fundo_id,controle) DO UPDATE SET ${k.map((x) => `${x}=excluded.${x}`).join(',')}`, f.id, ...Object.values(c))
    }
  })
}

export async function sincroniza(id, { busca = fetch, pausa = 1500 } = {}) {
  const f = um('SELECT * FROM fundos WHERE id=?', id)
  if (!f?.pncp_cnpj) return
  const dia = hoje(), ano = Number(dia.slice(0, 4)), erros = []
  // Ano atual primeiro; o anterior entra para mostrar contratos que ainda estão em vigor.
  // Em semestres, porque o PNCP costuma falhar quando o período é de um ano inteiro.
  const semestres = [ano, ano - 1].flatMap((a) => [[`${a}-07-01`, `${a}-12-31`], [`${a}-01-01`, `${a}-06-30`]]).filter(([de]) => de <= dia)
  for (const [de, fim] of semestres) {
    const ate = fim < dia ? fim : dia
    try { await periodo(f, de, ate, busca, pausa) } catch (e) { erros.push(`${de} a ${ate}: ${e.message}`) }
  }
  const agora = new Date().toISOString()
  if (!erros.length) roda('UPDATE fundos SET pncp_ok=?,pncp_erro=NULL WHERE id=?', agora, id)
  else roda('UPDATE fundos SET pncp_erro=? WHERE id=?', erros.join('; ').slice(0, 500), id)
  return erros
}

let rodando = false
export async function sincronizaTodos() {
  if (rodando) return
  rodando = true
  let falhou = false
  try {
    for (const { id, slug } of todos("SELECT id,slug FROM fundos WHERE pncp_cnpj<>''")) {
      const erros = await sincroniza(id)
      const n = um('SELECT count(*) n FROM contratos_pncp WHERE fundo_id=?', id).n
      console.log(`PNCP ${slug}: ${n} contratos${erros?.length ? `. Falhas: ${erros.join('; ')}` : ''}`)
      if (erros?.length) falhou = true
    }
  } catch (e) { console.error('PNCP:', e); falhou = true } finally { rodando = false }
  return falhou
}
/** Atualiza ao ligar e a cada 6 horas. Se o PNCP falhar, tenta de novo em 15 minutos. */
export async function agenda() {
  const falhou = [await sincronizaTodos(), await atualizaMunicipios()].some(Boolean)
  setTimeout(agenda, falhou ? 15 * 60e3 : HORAS * 3600e3).unref()
}
