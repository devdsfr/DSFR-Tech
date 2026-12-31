import express, { Router } from 'express'
import { todos, um, roda, insere, atualiza, transacao, audita } from './db.js'
import { html, bruto, reais, numeroBR, centavos, dataBR, dataValida, hoje, slugify, corValida, somaDias } from './html.js'
import { painel, pode, simples, MENU_ADMIN } from './layout.js'
import { entra, sai, usuarioDaSessao, opcoesCookie, limite, PAPEIS, geraHash, confere } from './auth.js'
import { DIMENSOES, ACOES, ITENS, OUTROS, NOME_ITEM, ROMANO, avalia, conferencia, VERSAO_MANUAL, TOLERANCIA } from './progestao.js'
import { TIPOS, niveisDe } from './publico.js'
import { recebe, guarda, apaga, ACEITA } from './upload.js'
import { sincroniza } from './pncp.js'
import { leCSV } from './csv.js'

export const admin = Router()
const manda = (req, res, t, c, a) => res.send(String(painel(req, t, c, a)))
admin.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
admin.use(express.urlencoded({ extended: false, limit: '300kb' }))

/* ---------- Entrada ---------- */
const lim = limite(6, 900e3), limIp = limite(30, 900e3)
const telaLogin = (req, erro = '', email = '') => String(simples(`Painel ${req.fundo.sigla}`, html`${erro ? html`<p class="erro" role="alert">${erro}</p>` : ''}<form class="form" method="post" action="${req.base}/admin/entrar"><label>E-mail<input name="email" type="email" required autocomplete="username" value="${email}"></label><label>Senha<input name="senha" type="password" required autocomplete="current-password"></label><button>Entrar</button></form><p><a href="${req.base}/">Voltar ao site</a></p>`))
admin.get('/entrar', (req, res) => res.send(telaLogin(req)))
admin.post('/entrar', async (req, res) => {
  const email = String(req.body?.email || '').slice(0, 150), senha = String(req.body?.senha || '').slice(0, 200)
  const k = `${req.fundo.id}|${req.ip}|${email.toLowerCase()}`
  if (lim.bloqueado(k) || limIp.bloqueado(req.ip)) return res.status(429).send(telaLogin(req, 'Muitas tentativas. Aguarde 15 minutos.', email))
  const r = await entra(req.fundo.id, email, senha)
  if (!r) { lim.conta(k); limIp.conta(req.ip); return res.status(401).send(telaLogin(req, 'E-mail ou senha incorretos.', email)) }
  lim.limpa(k)
  audita(req.fundo.id, r.u.nome, 'Entrou no painel')
  res.cookie('sessao', r.token, opcoesCookie(req)).redirect(303, req.base + '/admin')
})
admin.use((req, res, next) => {
  req.usuario = usuarioDaSessao(req)
  if (!req.usuario) return res.redirect(303, req.base + '/admin/entrar')
  next()
})
admin.post('/sair', (req, res) => { sai(req); const { maxAge, ...o } = opcoesCookie(req); res.clearCookie('sessao', o).redirect(303, req.base + '/admin/entrar') })
const exige = (papeis) => (req, res, next) => pode(req.usuario, papeis) ? next() : (res.status(403), manda(req, res, 'Sem acesso', html`<p>Seu perfil não inclui esta área. Peça acesso a um administrador.</p>`))
const papeisDe = (h) => MENU_ADMIN.find((m) => m[0] === h)[2]

/* ---------- Início ---------- */
const checagem = (f) => conferencia(Object.fromEntries(todos('SELECT item,max(referencia) r FROM documentos WHERE fundo_id=? AND publicado=1 GROUP BY item', f.id).map((x) => [x.item, x.r])), f.nivel_meta, hoje())
admin.get('/', (req, res) => {
  const f = req.fundo, dia = hoje(), em60 = somaDias(dia, 60), p = []
  const add = (papeis, h, t, urgente) => pode(req.usuario, papeis) && p.push({ h, t, urgente })
  for (const c of checagem(f)) if (c.situacao !== 'ok') add(papeisDe('/documentos'), '/documentos/novo?item=' + c.id, c.situacao === 'falta' ? `Publicar: ${c.nome}` : `Atualizar: ${c.nome} (venceu em ${dataBR(c.vence)})`, c.situacao === 'vencido')
  for (const m of todos('SELECT * FROM manifestacoes WHERE fundo_id=? AND resposta IS NULL ORDER BY prazo', f.id)) add(['ouvidoria'], '/ouvidoria/' + m.id, `Responder até ${dataBR(m.prazo)}: ${m.assunto}`, m.prazo <= somaDias(dia, 5))
  for (const c of todos('SELECT * FROM contratos WHERE fundo_id=? AND fim BETWEEN ? AND ? ORDER BY fim', f.id, dia, em60)) add(['financeiro'], '/contratos/' + c.id, `Contrato ${c.numero} termina em ${dataBR(c.fim)}`)
  for (const m of todos('SELECT * FROM membros WHERE fundo_id=? AND (mandato_fim BETWEEN ? AND ? OR certificacao_fim BETWEEN ? AND ?)', f.id, dia, em60, dia, em60)) add(papeisDe('/membros'), '/membros/' + m.id, `${m.nome}: mandato ou certificação vence em até 60 dias`)
  for (const a of todos('SELECT * FROM acoes WHERE fundo_id=? AND nivel<? AND prazo<>\'\' AND prazo<?', f.id, f.nivel_meta, dia)) add(['controle'], '/pro-gestao/' + a.codigo, `Pró-Gestão ${a.codigo} passou do prazo (${dataBR(a.prazo)})`, true)
  if (f.pncp_erro) add([], '/fundo', 'A busca de contratos no PNCP falhou na última tentativa. O sistema tenta de novo a cada 15 minutos')
  p.sort((a, b) => !!b.urgente - !!a.urgente)
  manda(req, res, 'Início', html`<h2>${p.length ? `${p.length} ${p.length === 1 ? 'pendência' : 'pendências'}` : 'Nenhuma pendência'}</h2>${p.length ? html`<ul class="pendencias">${p.map((x) => html`<li class="${x.urgente ? 'urgente' : ''}"><a href="${req.base}/admin${x.h}">${x.t}</a>${x.urgente ? html`<span>Urgente</span>` : ''}</li>`)}</ul>` : html`<p>Documentos, ouvidoria, contratos e Pró-Gestão estão em dia.</p>`}`)
})

/* ---------- Cadastros ---------- */
// [campo, rótulo, tipo, { obrig, dica, opcoes }]
const pub = ['publicado', 'Publicar no site', 'bool']
const colegiados = (f) => todos('SELECT id,nome FROM colegiados WHERE fundo_id=? ORDER BY ordem', f.id).map((c) => [String(c.id), c.nome])
const MD = 'Use ## para título, - para lista, **negrito** e [texto](https://endereco) para link.'
const OB = { obrig: true }
const CAD = {
  noticias: { um: 'notícia', ordem: 'data DESC,id DESC', titulo: 'titulo', lista: [['titulo', 'Título'], ['data', 'Data', 'data'], ['publicado', 'No site', 'bool']], slug: true, ver: (x) => '/noticias/' + x.slug,
    campos: [['titulo', 'Título', 'texto', OB], ['resumo', 'Resumo', 'texto'], ['data', 'Data', 'data', { obrig: true, dica: 'Com data futura, a notícia só aparece no dia.' }], ['corpo', 'Texto', 'area', { dica: MD }], pub] },
  paginas: { um: 'página', ordem: 'ordem,titulo', titulo: 'titulo', lista: [['titulo', 'Título'], ['atalho', 'Na página inicial', 'bool'], ['publicado', 'No site', 'bool']], slug: true, ver: (x) => '/p/' + x.slug,
    campos: [['titulo', 'Título', 'texto', OB], ['resumo', 'Resumo', 'texto'], ['corpo', 'Texto', 'area', { dica: MD }], ['ordem', 'Ordem', 'inteiro'], ['atalho', 'Mostrar na página inicial', 'bool'], pub] },
  documentos: { um: 'documento', ordem: 'referencia DESC,id DESC', titulo: 'titulo', arquivo: true, lista: [['titulo', 'Título'], ['item', 'Tipo', 'sel'], ['referencia', 'Referência', 'data'], ['publicado', 'No site', 'bool']], ver: (x) => '/arquivo/' + x.id,
    campos: [['titulo', 'Título', 'texto', OB], ['item', 'Tipo', 'sel', { obrig: true, opcoes: () => [...ITENS, ...OUTROS].map((x) => [x.id, x.nome]) }], ['referencia', 'Data de referência', 'data', { obrig: true, dica: 'Último dia do período que o documento cobre. Ex.: 31/12 para um relatório anual.' }], pub] },
  pagamentos: { um: 'data de pagamento', ordem: 'data DESC', titulo: 'descricao', lista: [['data', 'Data', 'data'], ['descricao', 'Descrição']], campos: [['data', 'Data', 'data', OB], ['descricao', 'Descrição', 'texto', OB]] },
  colegiados: { um: 'conselho', ordem: 'ordem,nome', titulo: 'nome', lista: [['nome', 'Nome'], ['ordem', 'Ordem']], campos: [['nome', 'Nome', 'texto', OB], ['descricao', 'O que faz', 'texto'], ['ordem', 'Ordem', 'inteiro']] },
  membros: { um: 'membro', ordem: 'colegiado_id,id', titulo: 'nome', lista: [['nome', 'Nome'], ['colegiado_id', 'Conselho', 'sel'], ['mandato_fim', 'Mandato até', 'data'], ['certificacao_fim', 'Certificação até', 'data']],
    campos: [['colegiado_id', 'Conselho', 'sel', { obrig: true, opcoes: colegiados }], ['nome', 'Nome', 'texto', OB], ['cargo', 'Função', 'texto'], ['representa', 'Representa', 'texto'], ['mandato_fim', 'Fim do mandato', 'data'], ['certificacao', 'Certificação profissional', 'texto'], ['certificacao_fim', 'Validade da certificação', 'data']] },
  reunioes: { um: 'reunião', ordem: 'data DESC', titulo: 'pauta', lista: [['data', 'Data', 'data'], ['hora', 'Hora'], ['colegiado_id', 'Conselho', 'sel'], ['pauta', 'Pauta']], campos: [['colegiado_id', 'Conselho', 'sel', { obrig: true, opcoes: colegiados }], ['data', 'Data', 'data', OB], ['hora', 'Hora', 'hora'], ['pauta', 'Pauta', 'texto']] },
  lancamentos: { um: 'lançamento', ordem: 'data DESC,id DESC', titulo: 'descricao', importa: true, lista: [['data', 'Data', 'data'], ['tipo', 'Tipo', 'sel'], ['categoria', 'Categoria'], ['descricao', 'Descrição'], ['valor', 'Valor', 'valor']],
    campos: [['tipo', 'Tipo', 'sel', { obrig: true, opcoes: () => [['receita', 'Receita'], ['despesa', 'Despesa']] }], ['data', 'Data', 'data', OB], ['categoria', 'Categoria', 'texto', OB], ['descricao', 'Descrição', 'texto', OB], ['favorecido', 'Favorecido ou origem', 'texto'], ['documento', 'Empenho ou documento', 'texto'], ['valor', 'Valor (R$)', 'valor', OB]] },
  contratos: { um: 'contrato', ordem: 'fim DESC', titulo: 'numero', lista: [['numero', 'Número'], ['contratado', 'Contratado'], ['fim', 'Termina em', 'data'], ['valor', 'Valor', 'valor']],
    campos: [['numero', 'Número', 'texto', OB], ['objeto', 'Objeto', 'texto', OB], ['contratado', 'Contratado', 'texto', OB], ['cnpj', 'CNPJ', 'texto'], ['modalidade', 'Modalidade', 'texto', OB], ['inicio', 'Início', 'data', OB], ['fim', 'Fim', 'data', OB], ['valor', 'Valor (R$)', 'valor', OB], ['link', 'Link no PNCP', 'url']] },
  folha: { um: 'registro da folha', ordem: 'competencia DESC,nome', titulo: 'nome', importa: true, lista: [['competencia', 'Mês'], ['nome', 'Nome'], ['cargo', 'Cargo'], ['bruto', 'Bruto', 'valor']],
    campos: [['competencia', 'Mês', 'mes', OB], ['nome', 'Nome', 'texto', OB], ['cargo', 'Cargo', 'texto', OB], ['vinculo', 'Situação', 'texto', { obrig: true, dica: 'Ex.: Aposentado, Pensionista, Comissionado.' }], ['bruto', 'Valor bruto (R$)', 'valor', OB], ['descontos', 'Descontos (R$)', 'valor']] },
  usuarios: { um: 'usuário', ordem: 'nome', titulo: 'nome', lista: [['nome', 'Nome'], ['email', 'E-mail'], ['papel', 'Perfil', 'sel'], ['ativo', 'Ativo', 'bool']],
    campos: [['nome', 'Nome', 'texto', OB], ['email', 'E-mail', 'email', OB], ['papel', 'Perfil', 'sel', { obrig: true, opcoes: () => Object.entries(PAPEIS) }], ['ativo', 'Pode entrar no painel', 'bool']] },
}
const FUNDO = [['nome', 'Nome completo', 'texto', OB], ['sigla', 'Sigla', 'texto', OB], ['municipio', 'Município', 'texto', OB], ['uf', 'UF', 'texto', OB], ['cnpj', 'CNPJ', 'texto'], ['telefone', 'Telefone', 'texto'], ['email', 'E-mail', 'email'], ['endereco', 'Endereço', 'texto'], ['horario', 'Horário de atendimento', 'texto'],
  ['pncp_cnpj', 'CNPJ para buscar contratos no PNCP', 'cnpj', { dica: 'CNPJ do órgão que publica os contratos, em geral o do município. Vazio desliga a busca automática.' }],
  ['pncp_unidade', 'Código da unidade no PNCP', 'texto', { dica: 'Opcional. Limita aos contratos do fundo. O código aparece antes do nome em "Unidade executora", na página do contrato.' }],
  ['cor', 'Cor principal', 'cor', OB], ['destaque', 'Cor de destaque', 'cor', OB],
  ['nivel_meta', 'Meta no Pró-Gestão', 'sel', { obrig: true, opcoes: () => [1, 2, 3, 4].map((n) => [String(n), 'Nível ' + ROMANO[n]]) }],
  ['nivel_certificado', 'Certificação atual', 'sel', { obrig: true, opcoes: () => [['0', 'Sem certificação'], ...[1, 2, 3, 4].map((n) => [String(n), 'Nível ' + ROMANO[n]])] }],
  ['isp', 'Nota no ISP-RPPS', 'sel', { opcoes: () => [['A', 'A'], ['B', 'B']], dica: 'Só preencha se for A ou B e se a regra transitória do Manual 4.2 valer para o fundo. Ela reduz o mínimo de ações até 14/04/2027, na primeira certificação ou em uma única mudança de nível.' }]]

function le(campos, b, f) {
  const v = {}, erros = []
  for (const [k, r, t, o = {}] of campos) {
    const s = String(b?.[k] ?? '').trim()
    if (t === 'bool') { v[k] = b?.[k] ? 1 : 0; continue }
    if (!s) { if (o.obrig) erros.push(`${r}: preencha este campo.`); v[k] = t === 'valor' || t === 'inteiro' ? 0 : ['data', 'hora', 'texto', 'area', 'email', 'url', 'sel', 'cnpj'].includes(t) ? '' : null; continue }
    v[k] = s
    if (s.length > (t === 'area' ? 100000 : 500)) erros.push(`${r}: texto longo demais.`)
    if (t === 'data' && !dataValida(s)) erros.push(`${r}: data inválida.`)
    if (t === 'mes' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) erros.push(`${r}: use o formato AAAA-MM.`)
    if (t === 'hora' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) erros.push(`${r}: hora inválida.`)
    if (t === 'valor') { v[k] = centavos(s); if (v[k] === null) erros.push(`${r}: valor inválido. Ex.: 1.234,56`) }
    if (t === 'inteiro') { v[k] = Number(s); if (!Number.isInteger(v[k])) erros.push(`${r}: use um número inteiro.`) }
    if (t === 'email') { v[k] = s.toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) erros.push(`${r}: e-mail inválido.`) }
    if (t === 'url' && !/^https?:\/\//i.test(s)) erros.push(`${r}: comece com https://`)
    if (t === 'cnpj') { v[k] = s.replace(/\D/g, ''); if (v[k].length !== 14) erros.push(`${r}: informe os 14 números.`) }
    if (t === 'cor' && !corValida(s)) erros.push(`${r}: cor inválida.`)
    if (t === 'sel' && !o.opcoes(f).some(([c]) => c === s)) erros.push(`${r}: escolha uma opção da lista.`)
  }
  return { v, erros }
}
const caixaErros = (e) => e.length ? html`<div class="erro" role="alert"><p>Nada foi salvo. Corrija:</p><ul>${e.map((x) => html`<li>${x}</li>`)}</ul></div>` : ''
function campo(f, [k, r, t, o = {}], x) {
  let v = x[k]
  if (t === 'valor' && typeof v === 'number') v = numeroBR(v)
  const dica = o.dica ? html`<small>${o.dica}</small>` : '', ob = bruto(o.obrig ? ' required' : '')
  if (t === 'bool') return html`<label class="marca"><input type="checkbox" name="${k}" value="1"${bruto(v ? ' checked' : '')}>${r}</label>`
  if (t === 'area') return html`<label>${r}${dica}<textarea name="${k}" rows="16">${v}</textarea></label>`
  if (t === 'sel') return html`<label>${r}${dica}<select name="${k}"${ob}><option value="">${o.obrig ? 'Escolha' : 'Não informado'}</option>${o.opcoes(f).map(([c, n]) => html`<option value="${c}"${bruto(c === String(v ?? '') ? ' selected' : '')}>${n}</option>`)}</select></label>`
  const tipo = { data: 'date', hora: 'time', email: 'email', url: 'url', cor: 'color', mes: 'month', inteiro: 'number' }[t] || 'text'
  return html`<label>${r}${dica}<input name="${k}" type="${tipo}" value="${v}"${ob}${bruto(t === 'valor' ? ' inputmode="decimal"' : '')}></label>`
}
const slugLivre = (tab, f, titulo) => { const b = slugify(titulo); let s = b, i = 2; while (um(`SELECT 1 x FROM ${tab} WHERE fundo_id=? AND slug=?`, f.id, s)) s = `${b}-${i++}`; return s }

for (const [tab, C] of Object.entries(CAD)) {
  const r = Router(); admin.use('/' + tab, exige(papeisDe('/' + tab)), r)
  const url = (req, s = '') => `${req.base}/admin/${tab}${s}`
  const acha = (req) => um(`SELECT * FROM ${tab} WHERE fundo_id=? AND id=?`, req.fundo.id, Number(req.params.id) || 0)
  const T = C.um[0].toUpperCase() + C.um.slice(1)
  const form = (req, x, erros = []) => html`${caixaErros(erros)}<form class="form" method="post" action="${url(req, x.id ? '/' + x.id : '')}"${bruto(C.arquivo ? ' enctype="multipart/form-data"' : '')}>${C.campos.map((c) => campo(req.fundo, c, x))}
${C.arquivo ? html`<label>${x.id ? 'Trocar o arquivo' : 'Arquivo'}<small>${x.id ? `Atual: ${x.nome_original}. ` : ''}PDF, Word, Excel, ODT, ODS, CSV ou imagem, até 20 MB.</small><input type="file" name="arquivo" accept="${ACEITA}"${bruto(x.id ? '' : ' required')}></label>` : ''}
${tab === 'usuarios' ? html`<label>${x.id ? 'Nova senha' : 'Senha'}<small>Pelo menos 12 caracteres.${x.id ? ' Deixe em branco para manter a atual.' : ''}</small><input name="senha" type="password" minlength="12" autocomplete="new-password"${bruto(x.id ? '' : ' required')}></label>` : ''}
<div class="botoes"><button>Salvar</button><a href="${url(req)}">Cancelar</a>${x.id && tab !== 'usuarios' ? html`<a class="perigo" href="${url(req, `/${x.id}/excluir`)}">Excluir</a>` : ''}</div></form>`

  r.get('/', (req, res) => {
    const pg = Math.max(1, parseInt(req.query.pagina) || 1), POR = 50
    const n = um(`SELECT count(*) n FROM ${tab} WHERE fundo_id=?`, req.fundo.id).n
    const ls = todos(`SELECT * FROM ${tab} WHERE fundo_id=? ORDER BY ${C.ordem} LIMIT ${POR} OFFSET ?`, req.fundo.id, (pg - 1) * POR)
    const op = Object.fromEntries(C.campos.filter((c) => c[2] === 'sel').map((c) => [c[0], Object.fromEntries(c[3].opcoes(req.fundo))]))
    const cel = (x, [k, , t]) => t === 'data' ? dataBR(x[k]) : t === 'valor' ? reais(x[k]) : t === 'bool' ? (x[k] ? 'Sim' : 'Não') : t === 'sel' ? op[k][x[k]] : x[k]
    manda(req, res, MENU_ADMIN.find((m) => m[0] === '/' + tab)[1], html`${n ? html`<div class="rola"><table><thead><tr>${C.lista.map(([, c, t]) => html`<th class="${t === 'valor' ? 'n' : ''}">${c}</th>`)}${C.ver ? html`<th></th>` : ''}</tr></thead><tbody>${ls.map((x) => html`<tr>${C.lista.map((c, i) => html`<td class="${c[2] === 'valor' ? 'n' : ''}">${i ? cel(x, c) : html`<a href="${url(req, '/' + x.id)}">${cel(x, c) || 'Abrir'}</a>`}</td>`)}${C.ver ? html`<td>${x.publicado ? html`<a href="${req.base}${C.ver(x)}">Ver</a>` : ''}</td>` : ''}</tr>`)}</tbody></table></div>` : html`<p>Nada cadastrado ainda.</p>`}
${n > POR ? html`<nav class="paginas">${pg > 1 ? html`<a href="?pagina=${pg - 1}">Anterior</a>` : ''}<span>Página ${pg} de ${Math.ceil(n / POR)}</span>${pg * POR < n ? html`<a href="?pagina=${pg + 1}">Próxima</a>` : ''}</nav>` : ''}`,
    html`<div class="botoes">${C.importa ? html`<a href="${url(req, '/importar')}">Importar planilha</a>` : ''}<a class="botao" href="${url(req, '/novo')}">Cadastrar ${C.um}</a></div>`)
  })
  r.get('/novo', (req, res) => manda(req, res, `Cadastrar ${C.um}`, form(req, { data: tab === 'noticias' ? hoje() : '', item: req.query.item, ativo: 1 })))

  if (C.importa) {
    const cab = C.campos.map((c) => c[0])
    const tela = (req, erros = []) => html`${caixaErros(erros)}<p>Envie um CSV separado por ponto e vírgula, com esta primeira linha:</p><pre>${cab.join(';')}</pre><p>Datas no formato 31/12/2026 e valores como 1.234,56. ${tab === 'folha' ? 'O mês vai como 12/2026. ' : ''}Se alguma linha tiver erro, nada é importado.</p><form class="form" method="post" enctype="multipart/form-data"><label>Arquivo CSV<input type="file" name="arquivo" accept=".csv" required></label><div class="botoes"><button>Importar</button><a href="${url(req)}">Cancelar</a></div></form>`
    r.get('/importar', (req, res) => manda(req, res, 'Importar planilha', tela(req)))
    r.post('/importar', recebe, (req, res) => {
      const falha = (e) => { res.status(400); manda(req, res, 'Importar planilha', tela(req, e)) }
      if (!req.file) return falha(['Escolha um arquivo.'])
      let txt = req.file.buffer.toString('utf8')
      if (txt.includes('\ufffd')) txt = req.file.buffer.toString('latin1') // CSV salvo pelo Excel em ANSI
      const [c, ...ls] = leCSV(txt)
      if (!c || cab.some((k, i) => c[i]?.toLowerCase() !== k)) return falha([`A primeira linha precisa ser: ${cab.join(';')}`])
      if (!ls.length) return falha(['O arquivo não tem linhas para importar.'])
      const erros = [], ok = []
      ls.forEach((l, i) => {
        const b = Object.fromEntries(cab.map((k, j) => [k, l[j] ?? '']))
        if (b.data) b.data = b.data.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, '$3-$2-$1')
        if (b.competencia) b.competencia = b.competencia.replace(/^(\d{2})\/(\d{4})$/, '$2-$1')
        if (b.tipo) b.tipo = b.tipo.toLowerCase()
        const x = le(C.campos, b, req.fundo); ok.push(x.v)
        x.erros.forEach((e) => erros.push(`Linha ${i + 2}. ${e}`))
      })
      if (erros.length) return falha(erros.length > 20 ? [...erros.slice(0, 20), `E mais ${erros.length - 20} erros.`] : erros)
      transacao(() => ok.forEach((v) => insere(tab, { fundo_id: req.fundo.id, ...v })))
      audita(req.fundo.id, req.usuario.nome, `Importou ${ok.length} registros`, MENU_ADMIN.find((m) => m[0] === '/' + tab)[1])
      res.redirect(303, url(req, '?ok=importado'))
    })
  }

  r.get('/:id', (req, res, next) => { const x = acha(req); x ? manda(req, res, x[C.titulo] || T, form(req, x)) : next() })
  const salva = async (req, res, next) => {
    const antes = req.params.id ? acha(req) : null
    if (req.params.id && !antes) return next()
    const { v, erros } = le(C.campos, req.body, req.fundo)
    if (v.inicio && v.fim && v.fim < v.inicio) erros.push('Fim: precisa ser depois do início.')
    if (tab === 'usuarios') {
      const s = String(req.body?.senha || '')
      if (!antes && !s) erros.push('Senha: preencha este campo.')
      if (s && (s.length < 12 || s.length > 200)) erros.push('Senha: use pelo menos 12 caracteres.')
      if (um('SELECT id FROM usuarios WHERE fundo_id=? AND email=? AND id<>?', req.fundo.id, v.email || '', antes?.id || 0)) erros.push('E-mail: já existe um usuário com este e-mail.')
      if (antes?.papel === 'admin' && antes.ativo && (v.papel !== 'admin' || !v.ativo) && um("SELECT count(*) n FROM usuarios WHERE fundo_id=? AND papel='admin' AND ativo=1", req.fundo.id).n < 2) erros.push('Este é o único administrador ativo. Cadastre outro antes de mudar.')
      if (!erros.length && s) v.senha = await geraHash(s)
    }
    if (C.arquivo && !req.file && !antes) erros.push('Arquivo: escolha um arquivo.')
    let velho
    if (C.arquivo && req.file && !erros.length) { try { Object.assign(v, guarda(req.fundo.id, req.file)); velho = antes?.arquivo } catch (e) { erros.push('Arquivo: ' + e.message) } }
    if (erros.length) { res.status(400); return manda(req, res, antes ? antes[C.titulo] || T : `Cadastrar ${C.um}`, form(req, { ...antes, ...v, id: antes?.id }, erros)) }
    if (antes) {
      atualiza(tab, req.fundo.id, antes.id, v)
      if (tab === 'usuarios' && (v.senha || !v.ativo || v.papel !== antes.papel)) roda('DELETE FROM sessoes WHERE usuario_id=?', antes.id)
      if (velho) apaga(velho)
    } else insere(tab, { fundo_id: req.fundo.id, ...(C.slug ? { slug: slugLivre(tab, req.fundo, v.titulo) } : {}), ...v })
    audita(req.fundo.id, req.usuario.nome, antes ? `Alterou ${C.um}` : `Cadastrou ${C.um}`, String(v[C.titulo] || ''))
    res.redirect(303, url(req, '?ok=salvo'))
  }
  const meio = C.arquivo ? [recebe] : []
  r.post('/', ...meio, salva)
  r.post('/:id', ...meio, salva)
  if (tab === 'usuarios') continue // usuário não se exclui: desativa, para manter o histórico
  const presos = (x) => tab === 'colegiados' && um('SELECT (SELECT count(*) FROM membros WHERE colegiado_id=?)+(SELECT count(*) FROM reunioes WHERE colegiado_id=?) n', x.id, x.id).n
  r.get('/:id/excluir', (req, res, next) => {
    const x = acha(req); if (!x) return next()
    manda(req, res, `Excluir ${C.um}`, presos(x) ? html`<p>Exclua antes os membros e as reuniões de <strong>${x.nome}</strong>.</p><a href="${url(req)}">Voltar</a>` : html`<p>Excluir <strong>${x[C.titulo] || T}</strong>? Não dá para desfazer.</p><form method="post" class="botoes"><button class="perigo">Excluir ${C.um}</button><a href="${url(req, '/' + x.id)}">Cancelar</a></form>`)
  })
  r.post('/:id/excluir', (req, res, next) => {
    const x = acha(req); if (!x) return next()
    if (presos(x)) return res.redirect(303, url(req, `/${x.id}/excluir`))
    roda(`DELETE FROM ${tab} WHERE fundo_id=? AND id=?`, req.fundo.id, x.id)
    if (x.arquivo) apaga(x.arquivo)
    audita(req.fundo.id, req.usuario.nome, `Excluiu ${C.um}`, String(x[C.titulo] || ''))
    res.redirect(303, url(req, '?ok=excluido'))
  })
}

/* ---------- Pró-Gestão ---------- */
const pg = Router(); admin.use('/pro-gestao', exige(['controle']), pg)
pg.get('/', (req, res) => {
  const f = req.fundo, u = req.base + '/admin', nv = niveisDe(f.id), a = avalia(nv, f.isp), m = a.porNivel[f.nivel_meta - 1]
  const det = Object.fromEntries(todos('SELECT * FROM acoes WHERE fundo_id=?', f.id).map((x) => [x.codigo, x]))
  const ev = Object.fromEntries(todos('SELECT codigo,count(*) n FROM evidencias WHERE fundo_id=? GROUP BY codigo', f.id).map((x) => [x.codigo, x.n]))
  const cs = checagem(f)
  manda(req, res, 'Pró-Gestão', html`<p class="resumo">${m.atinge ? html`O fundo já reúne as condições do <strong>nível ${ROMANO[f.nivel_meta]}</strong>, segundo esta autoavaliação.` : html`Para o <strong>nível ${ROMANO[f.nivel_meta]}</strong> ${m.minimo > m.cumpridas ? `faltam ${m.minimo - m.cumpridas} ações` : 'o número mínimo de ações foi alcançado'}${m.faltamEssenciais.length ? `, e ${m.faltamEssenciais.length} das 13 essenciais ainda estão pendentes` : ''}.`}</p>
<table class="niveis"><thead><tr><th>Nível</th><th>Ações cumpridas</th><th>Mínimo</th><th>Essenciais pendentes</th><th>Situação</th></tr></thead><tbody>${a.porNivel.map((n) => html`<tr class="${n.nivel === f.nivel_meta ? 'meta' : ''}"><th scope="row">${ROMANO[n.nivel]}${n.nivel === f.nivel_meta ? ' (meta)' : ''}</th><td><progress max="${ACOES.length}" value="${n.cumpridas}"></progress> ${n.cumpridas} de ${ACOES.length}</td><td>${n.minimo}</td><td>${n.faltamEssenciais.map((x) => x.codigo).join(', ') || 'Nenhuma'}</td><td>${n.atinge ? html`<span class="ok">Atende</span>` : 'Não atende'}</td></tr>`)}</tbody></table>
${DIMENSOES.map((d) => html`<h2>${d.nome}</h2><div class="rola"><table><thead><tr><th>Ação</th><th>Nível cumprido</th><th>Responsável</th><th>Prazo</th><th class="n">Evidências</th></tr></thead><tbody>${d.acoes.map((x) => { const y = det[x.codigo] || {}, falta = (y.nivel || 0) < f.nivel_meta; return html`<tr><td><a href="${u}/pro-gestao/${x.codigo}">${x.codigo} ${x.nome}</a>${x.essencial ? html` <small class="essencial">Essencial</small>` : ''}</td><td>${y.nivel ? html`<span class="${falta ? 'parcial' : 'ok'}">${ROMANO[y.nivel]}</span>` : 'Nenhum'}</td><td>${y.responsavel}</td><td class="${falta && y.prazo && y.prazo < hoje() ? 'atraso' : ''}">${dataBR(y.prazo)}</td><td class="n">${ev[x.codigo] || 0}</td></tr>` })}</tbody></table></div>`)}
<h2 id="transparencia">Documentos exigidos no site (ação 2.8)</h2><p>Calculado pelos documentos publicados. Um documento periódico vence ${TOLERANCIA} dias depois do fim do período seguinte. Esses ${TOLERANCIA} dias são uma folga deste sistema, não do Manual.</p>
<div class="rola"><table><thead><tr><th>Documento</th><th>Periodicidade</th><th>Mais recente</th><th>Situação</th></tr></thead><tbody>${cs.map((c) => html`<tr><td>${c.nome}</td><td>${{ 1: 'Mensal', 3: 'Trimestral', 6: 'Semestral', 12: 'Anual' }[c.periodo] || 'Manter atualizado'}</td><td>${dataBR(c.ref)}</td><td>${c.situacao === 'ok' ? html`<span class="ok">Em dia</span>` : html`<a class="atraso" href="${u}/documentos/novo?item=${c.id}">${c.situacao === 'falta' ? 'Falta publicar' : `Venceu em ${dataBR(c.vence)}`}</a>`}</td></tr>`)}</tbody></table></div>
<p><small>Autoavaliação com base no Manual do Pró-Gestão RPPS versão ${VERSAO_MANUAL}. A certificação oficial depende de auditoria por entidade habilitada.</small></p>`)
})
const PG = [['nivel', 'Nível cumprido hoje', 'sel', { obrig: true, dica: 'Confira no Manual o que cada nível exige desta ação. Cumprir um nível inclui os anteriores.', opcoes: () => [['0', 'Nenhum'], ...[1, 2, 3, 4].map((n) => [String(n), 'Nível ' + ROMANO[n]])] }], ['responsavel', 'Responsável', 'texto'], ['prazo', 'Prazo para a meta', 'data'], ['notas', 'O que falta fazer', 'area']]
const telaAcao = (req, a, x, erros = []) => {
  const id = req.fundo.id, u = `${req.base}/admin/pro-gestao/${a.codigo}`
  const ev = todos('SELECT e.id,d.id doc,d.titulo,d.referencia FROM evidencias e JOIN documentos d ON d.id=e.documento_id WHERE e.fundo_id=? AND e.codigo=? ORDER BY d.referencia DESC', id, a.codigo)
  const ds = todos('SELECT id,titulo,referencia FROM documentos WHERE fundo_id=? AND id NOT IN (SELECT documento_id FROM evidencias WHERE fundo_id=? AND codigo=?) ORDER BY referencia DESC LIMIT 500', id, id, a.codigo)
  return html`<p><a href="${req.base}/admin/pro-gestao">Voltar ao Pró-Gestão</a></p>${caixaErros(erros)}<div class="lado"><form class="form" method="post" action="${u}">${PG.map((c) => campo(req.fundo, c, { nivel: 0, ...x }))}<div class="botoes"><button>Salvar</button></div></form>
<section><h2>Evidências</h2>${ev.length ? html`<ul class="evidencias">${ev.map((e) => html`<li><a href="${req.base}/arquivo/${e.doc}">${e.titulo}</a> <small>${dataBR(e.referencia)}</small><form method="post" action="${u}/evidencia/${e.id}/remover"><button class="texto">Remover</button></form></li>`)}</ul>` : html`<p>Nenhum documento vinculado.</p>`}
<form class="form" method="post" action="${u}/evidencia"><label>Vincular documento<select name="documento" required><option value="">Escolha</option>${ds.map((d) => html`<option value="${d.id}">${d.titulo} (${dataBR(d.referencia)})</option>`)}</select></label><button>Vincular</button></form><p><small>O documento precisa estar em <a href="${req.base}/admin/documentos">Documentos</a>. Ele pode ficar fora do site.</small></p></section></div>`
}
pg.param('codigo', (req, res, next, c) => { req.acao = ACOES.find((a) => a.codigo === c); req.acao ? next() : next('route') })
pg.get('/:codigo', (req, res) => manda(req, res, `${req.acao.codigo} ${req.acao.nome}`, telaAcao(req, req.acao, um('SELECT * FROM acoes WHERE fundo_id=? AND codigo=?', req.fundo.id, req.acao.codigo))))
pg.post('/:codigo', (req, res) => {
  const { v, erros } = le(PG, req.body, req.fundo), a = req.acao
  if (erros.length) { res.status(400); return manda(req, res, `${a.codigo} ${a.nome}`, telaAcao(req, a, v, erros)) }
  roda('INSERT INTO acoes (fundo_id,codigo,nivel,responsavel,prazo,notas) VALUES (?,?,?,?,?,?) ON CONFLICT (fundo_id,codigo) DO UPDATE SET nivel=excluded.nivel,responsavel=excluded.responsavel,prazo=excluded.prazo,notas=excluded.notas', req.fundo.id, a.codigo, Number(v.nivel), v.responsavel, v.prazo, v.notas)
  audita(req.fundo.id, req.usuario.nome, `Atualizou a ação ${a.codigo}`, `Nível ${ROMANO[v.nivel] || 'nenhum'}`)
  res.redirect(303, `${req.base}/admin/pro-gestao?ok=salvo`)
})
pg.post('/:codigo/evidencia', (req, res) => {
  const d = um('SELECT * FROM documentos WHERE fundo_id=? AND id=?', req.fundo.id, Number(req.body?.documento) || 0)
  if (d) { roda('INSERT OR IGNORE INTO evidencias (fundo_id,codigo,documento_id) VALUES (?,?,?)', req.fundo.id, req.acao.codigo, d.id); audita(req.fundo.id, req.usuario.nome, `Vinculou evidência à ação ${req.acao.codigo}`, d.titulo) }
  res.redirect(303, `${req.base}/admin/pro-gestao/${req.acao.codigo}${d ? '?ok=salvo' : ''}`)
})
pg.post('/:codigo/evidencia/:id/remover', (req, res) => {
  if (roda('DELETE FROM evidencias WHERE fundo_id=? AND codigo=? AND id=?', req.fundo.id, req.acao.codigo, Number(req.params.id) || 0).changes) audita(req.fundo.id, req.usuario.nome, `Removeu evidência da ação ${req.acao.codigo}`)
  res.redirect(303, `${req.base}/admin/pro-gestao/${req.acao.codigo}`)
})

/* ---------- Ouvidoria ---------- */
const ouv = Router(); admin.use('/ouvidoria', exige(['ouvidoria']), ouv)
ouv.get('/', (req, res) => {
  const ls = todos('SELECT * FROM manifestacoes WHERE fundo_id=? ORDER BY resposta IS NOT NULL, prazo LIMIT 500', req.fundo.id)
  manda(req, res, 'Ouvidoria', ls.length ? html`<div class="rola"><table><thead><tr><th>Assunto</th><th>Tipo</th><th>Recebida</th><th>Prazo</th><th>Situação</th></tr></thead><tbody>${ls.map((m) => html`<tr><td><a href="${req.base}/admin/ouvidoria/${m.id}">${m.assunto}</a></td><td>${TIPOS[m.tipo]}</td><td>${dataBR(m.criado)}</td><td class="${!m.resposta && m.prazo < hoje() ? 'atraso' : ''}">${dataBR(m.prazo)}</td><td>${m.resposta ? html`<span class="ok">Respondida</span>` : 'Aguardando'}</td></tr>`)}</tbody></table></div>` : html`<p>Nenhuma mensagem recebida.</p>`)
})
const daOuv = (req) => um('SELECT * FROM manifestacoes WHERE fundo_id=? AND id=?', req.fundo.id, Number(req.params.id) || 0)
const telaOuv = (req, m, erros = []) => html`<p><a href="${req.base}/admin/ouvidoria">Voltar à lista</a></p>${caixaErros(erros)}<dl class="ficha"><dt>Protocolo</dt><dd>${m.protocolo}</dd><dt>Tipo</dt><dd>${TIPOS[m.tipo]}</dd><dt>Nome</dt><dd>${m.nome || 'Não informado'}</dd><dt>E-mail</dt><dd>${m.email || 'Não informado'}</dd><dt>Prazo</dt><dd>${dataBR(m.prazo)}</dd></dl><p class="pre">${m.mensagem}</p><form class="form" method="post"><label>Resposta<small>Aparece para quem consultar com o protocolo e a chave. O sistema não envia e-mail.</small><textarea name="resposta" rows="10" required>${m.resposta}</textarea></label><button>${m.resposta ? 'Alterar resposta' : 'Responder'}</button></form>`
ouv.get('/:id', (req, res, next) => { const m = daOuv(req); m ? manda(req, res, m.assunto, telaOuv(req, m)) : next() })
ouv.post('/:id', (req, res, next) => {
  const m = daOuv(req), r = String(req.body?.resposta || '').trim()
  if (!m) return next()
  if (!r || r.length > 20000) { res.status(400); return manda(req, res, m.assunto, telaOuv(req, m, ['Resposta: escreva até 20 mil caracteres.'])) }
  atualiza('manifestacoes', req.fundo.id, m.id, { resposta: r, respondido: m.respondido || hoje() })
  audita(req.fundo.id, req.usuario.nome, 'Respondeu à ouvidoria', m.protocolo)
  res.redirect(303, req.base + '/admin/ouvidoria?ok=respondido')
})

/* ---------- Fundo, senha e histórico ---------- */
const telaFundo = (req, x, e = []) => html`${caixaErros(e)}<form class="form" method="post">${FUNDO.map((c) => campo(req.fundo, c, x))}<div class="botoes"><button>Salvar</button></div></form>`
admin.get('/fundo', exige([]), (req, res) => manda(req, res, 'Dados do fundo', telaFundo(req, req.fundo)))
admin.post('/fundo', exige([]), (req, res) => {
  const { v, erros } = le(FUNDO, req.body, req.fundo)
  if (!erros.length) {
    const k = Object.keys(v)
    roda(`UPDATE fundos SET ${k.map((c) => c + '=?').join(',')} WHERE id=?`, ...k.map((c) => c.startsWith('nivel') ? Number(v[c]) : v[c]), req.fundo.id)
    if (v.pncp_cnpj !== req.fundo.pncp_cnpj || v.pncp_unidade !== req.fundo.pncp_unidade) {
      roda('DELETE FROM contratos_pncp WHERE fundo_id=?', req.fundo.id)
      roda('UPDATE fundos SET pncp_ok=NULL,pncp_erro=NULL WHERE id=?', req.fundo.id)
      sincroniza(req.fundo.id).catch((e) => console.error('PNCP:', e))
    }
    audita(req.fundo.id, req.usuario.nome, 'Alterou os dados do fundo')
    return res.redirect(303, req.base + '/admin/fundo?ok=salvo')
  }
  res.status(400); manda(req, res, 'Dados do fundo', telaFundo(req, v, erros))
})
const telaSenha = (e = []) => html`${caixaErros(e)}<form class="form" method="post"><label>Senha atual<input type="password" name="atual" required autocomplete="current-password"></label><label>Nova senha<small>Pelo menos 12 caracteres.</small><input type="password" name="nova" required minlength="12" autocomplete="new-password"></label><button>Trocar senha</button></form>`
admin.get('/senha', (req, res) => manda(req, res, 'Trocar senha', telaSenha()))
admin.post('/senha', async (req, res) => {
  const nova = String(req.body?.nova || ''), k = 'senha|' + req.usuario.id, e = []
  if (lim.bloqueado(k)) e.push('Muitas tentativas. Aguarde 15 minutos.')
  else if (!await confere(String(req.body?.atual || '').slice(0, 200), req.usuario.senha)) { lim.conta(k); e.push('Senha atual: não confere.') }
  if (nova.length < 12 || nova.length > 200) e.push('Nova senha: use pelo menos 12 caracteres.')
  if (e.length) { res.status(400); return manda(req, res, 'Trocar senha', telaSenha(e)) }
  atualiza('usuarios', req.fundo.id, req.usuario.id, { senha: await geraHash(nova) })
  roda('DELETE FROM sessoes WHERE usuario_id=?', req.usuario.id)
  audita(req.fundo.id, req.usuario.nome, 'Trocou a própria senha')
  res.redirect(303, req.base + '/admin/entrar')
})
admin.get('/historico', exige([]), (req, res) => {
  const f = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })
  manda(req, res, 'Histórico', html`<p>Últimas 300 alterações feitas no painel.</p><div class="rola"><table><thead><tr><th>Quando</th><th>Quem</th><th>O que fez</th><th>Detalhe</th></tr></thead><tbody>${todos('SELECT * FROM auditoria WHERE fundo_id=? ORDER BY id DESC LIMIT 300', req.fundo.id).map((a) => html`<tr><td>${f.format(new Date(a.quando))}</td><td>${a.usuario}</td><td>${a.acao}</td><td>${a.detalhe}</td></tr>`)}</tbody></table></div>`)
})
admin.use((req, res) => { res.status(404); manda(req, res, 'Página não encontrada', html`<p>Escolha uma opção no menu.</p>`) })
