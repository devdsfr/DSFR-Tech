import { somaDias, somaMeses } from './html.js'

// Fonte: Manual do Pró-Gestão RPPS, versão 4.2 (Portaria SRPC/MPS nº 1.332/2026, DOU de 08/09/2026).
// Quando sair uma versão nova do Manual, revise este arquivo.
export const VERSAO_MANUAL = '4.2, de setembro de 2026'
export const ROMANO = ['', 'I', 'II', 'III', 'IV']
const a = (codigo, nome, essencial = false) => ({ codigo, nome, essencial })
export const DIMENSOES = [
  { nome: 'Controles internos', acoes: [
    a('1.1', 'Mapeamento das atividades', true),
    a('1.2', 'Manualização das atividades', true),
    a('1.3', 'Certificação de dirigentes, conselheiros, gestor de recursos e comitê de investimentos', true),
    a('1.4', 'Estrutura de controle interno', true),
    a('1.5', 'Política de segurança da informação'),
    a('1.6', 'Gestão da base cadastral de servidores, aposentados e pensionistas', true)] },
  { nome: 'Governança corporativa', acoes: [
    a('2.1', 'Relatório de governança corporativa', true),
    a('2.2', 'Planejamento', true),
    a('2.3', 'Relatório de gestão atuarial', true),
    a('2.4', 'Código de ética'),
    a('2.5', 'Saúde e segurança do servidor e revisão de aposentadoria por incapacidade'),
    a('2.6', 'Política de investimentos', true),
    a('2.7', 'Comitê de investimentos', true),
    a('2.8', 'Transparência', true),
    a('2.9', 'Definição de limites de alçadas'),
    a('2.10', 'Segregação das atividades'),
    a('2.11', 'Ouvidoria'),
    a('2.12', 'Diretoria executiva', true),
    a('2.13', 'Conselho fiscal'),
    a('2.14', 'Conselho deliberativo'),
    a('2.15', 'Mandato, representação e recondução'),
    a('2.16', 'Gestão de pessoas')] },
  { nome: 'Educação previdenciária', acoes: [
    a('3.1', 'Plano de ação de capacitação'),
    a('3.2', 'Ações de diálogo com os segurados e a sociedade', true)] },
]
export const ACOES = DIMENSOES.flatMap((d) => d.acoes)
const MINIMO = { '': [0, 18, 20, 22, 24], A: [0, 15, 17, 19, 23], B: [0, 16, 18, 20, 23] }

/** Uma ação cumprida no nível III também vale para I e II. As essenciais são sempre obrigatórias. */
export function avalia(niveis, isp = '') {
  const tabela = MINIMO[isp] || MINIMO['']
  const porNivel = [1, 2, 3, 4].map((n) => {
    const cumpridas = ACOES.filter((x) => (niveis[x.codigo] || 0) >= n).length
    const faltamEssenciais = ACOES.filter((x) => x.essencial && (niveis[x.codigo] || 0) < n)
    return { nivel: n, cumpridas, minimo: tabela[n], faltamEssenciais, atinge: cumpridas >= tabela[n] && !faltamEssenciais.length }
  })
  let atual = 0
  for (const p of porNivel) { if (!p.atinge) break; atual = p.nivel }
  return { atual, porNivel }
}

// Item 3.2.8 do Manual: o que o site precisa publicar. `meses` = periodicidade por nível (I a IV).
// null = o Manual não fixa periodicidade na seção.
const i = (id, nome, meses = null, desde = 1) => ({ id, nome, meses, desde })
export const ITENS = [
  i('a', 'Regimentos internos e atas dos colegiados'),
  i('b', 'Certidões de tributos federais e do FGTS'),
  i('c', 'Certificado de Regularidade Previdenciária'),
  i('d', 'Relatório de governança corporativa', [12, 12, 6, 3]),
  i('e', 'Cronograma de educação previdenciária'),
  i('f', 'Cronograma de reuniões dos colegiados'),
  i('g', 'Código de ética'),
  i('h', 'Demonstrações financeiras e contábeis', [3, 3, 3, 1]),
  i('i', 'Avaliação atuarial anual', [12, 12, 12, 12]),
  i('j', 'Licitações e contratos'),
  i('k', 'Relatório de passivo judicial', null, 3),
  i('l', 'Plano de ação anual ou planejamento estratégico', [12, 12, null, null]),
  i('m', 'Política de investimentos'),
  i('n', 'Relatórios de controle interno', [6, 6, 3, 3]),
  i('o', 'Entidades credenciadas para investimentos'),
  i('p', 'Relatórios de investimentos', [1, 1, 1, 1]),
  i('q', 'Decisões do Tribunal de Contas sobre as contas anuais'),
  i('r', 'Relatório da previdência complementar', [12, 12, 6, 6]),
]
export const OUTROS = [
  { id: 'leg', nome: 'Legislação' }, { id: 'form', nome: 'Formulários' }, { id: 'out', nome: 'Outros documentos' },
]
export const NOME_ITEM = Object.fromEntries([...ITENS, ...OUTROS].map((x) => [x.id, x.nome]))
export const TOLERANCIA = 30

/** `ultimas`: { idDoItem: data de referência do documento publicado mais recente }. */
export function conferencia(ultimas, nivel, dia) {
  return ITENS.filter((x) => nivel >= x.desde).map((x) => {
    const ref = ultimas[x.id]
    const meses = x.meses?.[nivel - 1] ?? null
    if (!ref) return { ...x, periodo: meses, situacao: 'falta' }
    if (!meses) return { ...x, periodo: null, ref, situacao: 'ok' }
    const vence = somaDias(somaMeses(ref, meses), TOLERANCIA)
    return { ...x, periodo: meses, ref, vence, situacao: vence < dia ? 'vencido' : 'ok' }
  })
}
