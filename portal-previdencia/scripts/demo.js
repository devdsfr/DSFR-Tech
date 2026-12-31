import fs from 'node:fs'
import path from 'node:path'
import { DADOS } from '../src/config.js'
import { insere, um, transacao } from '../src/db.js'
import { geraHash, senhaAleatoria } from '../src/auth.js'
import { conteudoInicial } from '../src/modelo.js'
import { guarda } from '../src/upload.js'
import { hoje, somaDias, somaMeses } from '../src/html.js'

if (um('SELECT 1 x FROM fundos')) { console.log('Ja existem fundos cadastrados. Nada foi alterado.'); process.exit(0) }

/** PDF mínimo de uma página, para a demonstração ter arquivos que abrem. */
function pdf(titulo, linhas) {
  const t = (s) => Buffer.from(s.replace(/[\\()]/g, '\\$&'), 'latin1').toString('latin1')
  const c = `BT /F1 18 Tf 60 770 Td (${t(titulo)}) Tj /F1 11 Tf 0 -34 Td 16 TL ${linhas.map((l) => `(${t(l)}) Tj T*`).join(' ')} ET`
  const o = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${c.length}>>stream\n${c}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>']
  let s = '%PDF-1.4\n'; const pos = o.map((x, i) => { const p = s.length; s += `${i + 1} 0 obj${x}endobj\n`; return p }), x = s.length
  s += `xref\n0 6\n0000000000 65535 f \n${pos.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`
  return Buffer.from(s, 'latin1')
}

const dia = hoje(), ano = +dia.slice(0, 4), fimMes = (n) => { const d = somaMeses(dia.slice(0, 7) + '-01', -n + 1); return somaDias(d, -1) }
// DEMO_SENHA fixa a senha quando os dados são recriados a cada início (deploy de demonstração).
if (process.env.DEMO_SENHA && process.env.DEMO_SENHA.length < 12) throw new Error('DEMO_SENHA precisa de pelo menos 12 caracteres.')
const senha = process.env.DEMO_SENHA || senhaAleatoria(), hash = await geraHash(senha)
const FUNDOS = [
  { slug: 'ipeprev', sigla: 'IPÊPREV', nome: 'Fundo de Previdência dos Servidores de Vale do Ipê', municipio: 'Vale do Ipê', uf: 'GO', cor: '#3a2a6d', destaque: '#f4bd19', nivel_meta: 2, nivel_certificado: 1, pncp_cnpj: '00097857000171', esc: 1, dom: 'ipeprev.example' },
  { slug: 'garcasprev', sigla: 'GARÇASPREV', nome: 'Instituto de Previdência de Porto das Garças', municipio: 'Porto das Garças', uf: 'TO', cor: '#0b5563', destaque: '#ff9b71', nivel_meta: 1, nivel_certificado: 0, esc: 0.4, dom: 'garcasprev.example' },
]
const SEM = ['Documento de demonstração, sem valor legal.']
transacao(() => {
  // O IPÊPREV mostra, em seção identificada, os contratos reais de Santo Antônio do Descoberto/GO.
  for (const { esc, dom, ...F } of FUNDOS) {
    const id = insere('fundos', { ...F, demo: 1, cnpj: '00.000.000/0000-00', telefone: '(00) 0000-0000', email: `contato@${dom}`, endereco: `Rua das Acácias, 100, Centro, ${F.municipio}/${F.uf}`, horario: 'Segunda a sexta, das 8h às 17h' })
    const add = (t, d) => insere(t, { fundo_id: id, ...d })
    for (const [papel, nome, em] of [['admin', 'Ana Administradora', 'admin'], ['comunicacao', 'Caio Comunicação', 'comunicacao'], ['financeiro', 'Fábia Financeiro', 'financeiro'], ['controle', 'Célia Controle', 'controle'], ['ouvidoria', 'Otávio Ouvidor', 'ouvidoria']]) add('usuarios', { nome, email: `${em}@${dom}`, senha: hash, papel })
    const [cd, cf, ci] = conteudoInicial(id, 1)

    // Último dia útil de cada mês; em dezembro, até o dia 30.
    for (const a of [ano, ano + 1]) for (let m = 1; m <= 12; m++) {
      let d = m === 12 ? `${a}-12-30` : new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)
      while ([0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())) d = somaDias(d, -1)
      add('pagamentos', { data: d, descricao: 'Aposentados e pensionistas' })
    }
    const N = [
      [3, 'Calendário de pagamentos do ano que vem está no ar', 'As doze datas já podem ser consultadas na página inicial.', 'O calendário traz a data de crédito de cada mês para aposentados e pensionistas.\n\nO pagamento cai sempre em dia útil. Se a data mudar, o aviso sai aqui e no mural do atendimento.'],
      [12, 'Conselho aprova a política de investimentos', 'O documento define onde o fundo pode aplicar e os limites de risco.', 'O Conselho Deliberativo aprovou a política de investimentos do próximo exercício.\n\n## O que ela define\n\n- Meta de rentabilidade\n- Limites por tipo de aplicação\n- Regras para credenciar instituições\n\nO texto completo está em [Documentos](/documentos?item=m).'],
      [26, 'Prova de vida: quem faz aniversário em janeiro já pode se programar', 'Leve documento com foto e CPF ao atendimento.', 'A confirmação do cadastro é feita no mês do aniversário. Veja [como fazer a prova de vida](/p/prova-de-vida).'],
      [41, 'Encontro tira dúvidas sobre aposentadoria', 'A equipe do fundo respondeu perguntas de servidores perto de se aposentar.', 'O encontro tratou das regras de transição, da contagem de tempo e dos documentos do pedido. O próximo será divulgado no cronograma de educação previdenciária.'],
    ]
    for (const [d, titulo, resumo, corpo] of N) add('noticias', { slug: titulo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-'), titulo, resumo, corpo, data: somaDias(dia, -d), publicado: 1 })

    const M = [[cd, 'Marta Exemplo da Silva', 'Presidente', 'Servidores ativos', 500, 'CP RPPS CODEL I', 400], [cd, 'João Modelo Pereira', 'Conselheiro', 'Aposentados', 500, 'CP RPPS CODEL I', 45], [cd, 'Rita Amostra Nunes', 'Conselheira', 'Prefeitura', 500, '', 0], [cf, 'Paulo Teste Cardoso', 'Presidente', 'Servidores ativos', 40, 'CP RPPS COFIS I', 300], [cf, 'Lúcia Fictícia Ramos', 'Conselheira', 'Câmara Municipal', 500, 'CP RPPS COFIS I', 300], [ci, 'Sérgio Exemplo Prado', 'Gestor de recursos', 'Fundo', 700, 'CP RPPS CGINV I', 600], [ci, 'Nair Modelo Couto', 'Membro', 'Conselho Deliberativo', 700, 'CP RPPS CGINV I', 600]]
    for (const [colegiado_id, nome, cargo, representa, m, certificacao, c] of M) add('membros', { colegiado_id, nome, cargo, representa, mandato_fim: somaDias(dia, m), certificacao, certificacao_fim: c ? somaDias(dia, c) : '' })
    for (const [c, d, pauta] of [[ci, 20, 'Cenário econômico e carteira'], [cd, 27, 'Relatório do quarto trimestre'], [cf, 34, 'Balancetes e contratos'], [ci, 50, 'Credenciamento de instituições']]) add('reunioes', { colegiado_id: c, data: somaDias(dia, d), hora: '14:00', pauta })

    // Doze meses de lançamentos; valores variam por mês de forma previsível.
    const v = (n, m) => Math.round(n * esc * (1 + ((m * 7) % 5 - 2) / 40)) * 100
    for (let n = 14; n >= 0; n--) {
      const f = fimMes(n), mm = +f.slice(5, 7), d = (x) => f.slice(0, 8) + x, comp = f.slice(5, 7) + '/' + f.slice(0, 4)
      if (f > dia) continue
      const L = [['receita', '20', 'Contribuição patronal', `Contribuição do município, ${comp}`, `Município de ${F.municipio}`, v(412300, mm)], ['receita', '20', 'Contribuição dos segurados', `Desconto em folha, ${comp}`, 'Servidores ativos', v(287450, mm)], ['receita', '28', 'Rendimentos', `Rendimento das aplicações, ${comp}`, 'Carteira de investimentos', v(196800, mm * 3)], ['receita', '25', 'Compensação previdenciária', `Repasse do RGPS, ${comp}`, 'INSS', v(38900, mm)],
        ['despesa', '28', 'Aposentadorias', `Folha de aposentados, ${comp}`, 'Aposentados', v(498700, mm)], ['despesa', '28', 'Pensões', `Folha de pensionistas, ${comp}`, 'Pensionistas', v(121400, mm)], ['despesa', '15', 'Administração', 'Assessoria de investimentos', 'Consultoria Exemplo Ltda', v(3200, 1)], ['despesa', '15', 'Administração', 'Sistema de folha e site', 'Sistemas Modelo Ltda', v(2450, 1)], ['despesa', '18', 'Administração', 'Energia, telefone e internet', 'Concessionárias', v(1870, mm)]]
      L.forEach(([tipo, x, categoria, descricao, favorecido, valor], i) => add('lancamentos', { tipo, data: d(x), categoria, descricao, favorecido, documento: `${f.slice(0, 4)}/${String(mm * 20 + i).padStart(4, '0')}`, valor }))
      if (n < 3) for (const [nome, cargo, vinculo, b] of [['Amélia Exemplo Santos', 'Professora', 'Aposentada', 6120], ['Benedito Modelo Alves', 'Motorista', 'Aposentado', 2890], ['Clarice Teste Moura', 'Enfermeira', 'Aposentada', 5475], ['Dirceu Amostra Lima', 'Fiscal de tributos', 'Aposentado', 8310], ['Eunice Fictícia Rocha', 'Auxiliar administrativo', 'Pensionista', 2145], ['Sérgio Exemplo Prado', 'Diretor financeiro', 'Comissionado', 7200]]) add('folha', { competencia: f.slice(0, 7), nome, cargo, vinculo, bruto: b * 100, descontos: Math.round(b * 11) })
    }
    for (const [numero, objeto, contratado, modalidade, i, f, valor] of [['001/' + ano, 'Assessoria de investimentos', 'Consultoria Exemplo Ltda', 'Dispensa, art. 75, II', -310, 38, 3840000], ['002/' + ano, 'Locação de sistema de folha e site', 'Sistemas Modelo Ltda', 'Dispensa, art. 75, II', -200, 165, 2940000], ['003/' + ano, 'Avaliação atuarial anual', 'Atuária Amostra S/S', 'Inexigibilidade, art. 74, III', -120, 245, 1850000]]) add('contratos', { numero, objeto, contratado, cnpj: '00.000.000/0000-00', modalidade, inicio: somaDias(dia, i), fim: somaDias(dia, f), valor, link: '' })

    const ult = `${ano - 1}-12-31`, docs = {}
    const D = [['a', 'Regimento interno do Conselho Deliberativo', ult], ['a', 'Ata da reunião do Comitê de Investimentos', fimMes(1)], ['b', 'Certidão de regularidade do FGTS', fimMes(1)], ['c', 'Certificado de Regularidade Previdenciária', fimMes(2)], ['d', 'Relatório de governança corporativa ' + (ano - 1), ult], ['f', 'Cronograma de reuniões dos colegiados', fimMes(1)], ['g', 'Código de ética', ult], ['h', 'Balancete do trimestre', fimMes(2)], ['i', 'Avaliação atuarial ' + ano, ult], ['j', 'Relação de licitações e contratos', fimMes(1)], ['l', 'Plano de ação ' + ano, ult], ['m', 'Política de investimentos', fimMes(1)], ['n', 'Relatório de controle interno', fimMes(9)], ['p', 'Relatório mensal de investimentos', fimMes(1)], ['leg', 'Lei municipal que criou o fundo', `${ano - 20}-05-10`], ['form', 'Requerimento de aposentadoria', ult], ['form', 'Declaração de prova de vida', ult]]
    for (const [item, titulo, referencia] of D) { const n = add('documentos', { item, titulo, referencia, publicado: 1, ...guarda(id, { originalname: Buffer.from(titulo + '.pdf').toString('latin1'), buffer: pdf(titulo, [F.nome, ...SEM]) }) }); docs[item] ??= n }

    const nivel = F.nivel_meta === 2 ? { '1.1': 2, '1.2': 2, '1.3': 1, '1.4': 2, '1.6': 2, '2.1': 2, '2.2': 2, '2.3': 2, '2.4': 2, '2.6': 3, '2.7': 2, '2.8': 1, '2.9': 2, '2.10': 2, '2.11': 1, '2.12': 2, '2.13': 2, '2.14': 2, '3.1': 1, '3.2': 2, '1.5': 1 } : { '1.1': 1, '1.4': 1, '2.2': 1, '2.6': 1, '2.7': 1, '2.12': 1, '2.13': 1, '2.14': 1, '3.2': 1 }
    const quem = ['Célia Controle', 'Sérgio Exemplo Prado', 'Ana Administradora']
    Object.entries(nivel).forEach(([codigo, n], i) => add('acoes', { codigo, nivel: n, responsavel: quem[i % 3], prazo: n >= F.nivel_meta ? '' : somaDias(dia, 30 + i * 9), notas: n >= F.nivel_meta ? '' : 'Reunir os documentos que o Manual pede para o próximo nível.' }))
    for (const [c, x] of [['2.1', 'd'], ['2.3', 'i'], ['2.4', 'g'], ['2.6', 'm'], ['1.4', 'n'], ['2.7', 'a']]) add('evidencias', { codigo: c, documento_id: docs[x] })
    add('manifestacoes', { protocolo: ano + '00000001', chave: senhaAleatoria(), tipo: 'informacao', nome: 'Cidadã Exemplo', email: '', assunto: 'Rentabilidade da carteira', mensagem: 'Qual foi a rentabilidade acumulada do fundo neste ano?', criado: somaDias(dia, -16), prazo: somaDias(dia, 4) })
    add('manifestacoes', { protocolo: ano + '00000002', chave: senhaAleatoria(), tipo: 'duvida', nome: 'Servidor Exemplo', email: '', assunto: 'Contagem de tempo', mensagem: 'Trabalhei cinco anos em outra prefeitura. Esse tempo conta?', criado: somaDias(dia, -30), prazo: dia, resposta: 'Conta, com a certidão de tempo de contribuição emitida pelo regime de lá. Traga o documento ao atendimento.', respondido: somaDias(dia, -24) })
  }
})
const arq = path.join(DADOS, 'acesso-demo.txt')
fs.writeFileSync(arq, ['ACESSO DE DEMONSTRAÇÃO (gerado neste computador; não publique este arquivo)', '', 'Senha de todos os usuários: ' + senha, '', ...FUNDOS.flatMap((f) => [`http://localhost:3000/${f.slug}/admin`, ...['admin', 'comunicacao', 'financeiro', 'controle', 'ouvidoria'].map((p) => `  ${p}@${f.dom}`), ''])].join('\r\n'))
console.log('Demonstracao criada. Os acessos estao em ' + arq)
