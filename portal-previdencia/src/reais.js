import express, { Router } from 'express'
import { todos, um } from './db.js'
import { html, bruto, novaGuia, reais, numeroBR, dataBR, dataExtenso, mesExtenso, hoje, MESES } from './html.js'
import { cabeca } from './layout.js'
import { cadastro, procura, incluidos, inclui, blocos, emColeta } from './municipios.js'
import { geraCSV } from './csv.js'
import { limite } from './auth.js'

export const dadosReais = Router()
const quando = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })
const pop = new Intl.NumberFormat('pt-BR')
const TESOURO = 'Tesouro Nacional, SICONFI', CADPREV = 'Ministério da Previdência Social, CADPREV', PNCP = 'Portal Nacional de Contratações Públicas (PNCP)'

function pagina(titulo, corpo, m = null, aba = '') {
  const ms = incluidos()
  return String(novaGuia(html`${cabeca(`${titulo} | Previdência municipal`, html`<meta name="description" content="Dados oficiais da previdência dos servidores municipais, com a fonte de cada número."><link rel="stylesheet" href="/_/site.css"><link rel="stylesheet" href="/_/reais.css">`)}
<body><a class="pular" href="#conteudo">Ir para o conteúdo</a>
<div class="utilidades"><div class="faixa"><button type="button" data-fonte="-1" aria-label="Diminuir o texto">A-</button><button type="button" data-fonte="1" aria-label="Aumentar o texto">A+</button><button type="button" data-contraste>Alto contraste</button></div></div>
<header class="seletor"><div class="faixa"><a class="nome" href="/">Previdência municipal</a>
<form action="/m" class="troca"><label for="mun">Município</label><select id="mun" name="ibge" data-envia>${m && !ms.some((x) => x.ibge === m.ibge) ? html`<option value="${m.ibge}" selected>${m.nome}/${m.uf}</option>` : ''}${ms.map((x) => html`<option value="${x.ibge}"${bruto(x.ibge === m?.ibge ? ' selected' : '')}>${x.nome}/${x.uf}</option>`)}</select><button>Ver</button></form>
<a class="mais" href="/m/adicionar">Adicionar município</a></div>
${m ? html`<nav aria-label="Seções"><ul class="faixa">${[['', 'Resumo'], ['/contratos', 'Contratos'], ['/fontes', 'Fontes']].map(([h, t]) => html`<li><a href="/m/${m.ibge}${h}"${bruto(aba === h ? ' aria-current="true"' : '')}>${t}</a></li>`)}</ul></nav>` : ''}</header>
<main id="conteudo" tabindex="-1"><div class="faixa interna">${corpo}</div></main>
<footer><div class="faixa"><p>Portal independente. Não é site oficial do município, do Tesouro Nacional, do Ministério da Previdência nem do PNCP. Os números vêm das fontes citadas em cada bloco e não são alterados.</p><p><a href="/ipeprev/">Ver a demonstração do sistema para fundos (dados fictícios)</a></p></div></footer></body></html>`))
}
/** Rodapé de fonte de cada bloco: de onde veio, quando foi consultado e o link da consulta. */
const fonte = (nome, b, ref = '') => html`<p class="fonte"><strong>Fonte:</strong> ${nome}. ${ref}${b?.consultado ? html` Consultado em ${quando.format(new Date(b.consultado))}. <a href="${b.url}" rel="noopener">Abrir a consulta original</a>` : ''}${b?.erro ? ' A última tentativa de atualizar falhou; o dado acima é o da última consulta que funcionou.' : ''}</p>`
const espera = (m, b, vazio) => b?.consultado ? html`<p>${vazio}</p>` : html`<p>${b?.erro ? 'A fonte não respondeu. O sistema tenta de novo em alguns minutos.' : emColeta(m.ibge) ? 'Buscando na fonte. Recarregue a página em um minuto.' : 'Ainda não consultado.'}</p>`
const doc = (c) => /^\d{14}$/.test(c || '') ? c.replace(/(..)(...)(...)(....)(..)/, '$1.$2.$3/$4-$5') : c
const mes = (r) => mesExtenso(r + '-01')

/* ---------- Escolha do município ---------- */
dadosReais.get('/', (req, res) => { const m = um('SELECT ibge FROM municipios ORDER BY populacao DESC LIMIT 1'); res.redirect(302, m ? '/m/' + m.ibge : '/m/adicionar') })
dadosReais.get('/m', (req, res) => { const m = cadastro(req.query.ibge); res.redirect(302, m ? '/m/' + m.ibge : '/m/adicionar') })
dadosReais.get('/m/adicionar', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60), rs = q.length > 1 ? procura(q) : [], ja = new Set(incluidos().map((x) => x.ibge))
  res.send(pagina('Adicionar município', html`<h1>Adicionar município</h1><p class="abre">Busque qualquer município do Brasil. Os dados vêm das fontes oficiais assim que você adicionar.</p>
<form class="filtros"><label>Nome do município<input name="q" value="${q}" required minlength="2" autofocus></label><button>Buscar</button></form>
${q ? rs.length ? html`<ul class="lista resultados">${rs.map((m) => html`<li><div><strong>${m.nome}/${m.uf}</strong><small>${pop.format(m.populacao)} habitantes</small></div>${ja.has(m.ibge) ? html`<a href="/m/${m.ibge}">Ver dados</a>` : html`<form method="post" action="/m/adicionar"><input type="hidden" name="ibge" value="${m.ibge}"><button>Adicionar</button></form>`}</li>`)}</ul>` : html`<p>Nenhum município encontrado para "${q}". Confira a grafia.</p>` : ''}`))
})
const lim = limite(10, 3600e3)
dadosReais.post('/m/adicionar', express.urlencoded({ extended: false, limit: '2kb' }), (req, res) => {
  const m = cadastro(req.body?.ibge)
  if (!m) return res.status(400).send(pagina('Município não encontrado', html`<h1>Município não encontrado</h1><p><a href="/m/adicionar">Buscar de novo</a></p>`))
  if (!um('SELECT 1 x FROM municipios WHERE ibge=?', m.ibge)) {
    if (lim.bloqueado(req.ip) || incluidos().length >= 200) return res.status(429).send(pagina('Limite atingido', html`<h1>Limite atingido</h1><p>Você adicionou muitos municípios. Tente de novo em uma hora.</p>`))
    lim.conta(req.ip); inclui(m.ibge)
  }
  res.redirect(303, '/m/' + m.ibge)
})
dadosReais.param('ibge', (req, res, next, v) => {
  if (!/^\d{7}$/.test(v)) return next('route')
  const c = cadastro(v); if (!c) return next('route')
  req.m = um('SELECT * FROM municipios WHERE ibge=?', c.ibge)
  if (req.m) return next()
  res.status(404).send(pagina(c.nome, html`<h1>${c.nome}/${c.uf}</h1><p>Este município ainda não foi adicionado.</p><form method="post" action="/m/adicionar"><input type="hidden" name="ibge" value="${c.ibge}"><button>Adicionar ${c.nome}</button></form>`, c))
})

/* ---------- Resumo ---------- */
const LINHAS = [['Contribuição dos segurados', 'ReceitaDeContribuicoesDosSeguradosBruta'], ['Contribuição patronal', 'ReceitaDeContribuicoesPatronal'], ['Receita patrimonial (rendimentos)', 'ReceitaPatrimonialRPPSBruta'], ['Outras receitas correntes', 'OutrasReceitasCorrentesRPPSBrutas'], ['Total das receitas', 'TotalReceitasRPPS', 1],
  ['Aposentadorias', 'DespesasPrevidenciariasExcetoIntraOrcamentariasAposentadorias'], ['Pensões por morte', 'DespesasExcetoIntraOrcamentariasPessoalCivilPensoesRPPS'], ['Outras despesas previdenciárias', 'DespesasExcetoIntraOrcamentariasOutrasDepesasRPPS'], ['Total das despesas', 'TotalDasDespesasRPPS', 1], ['Resultado (receitas menos despesas)', 'RREO4ResultadoRPPS', 1]]
const fundosDe = (d) => [['Fundo em capitalização', d.capitalizacao], ['Fundo em repartição', d.reparticao]].filter(([, x]) => x)

function blocoContas(m, b) {
  const d = b?.dados?.[0]
  if (!d) return espera(m, b, 'O município não tem o Anexo 4 do RREO publicado no Tesouro para os últimos anos.')
  const fs = fundosDe(d), semBeneficio = fs.every(([, x]) => !(LINHAS[5][1] in x) && !(LINHAS[6][1] in x))
  const total = (x, k) => fundosDe(x).reduce((s, [, f]) => s + (f[k] || 0), 0)
  const anos = [...b.dados].reverse(), max = Math.max(1, ...anos.flatMap((x) => [total(x, 'TotalReceitasRPPS'), total(x, 'TotalDasDespesasRPPS')]))
  const barra = (v, c) => html`<svg class="${c}" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect width="${(v / max * 100).toFixed(1)}" height="10"/></svg>`
  return html`<p>Acumulado de janeiro a ${MESES[d.bimestre * 2 - 1]} de ${d.ano}. As despesas são as liquidadas.</p>
<div class="rola"><table><thead><tr><th>Conta</th>${fs.map(([n]) => html`<th class="n">${n}</th>`)}</tr></thead><tbody>${LINHAS.map(([n, k, t]) => fs.some(([, x]) => k in x) ? html`<tr class="${t ? 'total' : ''}"><td>${n}</td>${fs.map(([, x]) => html`<td class="n">${k in x ? reais(x[k]) : 'Não informado'}</td>`)}</tr>` : '')}</tbody></table></div>
${semBeneficio ? html`<p class="atencao">Neste período, o município não informou ao Tesouro as despesas com aposentadorias e pensões neste anexo. Por isso o total das despesas aparece menor e o resultado, maior. Confira com o fundo antes de usar.</p>` : ''}
${fs.length > 1 ? html`<p>O fundo em repartição paga os benefícios do grupo mais antigo de servidores. Em geral, o município cobre a diferença.</p>` : ''}
<h3>Ano a ano</h3><div class="rola"><table class="fluxo"><thead><tr><th>Período</th><th class="n">Receitas</th><th class="n">Despesas</th><th><span class="oculto">Comparação</span></th></tr></thead><tbody>${anos.map((x) => html`<tr><th scope="row"><a href="${x.url}" rel="noopener">${x.ano}</a>${x.bimestre < 6 ? ` (até ${MESES[x.bimestre * 2 - 1]})` : ''}</th><td class="n">${reais(total(x, 'TotalReceitasRPPS'))}</td><td class="n">${reais(total(x, 'TotalDasDespesasRPPS'))}</td><td>${barra(total(x, 'TotalReceitasRPPS'), 'rec')}${barra(total(x, 'TotalDasDespesasRPPS'), 'des')}</td></tr>`)}</tbody></table></div><p class="legenda"><span class="rec">Receitas</span><span class="des">Despesas</span></p>
${fs.length > 1 || anos.some((x) => fundosDe(x).length > 1) ? html`<p><small>No ano a ano, os dois fundos estão somados por este portal. Cada ano tem link para a consulta original.</small></p>` : html`<p><small>Cada ano tem link para a consulta original.</small></p>`}`
}
const contrato = (c) => html`<li><a href="${c.link}" rel="noopener">${c.contratado}, ${reais(c.valor)}</a><span>${c.objeto.length > 190 ? c.objeto.slice(0, 190).trimEnd() + '...' : c.objeto}</span><small>${c.tipo ? c.tipo + '. ' : ''}Assinado em ${dataBR(c.assinatura)}. ${c.unidade}</small></li>`
function situacaoPncp(m) {
  const l = um('SELECT count(*) n,count(consultado) c,max(consultado) u,count(erro) e FROM lotes_pncp WHERE ibge=?', m.ibge)
  const parcial = emColeta(m.ibge) && !m.concluido ? ' A primeira busca ainda está em andamento, então a lista pode estar incompleta.' : l.e ? ` ${l.e} de ${l.n} consultas falharam na última tentativa, então podem faltar contratos.` : ''
  return html`${l.u ? `Consultado em ${quando.format(new Date(l.u))}.` : ''}${parcial}`
}

dadosReais.get('/m/:ibge', (req, res) => {
  const m = req.m, b = blocos(m.ibge), crp = b.crp?.dados, reg = b.regime?.dados, car = b.carteira?.dados, ali = b.aliquotas?.dados
  const nPrev = um('SELECT count(*) n FROM contratos_reais WHERE ibge=? AND previdencia=1', m.ibge).n, n = um('SELECT count(*) n FROM contratos_reais WHERE ibge=?', m.ibge).n
  const cs = todos(`SELECT * FROM contratos_reais WHERE ibge=?${nPrev ? ' AND previdencia=1' : ''} ORDER BY assinatura DESC,id DESC LIMIT 5`, m.ibge)
  const inst = (b.orgaos?.dados || []).find((o) => /PREVID|PREV\b/i.test(o.nome))
  const valido = crp && crp.validade >= hoje()
  res.send(pagina(`${m.nome}/${m.uf}`, html`<h1>${m.nome}/${m.uf}</h1><p class="abre">${inst ? inst.nome : 'Previdência dos servidores municipais'}</p>
<p>${pop.format(m.populacao)} habitantes, segundo o cadastro do <a href="https://apidatalake.tesouro.gov.br/ords/siconfi/tt/entes" rel="noopener">Tesouro Nacional</a>. CNPJ do município ${doc(m.cnpj)}${inst ? html`, do fundo ${doc(inst.cnpj)}` : ''}.</p>
${reg && reg.regime !== 'RPPS' ? html`<p class="atencao">Regime registrado no CADPREV: ${reg.regime}.${reg.regime === 'RGPS' ? ' Sem regime próprio, os servidores contribuem para o INSS, e a maior parte dos blocos abaixo fica vazia.' : ''}</p>` : ''}
<section class="bloco"><h2>Certificado de Regularidade Previdenciária</h2>${crp ? html`<p class="crp"><strong class="${valido ? 'ok' : 'atraso'}">${valido ? 'Válido' : 'Vencido'}</strong> ${valido ? 'até' : 'desde'} ${dataExtenso(crp.validade)}</p><p>Certificado nº ${crp.numero}, emitido em ${dataBR(crp.emissao)}${crp.situacao === 'JUDICIAL' ? ', por decisão judicial. Isso indica que a emissão não foi pela via administrativa comum' : crp.situacao === 'ADMINISTRATIVO' ? ', pela via administrativa' : crp.situacao ? `. Situação registrada: ${crp.situacao}` : ''}.</p>` : espera(m, b.crp, 'O CADPREV não tem certificado registrado para este município.')}${fonte(CADPREV, b.crp)}</section>
<section class="bloco"><h2>Receitas e despesas da previdência</h2>${blocoContas(m, b.rreo)}${fonte(TESOURO, b.rreo, 'Relatório Resumido da Execução Orçamentária (RREO), Anexo 4, enviado pelo próprio município.')}</section>
<section class="bloco"><h2>Carteira de investimentos</h2>${car ? html`<p class="valor">${reais(car.total)}</p><p>Posição de ${mes(car.ref)}, informada pelo fundo.</p><div class="rola"><table><thead><tr><th>Segmento</th><th class="n">Valor</th><th class="n">Parte do total</th></tr></thead><tbody>${car.segmentos.map((s) => html`<tr><td>${s.nome}</td><td class="n">${reais(s.valor)}</td><td class="n">${car.total ? (s.valor / car.total * 100).toFixed(1).replace('.', ',') : '0'}%</td></tr>`)}</tbody></table></div><p><small>Total e percentuais somados por este portal a partir de cada aplicação declarada.</small></p>` : espera(m, b.carteira, 'O CADPREV não tem carteira informada nos últimos dois anos.')}${fonte(CADPREV, b.carteira, 'Demonstrativo das Aplicações e Investimentos dos Recursos (DAIR).')}</section>
<section class="bloco"><h2>${nPrev ? 'Contratos do fundo de previdência' : 'Contratos do município'}</h2>${cs.length ? html`<ul class="lista">${cs.map(contrato)}</ul><p>${nPrev ? html`<a href="/m/${m.ibge}/contratos?previdencia=1">Ver os ${nPrev} contratos da previdência</a> ou ` : ''}<a href="/m/${m.ibge}/contratos">todos os ${pop.format(n)} do município</a></p>` : html`<p>${emColeta(m.ibge) ? 'Buscando no PNCP. A primeira busca pode levar alguns minutos.' : 'Nenhum contrato encontrado nos órgãos consultados desde 2025.'}</p>`}<p class="fonte"><strong>Fonte:</strong> ${PNCP}. Cada contrato tem link para a página oficial. ${situacaoPncp(m)}</p></section>
<section class="bloco"><h2>Alíquotas em vigor</h2>${ali?.length ? html`<div class="rola"><table><thead><tr><th>Quem contribui</th><th>Fundo</th><th class="n">Alíquota</th><th>Desde</th></tr></thead><tbody>${ali.map((x) => html`<tr><td>${x.quem}</td><td>${x.plano}</td><td class="n">${x.aliquota.toFixed(2).replace('.', ',')}%</td><td>${dataBR(x.desde)}</td></tr>`)}</tbody></table></div>` : espera(m, b.aliquotas, 'O CADPREV não marca nenhuma alíquota como vigente para este município. Consulte a lei municipal.')}${fonte(CADPREV, b.aliquotas)}</section>
<section class="bloco"><h2>Leis do regime de previdência</h2>${reg?.leis?.length ? html`<ul class="lista">${reg.leis.map((l) => html`<li><strong>${l.tipo} nº ${l.numero}, de ${dataBR(l.data)}</strong><span>${l.ementa}</span><small>${l.vinculo}</small></li>`)}</ul>` : espera(m, b.regime, 'O CADPREV não tem leis registradas para este município.')}${fonte(CADPREV, b.regime)}</section>`, m, ''))
})

/* ---------- Contratos ---------- */
const COLS = [['numero', 'Número'], ['tipo', 'Tipo'], ['objeto', 'Objeto'], ['contratado', 'Contratado'], ['cnpj', 'CNPJ'], ['orgao', 'Órgão'], ['unidade', 'Unidade'], ['assinatura', 'Assinatura'], ['inicio', 'Início'], ['fim', 'Fim'], ['valor', 'Valor'], ['link', 'Página oficial']]
function filtro(req) {
  const q = String(req.query.q || '').trim().slice(0, 100), ano = /^\d{4}$/.test(req.query.ano) ? req.query.ano : '', prev = req.query.previdencia === '1' ? '1' : '', orgao = String(req.query.orgao || '').slice(0, 200)
  let w = 'ibge=?'; const p = [req.m.ibge]
  if (ano) { w += ' AND assinatura LIKE ?'; p.push(ano + '%') }
  if (prev) w += ' AND previdencia=1'
  if (orgao) { w += ' AND unidade=?'; p.push(orgao) }
  if (q) { w += ' AND (numero LIKE ? OR objeto LIKE ? OR contratado LIKE ? OR unidade LIKE ?)'; p.push(...Array(4).fill(`%${q}%`)) }
  return { w, p, q, ano, prev, orgao }
}
dadosReais.get('/m/:ibge/contratos.:ext', (req, res, next) => {
  const { ext } = req.params; if (!['csv', 'json'].includes(ext)) return next()
  const { w, p } = filtro(req), ls = todos(`SELECT ${COLS.map((c) => c[0]).join(',')} FROM contratos_reais WHERE ${w} ORDER BY assinatura DESC,id DESC`, ...p)
  res.set('Content-Disposition', `attachment; filename="contratos-${req.m.ibge}.${ext}"`)
  if (ext === 'json') return res.json({ fonte: PNCP, municipio: `${req.m.nome}/${req.m.uf}`, contratos: ls.map((l) => ({ ...l, valor: l.valor / 100 })) })
  res.type('text/csv; charset=utf-8').send(geraCSV(COLS.map((c) => c[1]), ls.map((l) => COLS.map(([c]) => c === 'valor' ? numeroBR(l[c]) : ['assinatura', 'inicio', 'fim'].includes(c) ? dataBR(l[c]) : l[c]))))
})
dadosReais.get('/m/:ibge/contratos', (req, res) => {
  const m = req.m, { w, p, q, ano, prev, orgao } = filtro(req), POR = 50
  const { n, s } = um(`SELECT count(*) n,sum(valor) s FROM contratos_reais WHERE ${w}`, ...p), pags = Math.max(1, Math.ceil(n / POR)), pg = Math.min(pags, Math.max(1, parseInt(req.query.pagina) || 1))
  const ls = todos(`SELECT * FROM contratos_reais WHERE ${w} ORDER BY assinatura DESC,id DESC LIMIT ${POR} OFFSET ${(pg - 1) * POR}`, ...p)
  const maior = n > 1 ? um(`SELECT * FROM contratos_reais WHERE ${w} ORDER BY valor DESC LIMIT 1`, ...p) : null
  const anos = todos('SELECT DISTINCT substr(assinatura,1,4) a FROM contratos_reais WHERE ibge=? ORDER BY 1 DESC', m.ibge), us = todos('SELECT unidade u,count(*) n FROM contratos_reais WHERE ibge=? GROUP BY 1 ORDER BY 1', m.ibge)
  const qs = (x = {}) => new URLSearchParams(Object.entries({ ano, orgao, q, previdencia: prev, ...x }).filter(([, v]) => v)).toString()
  res.send(pagina(`Contratos de ${m.nome}`, html`<h1>Contratos de ${m.nome}/${m.uf}</h1>
<form class="filtros"><label>Ano da assinatura<select name="ano"><option value="">Todos</option>${anos.map(({ a }) => html`<option${bruto(a === ano ? ' selected' : '')}>${a}</option>`)}</select></label><label>Órgão<select name="orgao"><option value="">Todos</option>${us.map(({ u, n: k }) => html`<option value="${u}"${bruto(u === orgao ? ' selected' : '')}>${u} (${k})</option>`)}</select></label><label>Buscar<input name="q" value="${q}"></label><label class="marca"><input type="checkbox" name="previdencia" value="1"${bruto(prev ? ' checked' : '')}>Só da previdência</label><button>Filtrar</button></form>
<p>${pop.format(n)} ${n === 1 ? 'registro' : 'registros'}, soma de <strong>${reais(s)}</strong>. Baixar: <a href="/m/${m.ibge}/contratos.csv?${qs()}">planilha CSV</a> ou <a href="/m/${m.ibge}/contratos.json?${qs()}">JSON</a>.</p>
${maior && maior.valor > s / 2 ? html`<p class="atencao">Um único contrato responde por ${Math.round(maior.valor / s * 100)}% da soma: <a href="${maior.link}" rel="noopener">${maior.contratado}, ${reais(maior.valor)}</a>, com vigência de ${dataBR(maior.inicio)} a ${dataBR(maior.fim)}. O valor está como o órgão publicou no PNCP. Confira na página oficial antes de citar a soma.</p>` : ''}
<p class="fonte"><strong>Fonte:</strong> ${PNCP}. Contratos e empenhos publicados desde janeiro de 2025. O número abre a página oficial. ${situacaoPncp(m)}</p>
${n ? html`<div class="rola"><table class="contratos"><thead><tr><th>Número</th><th>Objeto</th><th>Contratado</th><th>Órgão</th><th>Assinatura</th><th>Fim</th><th class="n">Valor</th></tr></thead><tbody>${ls.map((c) => html`<tr><td><a href="${c.link}" rel="noopener">${c.numero}</a><br><small>${c.tipo}</small></td><td>${c.objeto}</td><td>${c.contratado}${c.cnpj ? html`<br><small>${doc(c.cnpj)}</small>` : ''}</td><td>${c.unidade}</td><td>${dataBR(c.assinatura)}</td><td>${dataBR(c.fim)}</td><td class="n">${reais(c.valor)}</td></tr>`)}</tbody></table></div>` : html`<p>Nada encontrado. Mude os filtros ou limpe a busca.</p>`}
${pags > 1 ? html`<nav class="paginas" aria-label="Páginas">${pg > 1 ? html`<a href="?${qs({ pagina: pg - 1 })}">Anterior</a>` : ''}<span>Página ${pg} de ${pags}</span>${pg < pags ? html`<a href="?${qs({ pagina: pg + 1 })}">Próxima</a>` : ''}</nav>` : ''}`, m, '/contratos'))
})

/* ---------- Fontes ---------- */
dadosReais.get('/m/:ibge/fontes', (req, res) => {
  const m = req.m, b = blocos(m.ibge), ls = todos('SELECT * FROM lotes_pncp WHERE ibge=? ORDER BY cnpj,de', m.ibge), nomes = Object.fromEntries((b.orgaos?.dados || []).map((o) => [o.cnpj, o.nome]))
  const B = [['crp', 'Certificado de Regularidade Previdenciária', CADPREV], ['rreo', 'Receitas e despesas da previdência (RREO, Anexo 4)', TESOURO], ['carteira', 'Carteira de investimentos (DAIR)', CADPREV], ['aliquotas', 'Alíquotas', CADPREV], ['regime', 'Leis do regime', CADPREV], ['orgaos', 'Órgãos do município e CNPJs (DIPR)', CADPREV]]
  const org = Object.values(ls.reduce((o, l) => { const x = (o[l.cnpj] ||= { cnpj: l.cnpj, u: '', e: 0 }); if (l.consultado > x.u) x.u = l.consultado; if (l.erro) x.e++; return o }, {}))
  res.send(pagina(`Fontes de ${m.nome}`, html`<h1>De onde vêm os dados de ${m.nome}/${m.uf}</h1><p class="abre">Todos os números deste município saem de bases oficiais. Os links abrem a mesma consulta que o sistema fez, em formato bruto.</p>
<div class="rola"><table><thead><tr><th>Dado</th><th>Fonte</th><th>Última consulta</th><th></th></tr></thead><tbody>${B.map(([k, n, f]) => html`<tr><td>${n}</td><td>${f}</td><td>${b[k]?.consultado ? quando.format(new Date(b[k].consultado)) : 'Ainda não'}${b[k]?.erro ? html`<br><small>Última tentativa falhou</small>` : ''}</td><td>${b[k]?.url ? html`<a href="${b[k].url}" rel="noopener">Abrir consulta</a>` : ''}</td></tr>`)}</tbody></table></div>
<h2>Órgãos consultados no PNCP</h2><p>A busca usa o CNPJ do município e os dos órgãos que aparecem no demonstrativo previdenciário (DIPR). Órgãos fora dessa lista não entram.</p><div class="rola"><table><thead><tr><th>Órgão</th><th>CNPJ</th><th class="n">Contratos</th><th>Última consulta</th></tr></thead><tbody>${org.map((o) => html`<tr><td>${o.cnpj === m.cnpj ? `Município de ${m.nome}` : nomes[o.cnpj] || ''}</td><td>${doc(o.cnpj)}</td><td class="n">${um('SELECT count(*) n FROM contratos_reais WHERE substr(controle,1,14)=?', o.cnpj).n}</td><td>${o.u ? quando.format(new Date(o.u)) : 'Ainda não'}${o.e ? html`<br><small>${o.e} ${o.e === 1 ? 'período falhou' : 'períodos falharam'}</small>` : ''}</td></tr>`)}</tbody></table></div>
<h2>O que este portal calcula</h2><ul><li>Soma dos dois fundos no quadro ano a ano.</li><li>Total e percentuais da carteira, somando as aplicações declaradas.</li><li>Situação do certificado, comparando a validade com a data de hoje.</li><li>Quais contratos são da previdência, pelo nome do órgão ou da unidade.</li></ul>
<h2>Limites</h2><ul><li>Os dados são os que o município enviou às bases federais. Se ele errou ou atrasou o envio, o erro aparece aqui.</li><li>O PNCP só tem o que cada órgão publicou nele. Contratos antigos ou publicados só no diário oficial não aparecem.</li><li>O sistema consulta as fontes ao ligar e a cada 6 horas. O CPF de pessoas físicas não é guardado.</li></ul>
<h2>Bases oficiais</h2><ul><li><a href="https://siconfi.tesouro.gov.br">SICONFI, do Tesouro Nacional</a></li><li><a href="https://cadprev.previdencia.gov.br">CADPREV, do Ministério da Previdência Social</a></li><li><a href="https://pncp.gov.br">Portal Nacional de Contratações Públicas</a></li></ul>`, m, '/fontes'))
})
