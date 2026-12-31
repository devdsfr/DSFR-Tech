import express, { Router } from 'express'
import crypto from 'node:crypto'
import { todos, um, insere } from './db.js'
import { html, markdown, reais, numeroBR, hoje, dataBR, dataExtenso, semana, somaDias, semAcento, tamanho, MESES, bruto } from './html.js'
import { site } from './layout.js'
import { DIMENSOES, ACOES, ROMANO, ITENS, OUTROS, NOME_ITEM, avalia, VERSAO_MANUAL } from './progestao.js'
import { geraCSV } from './csv.js'
import { caminho } from './upload.js'
import { usuarioDaSessao, limite } from './auth.js'

export const publico = Router()
const manda = (req, res, titulo, corpo, op) => res.send(String(site(req, titulo, corpo, op)))
const naoAchou = (req, res) => { res.status(404); manda(req, res, 'Página não encontrada', html`<h1>Página não encontrada</h1><p>O endereço pode ter mudado. Use a busca no topo ou volte ao <a href="${req.base}/">início</a>.</p>`) }
export const niveisDe = (id) => Object.fromEntries(todos('SELECT codigo,nivel FROM acoes WHERE fundo_id=?', id).map((x) => [x.codigo, x.nivel]))
const linkDoc = (req, d) => html`<li><a href="${req.base}/arquivo/${d.id}">${d.titulo}</a><small>${NOME_ITEM[d.item]}, ${dataBR(d.referencia)}. ${d.nome_original.split('.').pop().toUpperCase()}, ${tamanho(d.tamanho)}</small></li>`
const listaNoticias = (req, ns) => html`<ul class="noticias">${ns.map((n) => html`<li><time datetime="${n.data}">${dataBR(n.data)}</time><div><a href="${req.base}/noticias/${n.slug}">${n.titulo}</a><p>${n.resumo}</p></div></li>`)}</ul>`

function calendario(datas, dia) {
  const prox = datas.find((p) => p.data >= dia)
  return html`<ol class="calendario">${datas.map((p) => html`<li class="${p === prox ? 'proximo' : p.data < dia ? 'pago' : ''}"><span class="mes">${MESES[+p.data.slice(5, 7) - 1].slice(0, 3)}</span><span class="dia">${+p.data.slice(8)}</span><span class="oculto">${p.descricao}${p === prox ? ', próximo pagamento' : p.data < dia ? ', já pago' : ''}</span></li>`)}</ol>`
}

publico.get('/', (req, res) => {
  const f = req.fundo, dia = hoje(), u = req.base
  const prox = um('SELECT * FROM pagamentos WHERE fundo_id=? AND data>=? ORDER BY data LIMIT 1', f.id, dia)
  const ano = (prox?.data || dia).slice(0, 4)
  const datas = todos('SELECT * FROM pagamentos WHERE fundo_id=? AND data LIKE ? ORDER BY data', f.id, ano + '%')
  const atalhos = todos('SELECT * FROM paginas WHERE fundo_id=? AND publicado=1 AND atalho=1 ORDER BY ordem,titulo LIMIT 6', f.id)
  const ns = todos('SELECT * FROM noticias WHERE fundo_id=? AND publicado=1 AND data<=? ORDER BY data DESC,id DESC LIMIT 4', f.id, dia)
  const rs = todos('SELECT r.*,c.nome FROM reunioes r JOIN colegiados c ON c.id=r.colegiado_id WHERE r.fundo_id=? AND r.data>=? ORDER BY r.data LIMIT 3', f.id, dia)
  const ds = todos('SELECT * FROM documentos WHERE fundo_id=? AND publicado=1 ORDER BY referencia DESC,id DESC LIMIT 5', f.id)
  manda(req, res, f.sigla, html`
<section class="pagamento"><div class="faixa"><div class="data">${prox
    ? html`<h1><span>O próximo pagamento cai em</span>${prox.data.slice(8).replace(/^0/, '')} de ${MESES[+prox.data.slice(5, 7) - 1]}, ${semana(prox.data)}</h1><p>${prox.descricao}</p>`
    : html`<h1>${f.nome}</h1><p>As próximas datas de pagamento serão publicadas aqui.</p>`}</div>
${datas.length ? html`<div class="ano"><h2>Pagamentos de ${ano}</h2>${calendario(datas, dia)}</div>` : ''}</div></section>
<div class="faixa"><section class="precisa"><h2>O que você precisa fazer?</h2><ul>${atalhos.map((p) => html`<li><a href="${u}/p/${p.slug}"><strong>${p.titulo}</strong><span>${p.resumo}</span></a></li>`)}<li><a href="${u}/ouvidoria"><strong>Falar com o fundo</strong><span>Dúvida, reclamação ou pedido de informação, com protocolo</span></a></li></ul></section>
<div class="duas"><section><h2>Notícias</h2>${ns.length ? html`${listaNoticias(req, ns)}<p><a href="${u}/noticias">Todas as notícias</a></p>` : html`<p>Ainda não há notícias publicadas.</p>`}</section>
<div><section><h2>Próximas reuniões</h2>${rs.length ? html`<ul class="lista">${rs.map((r) => html`<li><strong>${r.nome}</strong><small>${dataExtenso(r.data)}${r.hora ? ', às ' + r.hora : ''}</small></li>`)}</ul>` : html`<p>Nenhuma reunião marcada.</p>`}</section>
<section><h2>Documentos recentes</h2>${ds.length ? html`<ul class="lista">${ds.map((d) => linkDoc(req, d))}</ul>` : html`<p>Nenhum documento publicado.</p>`}</section></div></div></div>`, { inicio: true })
})

publico.get('/noticias', (req, res) => manda(req, res, 'Notícias', html`<h1>Notícias</h1>${listaNoticias(req, todos('SELECT * FROM noticias WHERE fundo_id=? AND publicado=1 AND data<=? ORDER BY data DESC,id DESC LIMIT 200', req.fundo.id, hoje()))}`))
publico.get('/noticias/:slug', (req, res) => {
  const n = um('SELECT * FROM noticias WHERE fundo_id=? AND slug=? AND publicado=1 AND data<=?', req.fundo.id, req.params.slug, hoje())
  if (!n) return naoAchou(req, res)
  manda(req, res, n.titulo, html`<article class="texto"><h1>${n.titulo}</h1><p class="data"><time datetime="${n.data}">${dataExtenso(n.data)}</time></p>${markdown(n.corpo, req.base)}<p><a href="${req.base}/noticias">Todas as notícias</a></p></article>`, { descricao: n.resumo })
})
publico.get('/p/:slug', (req, res) => {
  const p = um('SELECT * FROM paginas WHERE fundo_id=? AND slug=? AND publicado=1', req.fundo.id, req.params.slug)
  if (!p) return naoAchou(req, res)
  manda(req, res, p.titulo, html`<article class="texto"><h1>${p.titulo}</h1>${markdown(p.corpo, req.base)}</article>`, { descricao: p.resumo })
})

publico.get('/colegiados', (req, res) => {
  const id = req.fundo.id
  const cs = todos('SELECT * FROM colegiados WHERE fundo_id=? ORDER BY ordem,nome', id)
  const ms = todos('SELECT * FROM membros WHERE fundo_id=? ORDER BY id', id)
  const rs = todos('SELECT * FROM reunioes WHERE fundo_id=? AND data>=? ORDER BY data', id, hoje())
  manda(req, res, 'Conselhos e comitê', html`<h1>Conselhos e comitê</h1><p><a href="${req.base}/documentos?item=a">Regimentos internos e atas</a></p>${cs.map((c) => html`<section class="colegiado"><h2>${c.nome}</h2><p>${c.descricao}</p>
<div class="rola"><table><thead><tr><th>Nome</th><th>Função</th><th>Representa</th><th>Mandato até</th><th>Certificação</th></tr></thead><tbody>${ms.filter((m) => m.colegiado_id === c.id).map((m) => html`<tr><td>${m.nome}</td><td>${m.cargo}</td><td>${m.representa}</td><td>${dataBR(m.mandato_fim)}</td><td>${m.certificacao}${m.certificacao_fim ? `, válida até ${dataBR(m.certificacao_fim)}` : ''}</td></tr>`)}</tbody></table></div>
${rs.some((r) => r.colegiado_id === c.id) ? html`<h3>Reuniões marcadas</h3><ul>${rs.filter((r) => r.colegiado_id === c.id).map((r) => html`<li>${dataExtenso(r.data)}${r.hora ? ', às ' + r.hora : ''}${r.pauta ? '. Pauta: ' + r.pauta : ''}</li>`)}</ul>` : ''}</section>`)}`)
})

publico.get('/documentos', (req, res) => {
  const item = NOME_ITEM[req.query.item] ? req.query.item : '', q = String(req.query.q || '').trim().slice(0, 100)
  const ds = todos(`SELECT * FROM documentos WHERE fundo_id=? AND publicado=1 AND (?='' OR item=?) AND semacento(titulo) LIKE ? ORDER BY referencia DESC,id DESC LIMIT 300`, req.fundo.id, item, item, `%${semAcento(q)}%`)
  manda(req, res, item ? NOME_ITEM[item] : 'Documentos', html`<h1>${item ? NOME_ITEM[item] : 'Documentos'}</h1>
<form class="filtros"><label>Tipo<select name="item"><option value="">Todos</option>${[...ITENS, ...OUTROS].map((x) => html`<option value="${x.id}"${x.id === item ? bruto(' selected') : ''}>${x.nome}</option>`)}</select></label><label>Título<input name="q" value="${q}"></label><button>Filtrar</button></form>
${ds.length ? html`<ul class="lista larga">${ds.map((d) => linkDoc(req, d))}</ul>` : html`<p>Nenhum documento encontrado com esse filtro.</p>`}`)
})

publico.get('/arquivo/:id', (req, res, next) => {
  const d = um('SELECT * FROM documentos WHERE fundo_id=? AND id=?', req.fundo.id, Number(req.params.id) || 0)
  if (!d || (!d.publicado && !usuarioDaSessao(req))) return naoAchou(req, res)
  const abre = ['application/pdf', 'image/png', 'image/jpeg'].includes(d.mime)
  res.set({ 'Content-Type': d.mime, 'Cache-Control': 'private, no-cache', 'Content-Disposition': `${abre ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(d.nome_original).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16))}` })
  if (!abre) res.set('Content-Security-Policy', 'sandbox')
  res.sendFile(caminho(d.arquivo), { dotfiles: 'allow', headers: { 'Content-Type': d.mime } }, (e) => e && !res.headersSent && next(e))
})

/* ---------- Transparência ---------- */
const TABELAS = {
  receitas: { nome: 'Receitas', de: "lancamentos WHERE tipo='receita' AND", data: 'data', busca: ['categoria', 'descricao', 'favorecido', 'documento'],
    cols: [['data', 'Data', 'd'], ['categoria', 'Categoria'], ['descricao', 'Descrição'], ['favorecido', 'Origem'], ['documento', 'Documento'], ['valor', 'Valor', 'v']] },
  despesas: { nome: 'Despesas', de: "lancamentos WHERE tipo='despesa' AND", data: 'data', busca: ['categoria', 'descricao', 'favorecido', 'documento'],
    cols: [['data', 'Data', 'd'], ['categoria', 'Categoria'], ['descricao', 'Descrição'], ['favorecido', 'Favorecido'], ['documento', 'Empenho'], ['valor', 'Valor', 'v']] },
  contratos: { nome: 'Contratos', de: 'contratos WHERE', data: 'inicio', busca: ['numero', 'objeto', 'contratado', 'modalidade'],
    cols: [['numero', 'Número'], ['objeto', 'Objeto'], ['contratado', 'Contratado'], ['cnpj', 'CNPJ'], ['modalidade', 'Modalidade'], ['inicio', 'Início', 'd'], ['fim', 'Fim', 'd'], ['valor', 'Valor', 'v']] },
  pncp: { nome: 'Contratos no PNCP', de: 'contratos_pncp WHERE', data: 'assinatura', busca: ['numero', 'objeto', 'contratado', 'unidade'],
    cols: [['numero', 'Número'], ['objeto', 'Objeto'], ['contratado', 'Contratado'], ['cnpj', 'CNPJ'], ['unidade', 'Unidade'], ['assinatura', 'Assinatura', 'd'], ['fim', 'Fim', 'd'], ['valor', 'Valor', 'v']] },
  folha: { nome: 'Folha de pagamento', de: 'folha WHERE', data: 'competencia', busca: ['nome', 'cargo', 'vinculo'],
    cols: [['competencia', 'Mês', 'm'], ['nome', 'Nome'], ['cargo', 'Cargo'], ['vinculo', 'Situação'], ['bruto', 'Bruto', 'v'], ['descontos', 'Descontos', 'v']] },
}
const mostra = (v, t) => t === 'v' ? reais(v) : t === 'd' ? dataBR(v) : t === 'm' ? v.split('-').reverse().join('/') : v
function consulta(req, tab) {
  const T = TABELAS[tab], q = String(req.query.q || '').trim().slice(0, 100)
  const ano = /^\d{4}$/.test(req.query.ano) ? req.query.ano : '', mes = ano && /^(0[1-9]|1[0-2])$/.test(req.query.mes) ? req.query.mes : ''
  let onde = `${T.de} fundo_id=?`; const p = [req.fundo.id]
  if (ano) { onde += ` AND ${T.data} LIKE ?`; p.push(ano + (mes ? '-' + mes : '') + '%') }
  if (q) { onde += ` AND (${T.busca.map((c) => `semacento(${c}) LIKE ?`).join(' OR ')})`; p.push(...T.busca.map(() => `%${semAcento(q)}%`)) }
  return { T, onde, p, q, ano, mes }
}

const quando = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })
/** Avisos da seção do PNCP. Na demonstração, deixa claro que o órgão é real e não tem relação com o portal. */
function sobrePncp(f) {
  const o = um('SELECT orgao FROM contratos_pncp WHERE fundo_id=? LIMIT 1', f.id)?.orgao
  return { orgao: o, atualizado: f.pncp_ok ? `Última atualização: ${quando.format(new Date(f.pncp_ok))}.` : 'A primeira atualização completa ainda não terminou.',
    aviso: f.demo && o ? `Dados reais de ${o}, publicados no PNCP. Este portal é uma demonstração e não pertence a esse órgão.` : '' }
}

publico.get('/transparencia', (req, res) => {
  const f = req.fundo, u = req.base
  const ano = um('SELECT max(substr(data,1,4)) a FROM lancamentos WHERE fundo_id=?', f.id)?.a
  const m = Object.fromEntries(MESES.map((_, i) => [String(i + 1).padStart(2, '0'), { receita: 0, despesa: 0 }]))
  if (ano) for (const x of todos('SELECT substr(data,6,2) m,tipo,sum(valor) v FROM lancamentos WHERE fundo_id=? AND data LIKE ? GROUP BY 1,2', f.id, ano + '%')) m[x.m][x.tipo] = x.v
  const meses = Object.entries(m).sort(([a], [b]) => a - b).filter(([, v]) => v.receita || v.despesa)
  const max = Math.max(1, ...meses.flatMap(([, v]) => [v.receita, v.despesa])), tot = (t) => meses.reduce((s, [, v]) => s + v[t], 0)
  const barra = (v, c) => html`<svg class="${c}" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect width="${(v / max * 100).toFixed(1)}" height="10"/></svg>`
  const docs = Object.fromEntries(todos('SELECT item,max(referencia) r,count(*) n FROM documentos WHERE fundo_id=? AND publicado=1 GROUP BY item', f.id).map((x) => [x.item, x]))
  manda(req, res, 'Transparência', html`<h1>Transparência</h1><p class="abre">De onde vem o dinheiro da previdência municipal, para onde ele vai e quem decide.</p>
<ul class="consultas">${Object.entries(TABELAS).filter(([k]) => k !== 'pncp' || f.pncp_cnpj).map(([k, t]) => html`<li><a href="${u}/transparencia/${k}">${t.nome}</a></li>`)}</ul>
${ano ? html`<h2>Entradas e saídas de ${ano}</h2><p>Entraram <strong>${reais(tot('receita'))}</strong> e saíram <strong>${reais(tot('despesa'))}</strong> até ${MESES[+meses.at(-1)[0] - 1]}.</p>
<div class="rola"><table class="fluxo"><thead><tr><th>Mês</th><th class="n">Receitas</th><th class="n">Despesas</th><th><span class="oculto">Comparação</span></th></tr></thead><tbody>${meses.map(([k, v]) => html`<tr><th scope="row">${MESES[+k - 1]}</th><td class="n">${reais(v.receita)}</td><td class="n">${reais(v.despesa)}</td><td>${barra(v.receita, 'rec')}${barra(v.despesa, 'des')}</td></tr>`)}</tbody></table></div><p class="legenda"><span class="rec">Receitas</span><span class="des">Despesas</span></p>` : ''}
${blocoPncp(req)}<h2>Documentos de prestação de contas</h2><div class="rola"><table><thead><tr><th>Documento</th><th>Mais recente</th><th class="n">Publicados</th></tr></thead><tbody>${ITENS.filter((i) => f.nivel_meta >= i.desde || docs[i.id]).map((i) => html`<tr><td>${docs[i.id] ? html`<a href="${u}/documentos?item=${i.id}">${i.nome}</a>` : i.nome}</td><td>${docs[i.id] ? dataBR(docs[i.id].r) : 'Ainda não publicado'}</td><td class="n">${docs[i.id]?.n || 0}</td></tr>`)}</tbody></table></div>
<p>Não encontrou o que procurava? <a href="${u}/ouvidoria?tipo=informacao">Peça a informação</a>.</p>`)
})

function blocoPncp(req) {
  const f = req.fundo; if (!f.pncp_cnpj) return ''
  const s = sobrePncp(f), ls = todos('SELECT * FROM contratos_pncp WHERE fundo_id=? ORDER BY assinatura DESC,id DESC LIMIT 5', f.id)
  return html`<section class="pncp"><h2>Últimos contratos publicados no PNCP</h2>${s.aviso ? html`<p><strong>${s.aviso}</strong></p>` : ''}
${ls.length ? html`<ul class="lista">${ls.map((c) => html`<li><a href="${c.link}">${c.contratado}, ${reais(c.valor)}</a><span>${c.objeto.length > 170 ? c.objeto.slice(0, 170).trimEnd() + '...' : c.objeto}</span><small>${c.unidade}. Assinado em ${dataBR(c.assinatura)}</small></li>`)}</ul><p><a href="${req.base}/transparencia/pncp">Todos os contratos do PNCP</a></p>` : html`<p>Os contratos aparecem aqui assim que a consulta ao PNCP terminar.</p>`}<p><small>${s.atualizado} O sistema consulta o PNCP sozinho.</small></p></section>`
}

publico.get('/transparencia/:tab.:ext', (req, res, next) => {
  const { tab, ext } = req.params
  if (!Object.hasOwn(TABELAS, tab) || !['csv', 'json'].includes(ext)) return next()
  const { T, onde, p } = consulta(req, tab)
  const ls = todos(`SELECT ${T.cols.map((c) => c[0]).join(',')} FROM ${onde} ORDER BY ${T.data} DESC,id DESC`, ...p)
  res.set('Content-Disposition', `attachment; filename="${req.fundo.slug}-${tab}.${ext}"`)
  if (ext === 'json') return res.json(ls.map((l) => Object.fromEntries(T.cols.map(([c, , t]) => [c, t === 'v' ? l[c] / 100 : l[c]]))))
  res.type('text/csv; charset=utf-8').send(geraCSV(T.cols.map((c) => c[1]), ls.map((l) => T.cols.map(([c, , t]) => t === 'v' ? numeroBR(l[c]) : mostra(l[c], t)))))
})
publico.get('/transparencia/:tab', (req, res) => {
  const { tab } = req.params
  if (!Object.hasOwn(TABELAS, tab) || (tab === 'pncp' && !req.fundo.pncp_cnpj)) return naoAchou(req, res)
  const S = tab === 'pncp' ? sobrePncp(req.fundo) : null
  const { T, onde, p, q, ano, mes } = consulta(req, tab), POR = 50
  const vcol = tab === 'folha' ? 'bruto' : 'valor'
  const { n, s } = um(`SELECT count(*) n,sum(${vcol}) s FROM ${onde}`, ...p)
  const pags = Math.max(1, Math.ceil(n / POR)), pg = Math.min(pags, Math.max(1, parseInt(req.query.pagina) || 1))
  const ls = todos(`SELECT * FROM ${onde} ORDER BY ${T.data} DESC,id DESC LIMIT ${POR} OFFSET ${(pg - 1) * POR}`, ...p)
  const anos = todos(`SELECT DISTINCT substr(${T.data},1,4) a FROM ${T.de} fundo_id=? ORDER BY 1 DESC`, req.fundo.id)
  const qs = (x = {}) => new URLSearchParams(Object.entries({ ano, mes, q, ...x }).filter(([, v]) => v)).toString()
  manda(req, res, T.nome, html`<p class="volta"><a href="${req.base}/transparencia">Transparência</a></p><h1>${T.nome}</h1>${S ? html`<p>Contratos ${S.orgao ? `de ${S.orgao}` : ''} publicados no <a href="https://pncp.gov.br">Portal Nacional de Contratações Públicas</a>, consultados automaticamente. ${S.atualizado}</p><p><a href="?q=previd">Só os que citam previdência</a></p>` : ''}
<form class="filtros"><label>Ano<select name="ano"><option value="">Todos</option>${anos.map(({ a }) => html`<option${a === ano ? bruto(' selected') : ''}>${a}</option>`)}</select></label><label>Mês<select name="mes"><option value="">Todos</option>${MESES.map((m, i) => { const v = String(i + 1).padStart(2, '0'); return html`<option value="${v}"${v === mes ? bruto(' selected') : ''}>${m}</option>` })}</select></label><label>Buscar<input name="q" value="${q}"></label><button>Filtrar</button></form>
<p>${n} ${n === 1 ? 'registro' : 'registros'}, total de <strong>${reais(s)}</strong>${tab === 'folha' ? ' brutos' : ''}. Baixar: <a href="${req.base}/transparencia/${tab}.csv?${qs()}">planilha CSV</a> ou <a href="${req.base}/transparencia/${tab}.json?${qs()}">JSON</a>.</p>
${n ? html`<div class="rola"><table><thead><tr>${T.cols.map(([, c, t]) => html`<th class="${t === 'v' ? 'n' : ''}">${c}</th>`)}</tr></thead><tbody>${ls.map((l) => html`<tr>${T.cols.map(([c, , t]) => html`<td class="${t === 'v' ? 'n' : ''}">${c === 'numero' && /^https?:/.test(l.link || '') ? html`<a href="${l.link}">${l.numero}</a>` : mostra(l[c], t)}</td>`)}</tr>`)}</tbody></table></div>` : html`<p>Nada encontrado. Tente outro período ou limpe a busca.</p>`}
${pags > 1 ? html`<nav class="paginas" aria-label="Páginas">${pg > 1 ? html`<a href="?${qs({ pagina: pg - 1 })}">Anterior</a>` : ''}<span>Página ${pg} de ${pags}</span>${pg < pags ? html`<a href="?${qs({ pagina: pg + 1 })}">Próxima</a>` : ''}</nav>` : ''}`, { aviso: S?.aviso })
})

publico.get('/pro-gestao', (req, res) => {
  const f = req.fundo, nv = niveisDe(f.id), a = avalia(nv, f.isp), p = a.porNivel[f.nivel_meta - 1]
  manda(req, res, 'Pró-Gestão', html`<h1>Pró-Gestão RPPS</h1><p class="abre">O Pró-Gestão é o programa federal que certifica a qualidade da gestão dos regimes próprios de previdência, em quatro níveis.</p>
<p>${f.nivel_certificado ? html`O ${f.sigla} tem certificação no <strong>nível ${ROMANO[f.nivel_certificado]}</strong>.` : html`O ${f.sigla} ainda não tem certificação.`} A meta atual é o <strong>nível ${ROMANO[f.nivel_meta]}</strong>: ${p.cumpridas} das ${ACOES.length} ações já atendem a esse nível, e o mínimo é ${p.minimo}.</p>
${DIMENSOES.map((d) => html`<h2>${d.nome}</h2><div class="rola"><table class="acoes"><thead><tr><th>Ação</th><th>Situação para o nível ${ROMANO[f.nivel_meta]}</th></tr></thead><tbody>${d.acoes.map((x) => html`<tr><td>${x.codigo} ${x.nome}</td><td>${(nv[x.codigo] || 0) >= f.nivel_meta ? html`<span class="ok">Cumprida</span>` : 'Em andamento'}</td></tr>`)}</tbody></table></div>`)}
<p><small>Acompanhamento feito pelo próprio fundo, com base no Manual do Pró-Gestão RPPS versão ${VERSAO_MANUAL}. A certificação oficial é dada por entidade certificadora habilitada.</small></p>`)
})

/* ---------- Ouvidoria ---------- */
export const TIPOS = { informacao: 'Pedido de acesso à informação', duvida: 'Dúvida', reclamacao: 'Reclamação', sugestao: 'Sugestão', elogio: 'Elogio', denuncia: 'Denúncia' }
const PRAZO = (t) => t === 'informacao' ? 20 : 30 // LAI, art. 11, e Lei 13.460/2017, art. 16
const lim = limite(5, 3600e3), limCons = limite(15, 900e3)
const corpo = express.urlencoded({ extended: false, limit: '100kb' })
function formOuvidoria(req, v = {}, erro = '') {
  return html`<h1>Ouvidoria e acesso à informação</h1>${erro ? html`<p class="erro" role="alert">${erro}</p>` : ''}
<div class="duas"><form class="form" method="post" action="${req.base}/ouvidoria"><h2>Enviar uma mensagem</h2>
<label>Tipo<select name="tipo">${Object.entries(TIPOS).map(([k, t]) => html`<option value="${k}"${k === v.tipo ? bruto(' selected') : ''}>${t}</option>`)}</select></label>
<label>Nome<small>Opcional em denúncias. Obrigatório para pedido de informação.</small><input name="nome" maxlength="120" autocomplete="name" value="${v.nome}"></label>
<label>E-mail<small>Opcional</small><input name="email" type="email" maxlength="150" autocomplete="email" value="${v.email}"></label>
<label>Assunto<input name="assunto" required maxlength="150" value="${v.assunto}"></label>
<label>Mensagem<small>Não informe senhas nem dados bancários.</small><textarea name="mensagem" required maxlength="5000" rows="8">${v.mensagem}</textarea></label>
<label class="mel" aria-hidden="true">Deixe em branco<input name="site" tabindex="-1" autocomplete="off"></label><button>Enviar mensagem</button></form>
<form class="form" method="post" action="${req.base}/ouvidoria/consulta"><h2>Consultar resposta</h2><label>Protocolo<input name="protocolo" required></label><label>Chave<input name="chave" required autocomplete="off"></label><button>Consultar</button></form></div>`
}
publico.get('/ouvidoria', (req, res) => manda(req, res, 'Ouvidoria', formOuvidoria(req, { tipo: req.query.tipo })))
publico.post('/ouvidoria', corpo, (req, res) => {
  const v = Object.fromEntries(['tipo', 'nome', 'email', 'assunto', 'mensagem'].map((k) => [k, String(req.body?.[k] || '').trim().slice(0, k === 'mensagem' ? 5000 : 150)]))
  const falha = (m, c = 400) => { res.status(c); manda(req, res, 'Ouvidoria', formOuvidoria(req, v, m)) }
  if (req.body?.site) return falha('A mensagem não foi enviada. Deixe em branco o campo oculto.')
  if (!Object.hasOwn(TIPOS, v.tipo) || !v.assunto || !v.mensagem) return falha('Preencha o tipo, o assunto e a mensagem.')
  if (v.tipo === 'informacao' && !v.nome) return falha('Informe seu nome: a Lei de Acesso à Informação exige a identificação de quem pede.')
  if (lim.bloqueado(req.ip)) return falha('Você já enviou várias mensagens. Aguarde uma hora para enviar outra.', 429)
  lim.conta(req.ip)
  const dia = hoje(), protocolo = dia.slice(0, 4) + String(crypto.randomInt(1e8)).padStart(8, '0'), chave = crypto.randomBytes(6).toString('hex').toUpperCase()
  const prazo = somaDias(dia, PRAZO(v.tipo))
  insere('manifestacoes', { fundo_id: req.fundo.id, ...v, protocolo, chave, criado: dia, prazo })
  manda(req, res, 'Mensagem enviada', html`<h1>Mensagem enviada</h1><p>Anote os dois códigos abaixo. Eles são a única forma de consultar a resposta.</p><dl class="recibo"><dt>Protocolo</dt><dd>${protocolo}</dd><dt>Chave</dt><dd>${chave}</dd><dt>Responderemos até</dt><dd>${dataExtenso(prazo)}</dd></dl><p><a href="${req.base}/ouvidoria">Voltar à ouvidoria</a></p>`)
})
publico.post('/ouvidoria/consulta', corpo, (req, res) => {
  if (limCons.bloqueado(req.ip)) { res.status(429); return manda(req, res, 'Ouvidoria', formOuvidoria(req, {}, 'Muitas consultas seguidas. Aguarde 15 minutos.')) }
  const m = um('SELECT * FROM manifestacoes WHERE fundo_id=? AND protocolo=? AND chave=?', req.fundo.id, String(req.body?.protocolo || '').trim(), String(req.body?.chave || '').trim().toUpperCase())
  if (!m) { limCons.conta(req.ip); res.status(404); return manda(req, res, 'Ouvidoria', formOuvidoria(req, {}, 'Protocolo ou chave não conferem. Verifique os dois códigos.')) }
  manda(req, res, 'Resposta', html`<article class="texto"><h1>${m.assunto}</h1><p class="data">${TIPOS[m.tipo]}, enviada em ${dataBR(m.criado)}</p><p class="pre">${m.mensagem}</p><h2>Resposta</h2>${m.resposta ? html`<p class="data">Respondida em ${dataBR(m.respondido)}</p><p class="pre">${m.resposta}</p>` : html`<p>Em análise. O prazo para resposta é ${dataExtenso(m.prazo)}.</p>`}</article>`)
})

publico.get('/busca', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100), l = `%${semAcento(q)}%`, id = req.fundo.id, u = req.base
  const rs = q.length < 2 ? [] : [
    ...todos('SELECT * FROM paginas WHERE fundo_id=? AND publicado=1 AND (semacento(titulo) LIKE ? OR semacento(corpo) LIKE ?) LIMIT 20', id, l, l).map((x) => [u + '/p/' + x.slug, x.titulo, 'Página']),
    ...todos('SELECT * FROM noticias WHERE fundo_id=? AND publicado=1 AND data<=? AND (semacento(titulo) LIKE ? OR semacento(corpo) LIKE ?) ORDER BY data DESC LIMIT 20', id, hoje(), l, l).map((x) => [u + '/noticias/' + x.slug, x.titulo, 'Notícia de ' + dataBR(x.data)]),
    ...todos('SELECT * FROM documentos WHERE fundo_id=? AND publicado=1 AND semacento(titulo) LIKE ? ORDER BY referencia DESC LIMIT 30', id, l).map((x) => [u + '/arquivo/' + x.id, x.titulo, NOME_ITEM[x.item]]),
  ]
  manda(req, res, 'Busca', html`<h1>Busca</h1><p>${q.length < 2 ? 'Digite pelo menos duas letras.' : rs.length ? `${rs.length} ${rs.length === 1 ? 'resultado' : 'resultados'} para "${q}".` : `Nada encontrado para "${q}". Tente uma palavra mais simples.`}</p><ul class="lista larga">${rs.map(([h, t, s]) => html`<li><a href="${h}">${t}</a><small>${s}</small></li>`)}</ul>`)
})
publico.get('/acessibilidade', (req, res) => manda(req, res, 'Acessibilidade', html`<article class="texto"><h1>Acessibilidade</h1><p>Este site pode ser usado só com o teclado e com leitores de tela. No topo de todas as páginas, você pode aumentar o texto e ligar o alto contraste. A escolha fica guardada no seu navegador.</p><h2>Encontrou uma barreira?</h2><p>Conte o que aconteceu pela <a href="${req.base}/ouvidoria?tipo=reclamacao">ouvidoria</a>${req.fundo.telefone ? ` ou pelo telefone ${req.fundo.telefone}` : ''}.</p></article>`))
publico.use((req, res) => naoAchou(req, res))
