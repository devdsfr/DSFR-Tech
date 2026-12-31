// Indicadores calculados pelo portal. Entradas em centavos, como vieram da fonte; ausência é null, nunca zero.
export const VERSAO_METODOLOGIA = '2, de 31/12/2026'
const T = 'TotalReceitasRPPS', D = 'TotalDasDespesasRPPS'
export const RECEITAS = [['Contribuição dos segurados', 'ReceitaDeContribuicoesDosSeguradosBruta'], ['Contribuição patronal', 'ReceitaDeContribuicoesPatronal'], ['Receita patrimonial (rendimentos)', 'ReceitaPatrimonialRPPSBruta'], ['Outras receitas correntes', 'OutrasReceitasCorrentesRPPSBrutas']]
export const DESPESAS = [['Aposentadorias', 'DespesasPrevidenciariasExcetoIntraOrcamentariasAposentadorias'], ['Pensões por morte', 'DespesasExcetoIntraOrcamentariasPessoalCivilPensoesRPPS'], ['Outras despesas previdenciárias', 'DespesasExcetoIntraOrcamentariasOutrasDepesasRPPS']]
const BENEFICIOS = [DESPESAS[0][1], DESPESAS[1][1]]
export const TOTAIS = { receitas: T, despesas: D, resultado: 'RREO4ResultadoRPPS' }

/** Períodos do RREO, do mais novo para o mais antigo. */
export const periodos = (b) => { const d = b?.dados; return [...(Array.isArray(d) ? d : d?.periodos || [])].sort((x, y) => y.ano - x.ano || y.bimestre - x.bimestre) }
export const chave = (p) => `${p.ano}-${p.bimestre}`
export const escolhe = (ps, k) => ps.find((p) => chave(p) === k) || ps[0] || null
export const fundos = (p) => p ? [['Fundo em capitalização', p.capitalizacao], ['Fundo em repartição', p.reparticao]].filter(([, x]) => x) : []

/** Soma uma conta nos fundos. Se nenhum fundo informou, devolve null. */
export function soma(p, k) {
  const v = fundos(p).map(([, f]) => f[k]).filter((x) => x != null)
  return v.length ? v.reduce((a, x) => a + x, 0) : null
}
export function indicadores(p) {
  if (!p) return null
  const receitas = soma(p, T), despesas = soma(p, D)
  // Sem aposentadorias nem pensões declaradas, a despesa está incompleta: resultado e cobertura enganariam.
  const semBeneficio = despesas != null && fundos(p).every(([, f]) => BENEFICIOS.every((k) => !f[k]))
  const calcula = receitas != null && despesas != null && !semBeneficio
  const oficial = soma(p, TOTAIS.resultado)
  return { receitas, despesas, semBeneficio, resultado: calcula ? receitas - despesas : null, cobertura: calcula && despesas > 0 ? receitas / despesas * 100 : null,
    confere: receitas == null || despesas == null || oficial == null ? null : Math.abs(receitas - despesas - oficial) <= 100, parcial: p.bimestre < 6 }
}
/** Mesmo bimestre do ano anterior: só se comparam períodos equivalentes. */
export const equivalente = (ps, p) => p ? ps.find((x) => x.ano === p.ano - 1 && x.bimestre === p.bimestre) || null : null
/** Período em que receitas e despesas foram informadas por inteiro. Só ele serve de base de comparação. */
export const completo = (i) => !!i && i.receitas != null && i.despesas != null && !i.semBeneficio
export const variacao = (a, b) => a == null || b == null || b <= 0 ? null : (a / b - 1) * 100
/** Série anual no mesmo bimestre do período escolhido. */
export const serieEquivalente = (ps, p) => p ? ps.filter((x) => x.bimestre === p.bimestre && x.ano <= p.ano).sort((a, b) => a.ano - b.ano) : []
/** Período mais recente que todos os municípios têm. */
export function periodoComum(listas) {
  if (!listas.length || listas.some((l) => !l.length)) return null
  return listas[0].find((p) => listas.every((l) => l.some((x) => chave(x) === chave(p)))) || null
}

const HORA = 3600e3
/** Situação de um bloco: não confunde falha de atualização com falta de dado. */
export function situacao(b, agora = Date.now()) {
  if (!b?.consultado) return b?.erro ? 'indisponivel' : 'pendente'
  if (agora - Date.parse(b.consultado) > 48 * HORA) return 'desatualizado'
  const v = b.dados
  if (v == null || (Array.isArray(v) && !v.length) || (v.periodos && !v.periodos.length)) return 'vazio'
  return b.erro ? 'mantido' : 'atualizado'
}
export const NOME_SITUACAO = { atualizado: 'Atualizado', mantido: 'Mantido da última consulta', desatualizado: 'Desatualizado', vazio: 'A fonte não tem este dado', indisponivel: 'Fonte indisponível', pendente: 'Buscando', parcial: 'Parcial' }
export function situacaoContratos(l) {
  if (!l?.n) return 'pendente'
  if (l.c < l.n) return 'parcial'
  if (Date.now() - Date.parse(l.antigo) > 45 * 24 * HORA) return 'desatualizado'
  return l.e ? 'mantido' : 'atualizado'
}
/** R$ abreviado, só para leitura rápida. O valor integral fica na tabela. */
export function curto(c) {
  if (c == null) return 'Não informado'
  const v = Math.abs(c / 100), s = c < 0 ? '-' : '', f = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: n < 10 ? 2 : n < 100 ? 1 : 0 })
  return s + 'R$ ' + (v >= 999.5e6 ? f(v / 1e9) + ' bi' : v >= 999.5e3 ? f(v / 1e6) + ' mi' : v >= 1e3 ? f(v / 1e3) + ' mil' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
}
export const pct = (n, casas = 1) => n == null ? 'Não calculado' : n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }) + '%'
