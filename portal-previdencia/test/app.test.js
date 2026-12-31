import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'portal-'))
process.env.DADOS_DIR = dir
const { criaApp } = await import('../src/app.js')
const { db, insere, um, todos } = await import('../src/db.js')
const { geraHash } = await import('../src/auth.js')
const { markdown, centavos, somaMeses, dataValida, html, contraste, legivel } = await import('../src/html.js')
const { ACOES, avalia, conferencia } = await import('../src/progestao.js')
const { leCSV, geraCSV } = await import('../src/csv.js')

const SENHA = 'senha-de-teste-123'
let srv, B, A1, A2
const cookies = {}
before(async () => {
  const h = await geraHash(SENHA)
  const f = (slug, dominio) => insere('fundos', { slug, dominio, sigla: slug.toUpperCase(), nome: 'Fundo ' + slug, municipio: 'M', uf: 'GO' })
  A1 = f('um', null); A2 = f('dois', 'dois.test')
  for (const [id, p] of [[A1, 'admin'], [A1, 'comunicacao'], [A1, 'financeiro'], [A1, 'controle'], [A1, 'ouvidoria'], [A2, 'admin']]) insere('usuarios', { fundo_id: id, nome: p, email: `${p}@x.test`, senha: h, papel: p })
  srv = criaApp().listen(0, '127.0.0.1'); await new Promise((r) => srv.on('listening', r)); B = 'http://127.0.0.1:' + srv.address().port
  for (const s of ['um', 'dois']) for (const p of s === 'um' ? ['admin', 'comunicacao', 'financeiro', 'controle', 'ouvidoria'] : ['admin']) {
    const r = await post(`/${s}/admin/entrar`, { email: `${p}@x.test`, senha: SENHA }); assert.equal(r.status, 303)
    cookies[`${s}/${p}`] = r.headers.get('set-cookie').split(';')[0]
  }
})
after(() => { srv.close(); srv.closeAllConnections(); db.close(); fs.rmSync(dir, { recursive: true, force: true }) })
const get = (u, quem) => fetch(B + u, { redirect: 'manual', headers: quem ? { cookie: cookies[quem] } : {} })
const post = (u, dados, quem, h = {}) => fetch(B + u, { method: 'POST', redirect: 'manual', body: dados instanceof FormData ? dados : new URLSearchParams(dados), headers: { origin: B, ...(quem ? { cookie: cookies[quem] } : {}), ...h } })
const envio = (campos, nome, conteudo) => { const f = new FormData(); for (const [k, v] of Object.entries(campos)) f.set(k, v); if (nome) f.set('arquivo', new Blob([conteudo]), nome); return f }

test('escape de HTML e markdown seguro', () => {
  assert.equal(String(html`<b>${'<script>'}</b>`), '<b>&lt;script&gt;</b>')
  assert.doesNotMatch(String(markdown('<img src=x onerror=1> [x](javascript:alert)')), /<img|href/)
  assert.match(String(markdown('Texto:\n- a\n- b')), /<p>Texto:<\/p>\n<ul>/)
  assert.match(String(markdown('[x](/p/a)', '/um')), /href="\/um\/p\/a"/)
  assert.doesNotMatch(String(markdown('[x](//mal.test)')), /href/)
})
test('valores, datas e cores', () => {
  assert.equal(centavos('1.234,56'), 123456); assert.equal(centavos('1.234'), 123400); assert.equal(centavos('12.5'), 1250); assert.equal(centavos('abc'), null)
  assert.equal(somaMeses('2026-01-31', 1), '2026-02-28'); assert.equal(somaMeses('2026-06-30', 3), '2026-09-30'); assert.equal(somaMeses('2025-12-31', 12), '2026-12-31')
  assert.equal(dataValida('2026-02-30'), false)
  assert.ok(contraste(legivel('#f4bd19'), '#ffffff') >= 7)
})
test('CSV: aspas, separador e proteção contra fórmula', () => {
  assert.deepEqual(leCSV('a;b\r\n"x;1";"y ""z"""\r\n'), [['a', 'b'], ['x;1', 'y "z"']])
  assert.match(geraCSV(['a'], [['=1+1'], ['-10,50']]), /'=1\+1\r\n-10,50/)
})
test('Pró-Gestão: 24 ações, 13 essenciais, mínimos e nível', () => {
  assert.equal(ACOES.length, 24); assert.equal(ACOES.filter((a) => a.essencial).length, 13)
  const n = (v) => Object.fromEntries(ACOES.map((a) => [a.codigo, v]))
  assert.equal(avalia(n(4)).atual, 4); assert.equal(avalia({}).atual, 0)
  const x = n(1); x['1.1'] = 0
  assert.equal(avalia(x).atual, 0, 'essencial pendente impede o nível mesmo com 23 ações')
  const y = Object.fromEntries(ACOES.map((a) => [a.codigo, a.essencial ? 1 : 0])); ['1.5', '2.4'].forEach((c) => { y[c] = 1 })
  assert.equal(avalia(y).atual, 0); assert.equal(avalia(y, 'A').atual, 1)
})
test('conferência de documentos por periodicidade', () => {
  const s = (ref, nivel, dia) => conferencia({ d: ref }, nivel, dia).find((i) => i.id === 'd').situacao
  assert.equal(s('2025-12-31', 1, '2026-12-24'), 'ok'); assert.equal(s('2025-12-31', 1, '2027-02-01'), 'vencido'); assert.equal(s('2026-06-30', 4, '2026-12-24'), 'vencido')
  assert.equal(conferencia({}, 2, '2026-01-01').some((i) => i.id === 'k'), false)
})
test('painel exige login e perfil', async () => {
  assert.equal((await get('/um/admin/noticias')).status, 303)
  assert.equal((await get('/um/admin/usuarios', 'um/admin')).status, 200)
  for (const [u, p] of [['usuarios', 'comunicacao'], ['lancamentos', 'comunicacao'], ['noticias', 'financeiro'], ['ouvidoria', 'controle'], ['pro-gestao', 'ouvidoria'], ['fundo', 'financeiro']]) assert.equal((await get('/um/admin/' + u, 'um/' + p)).status, 403, u)
  assert.equal((await post('/um/admin/usuarios', { nome: 'x', email: 'x@x.test', papel: 'admin', senha: SENHA }, 'um/comunicacao')).status, 403)
})
test('sessão e registros de um fundo não valem em outro', async () => {
  assert.equal((await get('/dois/admin/noticias', 'um/admin')).status, 303)
  const id = insere('contratos', { fundo_id: A1, numero: '1', objeto: 'o', contratado: 'c', modalidade: 'm', inicio: '2026-01-01', fim: '2026-12-31', valor: 1 })
  assert.equal((await get(`/um/admin/contratos/${id}`, 'um/admin')).status, 200)
  assert.equal((await get(`/dois/admin/contratos/${id}`, 'dois/admin')).status, 404)
  assert.equal((await post(`/dois/admin/contratos/${id}/excluir`, {}, 'dois/admin')).status, 404)
  assert.ok(um('SELECT 1 x FROM contratos WHERE id=?', id))
  const c = insere('colegiados', { fundo_id: A1, nome: 'C' })
  assert.equal((await post('/dois/admin/membros', { colegiado_id: c, nome: 'x' }, 'dois/admin')).status, 400)
})
test('envio de outro site é recusado', async () => {
  assert.equal((await post('/um/admin/noticias', { titulo: 'x', data: '2026-01-01' }, 'um/admin', { origin: 'https://mal.test' })).status, 403)
  assert.equal((await fetch(B + '/um/ouvidoria', { method: 'POST', body: '' })).status, 403)
})
test('notícia: rascunho escondido, publicada visível, texto escapado', async () => {
  const n = { titulo: 'Olá <b>mundo</b>', data: '2026-01-01', corpo: '<script>x</script>' }
  assert.equal((await post('/um/admin/noticias', n, 'um/comunicacao')).status, 303)
  const x = um('SELECT * FROM noticias WHERE fundo_id=?', A1)
  assert.equal((await get('/um/noticias/' + x.slug)).status, 404)
  await post('/um/admin/noticias/' + x.id, { ...n, publicado: 1 }, 'um/comunicacao')
  const r = await get('/um/noticias/' + x.slug); assert.equal(r.status, 200); assert.doesNotMatch(await r.text(), /<script>x|<b>mundo/)
  assert.equal((await get('/dois/noticias/' + x.slug)).status, 404)
})
test('documento: valida conteúdo e respeita rascunho', async () => {
  const c = { titulo: 'Doc', item: 'g', referencia: '2026-01-01' }
  assert.equal((await post('/um/admin/documentos', envio(c, 'a.pdf', '<html>'), 'um/admin')).status, 400)
  assert.equal((await post('/um/admin/documentos', envio(c, 'a.html', '<html>'), 'um/admin')).status, 400)
  assert.equal((await post('/um/admin/documentos', envio(c, 'código.pdf', '%PDF-1.4 x'), 'um/admin')).status, 303)
  const d = um('SELECT * FROM documentos WHERE fundo_id=?', A1); assert.equal(d.nome_original, 'código.pdf')
  assert.equal((await get('/um/arquivo/' + d.id)).status, 404)
  assert.equal((await get('/um/arquivo/' + d.id, 'um/admin')).status, 200)
  await post('/um/admin/documentos/' + d.id, envio({ ...c, publicado: 1 }), 'um/admin')
  const r = await get('/um/arquivo/' + d.id); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'application/pdf')
  assert.equal((await get('/dois/arquivo/' + d.id)).status, 404)
})
test('importação é tudo ou nada', async () => {
  const cab = 'tipo;data;categoria;descricao;favorecido;documento;valor\n'
  const r = await post('/um/admin/lancamentos/importar', envio({}, 'a.csv', cab + 'receita;31/01/2026;A;B;;;1.000,50\ndespesa;31/02/2026;A;B;;;5'), 'um/financeiro')
  assert.equal(r.status, 400); assert.match(await r.text(), /Linha 3\. Data: data inválida/); assert.equal(todos('SELECT * FROM lancamentos').length, 0)
  assert.equal((await post('/um/admin/lancamentos/importar', envio({}, 'a.csv', cab + 'receita;31/01/2026;A;B;;;1.000,50'), 'um/financeiro')).status, 303)
  assert.deepEqual(await (await get('/um/transparencia/receitas.json?ano=2026')).json(), [{ data: '2026-01-31', categoria: 'A', descricao: 'B', favorecido: '', documento: '', valor: 1000.5 }])
  assert.deepEqual(await (await get('/dois/transparencia/receitas.json')).json(), [])
  assert.equal((await post('/um/admin/folha/importar', envio({}, 'f.csv', 'competencia;nome;cargo;vinculo;bruto;descontos\n01/2026;N;C;Aposentado;10,00;'), 'um/financeiro')).status, 303)
})
test('ouvidoria: protocolo, chave, prazo e resposta', async () => {
  assert.equal((await post('/um/ouvidoria', { tipo: 'informacao', assunto: 'a', mensagem: 'b' })).status, 400)
  const t = await (await post('/um/ouvidoria', { tipo: 'informacao', nome: 'N', assunto: 'a', mensagem: 'b' })).text()
  const [, protocolo, chave] = t.match(/<dd>(\d{12})<\/dd>.*<dd>([0-9A-F]{12})<\/dd>/)
  assert.equal((await post('/um/ouvidoria/consulta', { protocolo, chave: 'X' })).status, 404)
  const m = um('SELECT * FROM manifestacoes WHERE protocolo=?', protocolo); assert.equal((Date.parse(m.prazo) - Date.parse(m.criado)) / 864e5, 20)
  assert.equal((await post('/um/admin/ouvidoria/' + m.id, { resposta: 'Feito' }, 'um/ouvidoria')).status, 303)
  assert.match(await (await post('/um/ouvidoria/consulta', { protocolo, chave })).text(), /Feito/)
})
test('ação do Pró-Gestão e evidência', async () => {
  assert.equal((await post('/um/admin/pro-gestao/2.10', { nivel: '2', responsavel: 'R' }, 'um/controle')).status, 303)
  assert.equal(um('SELECT nivel FROM acoes WHERE codigo=?', '2.10').nivel, 2)
  assert.equal((await post('/um/admin/pro-gestao/2.10', { nivel: '9' }, 'um/controle')).status, 400)
  assert.equal((await get('/um/admin/pro-gestao/9.9', 'um/controle')).status, 404)
  const d = um('SELECT id FROM documentos WHERE fundo_id=?', A1).id
  await post('/um/admin/pro-gestao/2.10/evidencia', { documento: d }, 'um/controle'); assert.equal(todos('SELECT * FROM evidencias').length, 1)
})
test('único administrador não pode se desativar', async () => {
  const u = um("SELECT * FROM usuarios WHERE fundo_id=? AND papel='admin'", A1)
  assert.equal((await post('/um/admin/usuarios/' + u.id, { nome: 'a', email: u.email, papel: 'comunicacao', ativo: 1 }, 'um/admin')).status, 400)
})
test('todas as telas do painel abrem', async () => {
  for (const u of ['', '/noticias', '/noticias/novo', '/paginas/novo', '/documentos', '/documentos/novo?item=d', '/pagamentos/novo', '/colegiados', '/membros/novo', '/reunioes/novo', '/lancamentos', '/lancamentos/importar', '/contratos', '/folha', '/pro-gestao', '/pro-gestao/1.1', '/ouvidoria', '/usuarios/novo', '/fundo', '/senha', '/historico']) assert.equal((await get('/um/admin' + u, 'um/admin')).status, 200, u)
})
test('senha errada repetida bloqueia', async () => {
  for (let i = 0; i < 6; i++) assert.equal((await post('/dois/admin/entrar', { email: 'admin@x.test', senha: 'errada' })).status, 401)
  assert.equal((await post('/dois/admin/entrar', { email: 'admin@x.test', senha: SENHA })).status, 429)
})
test('transparência mostra os meses em ordem e o painel marca a página atual', async () => {
  for (const m of ['02', '11']) insere('lancamentos', { fundo_id: A2, tipo: 'receita', data: `2026-${m}-10`, categoria: 'c', descricao: 'd', valor: 100 })
  const h = await (await get('/dois/transparencia')).text()
  assert.ok(h.indexOf('row">fevereiro') < h.indexOf('row">novembro')); assert.match(h, /até novembro/)
  assert.match(await (await get('/um/admin/contratos', 'um/admin')).text(), /admin\/contratos" aria-current/)
})

test('PNCP: grava, atualiza, não guarda CPF e não apaga nada quando falha', async () => {
  const { sincroniza } = await import('../src/pncp.js')
  const r = (n, o = {}) => ({ numeroControlePNCP: `00097857000171-2-00000${n}/2026`, anoContrato: 2026, numeroContratoEmpenho: String(n), orgaoEntidade: { razaoSocial: 'MUNICIPIO X' }, unidadeOrgao: { codigoUnidade: '16', nomeUnidade: 'FUNDO' }, tipoPessoa: 'PJ', niFornecedor: '1'.repeat(14), nomeRazaoSocialFornecedor: 'Empresa <b>', objetoContrato: 'Objeto', valorGlobal: 10.5, dataAssinatura: '2026-01-02', dataVigenciaInicio: '2026-01-02', dataVigenciaFim: '2026-12-31', dataPublicacaoPncp: `${new Date().getFullYear()}-01-01T00:00:00`, ...o })
  const api = (regs) => async (u) => { const q = new URL(u).searchParams, atual = q.get('dataInicial') === `${new Date().getFullYear()}0101`; return new Response(JSON.stringify({ data: atual ? regs.slice(q.get('pagina') - 1, q.get('pagina')) : [], totalPaginas: atual ? regs.length : 0 })) }
  const op = (busca) => ({ busca, pausa: 1 })
  const linhas = () => todos('SELECT * FROM contratos_pncp WHERE fundo_id=? ORDER BY controle', A1)
  assert.equal((await get('/um/transparencia/pncp')).status, 404)
  db.prepare("UPDATE fundos SET pncp_cnpj='00097857000171',demo=1 WHERE id=?").run(A1)
  await sincroniza(A1, op(api([r(1), r(2, { tipoPessoa: 'PF', niFornecedor: '12345678901' })])))
  assert.equal(linhas().length, 2); assert.equal(linhas()[1].cnpj, ''); assert.equal(linhas()[0].valor, 1050); assert.match(linhas()[0].link, /\/2026\/1$/)
  const erros = await sincroniza(A1, op(async () => new Response('x', { status: 500 })))
  assert.ok(erros.length >= 3); assert.equal(linhas().length, 2)
  await sincroniza(A1, op(api([r(1, { valorGlobal: 20 })])))
  assert.equal(linhas().length, 1); assert.equal(linhas()[0].valor, 2000)
  const h = await (await get('/um/transparencia/pncp')).text()
  assert.match(h, /Dados reais de MUNICIPIO X/); assert.doesNotMatch(h, /valores são fictícios|Empresa <b>/)
  assert.match(await (await get('/um/transparencia')).text(), /Últimos contratos publicados no PNCP/)
})

/* ---------- Dados reais ---------- */
const M = await import('../src/municipios.js')
test('leitura das respostas oficiais', () => {
  assert.equal(M.leCRP([{ nr_crp: '1', dt_emissao: '10/12/2026', dt_validade: '08/06/2027' }, { nr_crp: '2', dt_emissao: '08/09/2026', dt_validade: '07/03/2027' }]).numero, '1')
  assert.equal(M.leCRP([]), null)
  const c = M.leCarteira([{ dt_ano: 2026, dt_mes_bimestre: 9, vl_total_atual: '5' }, { dt_ano: 2026, dt_mes_bimestre: 10, no_segmento: 'A', vl_total_atual: '10.10' }, { dt_ano: 2026, dt_mes_bimestre: 10, no_segmento: 'A', vl_total_atual: '0.20' }])
  assert.deepEqual(c, { ref: '2026-10', total: 1030, segmentos: [{ nome: 'A', valor: 1030 }] })
  assert.deepEqual(M.leAliquotas([{ id_vigente: 'NÃO VIGENTE' }]), [])
  assert.deepEqual(M.leOrgaos([{ nr_cnpj_orgao: 97857000171, no_orgao: 'P' }, { nr_cnpj_orgao: 97857000171, no_orgao: 'Q' }]), [{ cnpj: '00097857000171', nome: 'P' }])
  const r = M.leRREO([{ exercicio: 2026, periodo: 5, cod_conta: 'TotalReceitasRPPSPrevidenciario', coluna: 'RECEITAS REALIZADAS ATÉ O BIMESTRE (b)', valor: 1.5 }, { cod_conta: 'TotalReceitasRPPSPrevidenciario', coluna: 'PREVISÃO ATUALIZADA (a)', valor: 9 }, { cod_conta: 'TotalDasDespesasRPPSPrevidenciario', coluna: 'DESPESAS LIQUIDADAS ATÉ O BIMESTRE (e)', valor: 1 }, { cod_conta: 'TotalDasDespesasRPPSPrevidenciario', coluna: 'DESPESAS PAGAS ATÉ O BIMESTRE (f)', valor: 7 }])
  assert.deepEqual(r, { ano: 2026, bimestre: 5, capitalizacao: { TotalReceitasRPPS: 150, TotalDasDespesasRPPS: 100 }, reparticao: null })
})
test('busca de município ignora acento', () => {
  assert.equal(M.procura('goiania')[0].ibge, 5208707); assert.equal(M.procura('santo antonio do descoberto')[0].ibge, 5219753); assert.deepEqual(M.procura('xyzxyz'), [])
})
test('coleta por município: fontes, divisão de período, falha preserva dados', async () => {
  const ano = new Date().getFullYear(), pedidos = []
  let cair = false
  const busca = async (u) => {
    const url = new URL(u), q = url.searchParams; pedidos.push(u)
    if (cair) return new Response('x', { status: 500 })
    if (url.pathname.endsWith('RPPS_CRP')) return Response.json({ data: [{ nr_crp: 'C1', ds_situacao: 'JUDICIAL', dt_emissao: '01/01/2020', dt_validade: '01/07/2020' }] })
    if (url.pathname.endsWith('DIPR')) return Response.json({ data: [{ nr_cnpj_orgao: 8948407000157, no_orgao: 'INSTITUTO DE PREVIDÊNCIA' }] })
    if (url.host.includes('cadprev') || url.host.includes('trabalho')) return Response.json({ data: [] })
    if (url.host.includes('tesouro')) return Response.json({ items: q.get('an_exercicio') === String(ano - 1) ? [{ exercicio: ano - 1, periodo: 6, cod_conta: 'TotalReceitasRPPSPrevidenciario', coluna: 'RECEITAS REALIZADAS ATÉ O BIMESTRE (b)', valor: 10 }] : [] })
    const [de, ate] = [q.get('dataInicial'), q.get('dataFinal')]
    if (de.endsWith('0101') && ate.slice(4, 6) > '03') return new Response('x', { status: 500 }) // semestre falha, trimestre funciona
    if (q.get('cnpjOrgao') !== '08948407000157' || de !== `${ano}0101`) return new Response(null, { status: 204 })
    return Response.json({ totalPaginas: 1, data: [{ numeroControlePNCP: `08948407000157-2-000001/${ano}`, anoContrato: ano, numeroContratoEmpenho: '7', orgaoEntidade: { razaoSocial: 'GOIANIAPREV' }, unidadeOrgao: { nomeUnidade: 'Sede' }, tipoContrato: { nome: 'Empenho' }, tipoPessoa: 'PF', niFornecedor: '12345678901', nomeRazaoSocialFornecedor: 'Fulana <i> 12345678901', objetoContrato: 'Obj 123.456.789-01', valorGlobal: 3, dataAssinatura: `${ano}-01-05`, dataPublicacaoPncp: `${ano}-01-06T00:00:00` }] })
  }
  M.inclui(5208707, { coletar: false })
  assert.match(await (await get('/m/5208707')).text(), /Ainda não consultado/)
  await M.coleta(5208707, { busca, pausa: 1 })
  const c = todos('SELECT * FROM contratos_reais'); assert.equal(c.length, 1); assert.equal(c[0].previdencia, 1); assert.equal(c[0].cnpj, '')
  assert.ok(pedidos.some((u) => u.includes(`dataFinal=${ano}0331`)))
  const h = await (await get('/m/5208707')).text()
  assert.match(h, /Vencido/); assert.match(h, /decisão judicial/); assert.match(h, /nr_cnpj_entidade=01612092000123/); assert.match(h, /Fulana &lt;i&gt;/); assert.doesNotMatch(h, /12345678901|123\.456\.789-01/)
  cair = true; assert.ok((await M.coleta(5208707, { busca, pausa: 1 })).length)
  assert.equal(todos('SELECT * FROM contratos_reais').length, 1); assert.match(await (await get('/m/5208707')).text(), /última consulta que funcionou/)
  assert.match(await (await get('/m/5208707/contratos.csv?previdencia=1')).text(), /Fulana/)
  for (const u of ['/m/5208707/contratos?q=obj&ano=' + ano, '/m/5208707/fontes', '/m/adicionar?q=anapolis']) assert.equal((await get(u)).status, 200, u)
})
test('município não incluído, inválido e envio externo', async () => {
  assert.equal((await get('/m/5219753')).status, 404); assert.equal((await get('/m/1234567')).status, 404)
  assert.equal((await get('/')).headers.get('location'), '/m/5208707'); assert.equal((await get('/portais')).status, 200)
  assert.equal((await post('/m/adicionar', { ibge: '5219753' }, null, { origin: 'https://mal.test' })).status, 403)
  assert.equal((await post('/m/adicionar', { ibge: '99' })).status, 400)
})

test('links externos e arquivos abrem em nova guia; menu interno não', async () => {
  let vistos = 0
  for (const u of ['/m/5208707', '/m/5208707/contratos', '/m/5208707/fontes', '/um/', '/um/documentos', '/um/transparencia/pncp']) {
    for (const [a, url] of (await (await get(u)).text()).matchAll(/<a [^>]*href="([^"]*)"[^>]*>/g)) {
      const fora = /^https?:|\/arquivo\//.test(url); if (fora) vistos++
      assert.equal(a.includes('target="_blank" rel="noopener noreferrer"'), fora, `${u}: ${a}`)
      assert.ok((a.match(/ rel=/g) || []).length <= 1, a)
    }
  }
  assert.ok(vistos > 5)
})
