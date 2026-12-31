import { html, bruto, novaGuia } from './html.js'
import { todos } from './db.js'
import { PAPEIS } from './auth.js'

export const cabeca = (titulo, extra = '') => html`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titulo}</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/_/base.css">${extra}<script src="/_/app.js" defer></script></head>`

export const simples = (titulo, corpo) => html`${cabeca(titulo)}<body><main class="simples"><h1>${titulo}</h1>${corpo}</main></body></html>`

export function site(req, titulo, corpo, { inicio = false, descricao = '', aviso = '' } = {}) {
  const f = req.fundo, u = (p) => req.base + p
  const menu = [['/transparencia', 'Transparência'], ['/noticias', 'Notícias'], ['/colegiados', 'Conselhos'], ['/documentos', 'Documentos'], ['/pro-gestao', 'Pró-Gestão'], ['/ouvidoria', 'Ouvidoria']]
  const paginas = todos('SELECT slug,titulo FROM paginas WHERE fundo_id=? AND publicado=1 ORDER BY ordem,titulo', f.id)
  return novaGuia(html`${cabeca(inicio ? `${f.sigla}: ${f.nome}` : `${titulo} | ${f.sigla}`, html`<meta name="description" content="${descricao || `${f.nome}, ${f.municipio}/${f.uf}`}"><link rel="stylesheet" href="${u('/tema.css')}"><link rel="stylesheet" href="/_/site.css">`)}
<body><a class="pular" href="#conteudo">Ir para o conteúdo</a>
${f.demo ? html`<p class="demo">${aviso || 'Portal de demonstração. O fundo, as pessoas e os valores são fictícios.'}</p>` : ''}
<div class="utilidades"><div class="faixa"><a href="${u('/acessibilidade')}">Acessibilidade</a><button type="button" data-fonte="-1" aria-label="Diminuir o texto">A-</button><button type="button" data-fonte="1" aria-label="Aumentar o texto">A+</button><button type="button" data-contraste>Alto contraste</button></div></div>
<header class="topo"><div class="faixa"><a class="marca" href="${u('/')}"><strong>${f.sigla}</strong><span>Previdência dos servidores<br>de ${f.municipio}</span></a>
<form class="busca" action="${u('/busca')}" role="search"><label class="oculto" for="q">Buscar no site</label><input id="q" name="q" type="search" required placeholder="Buscar no site"><button>Buscar</button></form></div>
<nav aria-label="Principal"><ul class="faixa">${menu.map(([h, t]) => html`<li><a href="${u(h)}"${req.path.startsWith(h) ? bruto(' aria-current="true"') : ''}>${t}</a></li>`)}</ul></nav></header>
<main id="conteudo" tabindex="-1">${inicio ? corpo : html`<div class="faixa interna">${corpo}</div>`}</main>
<footer><div class="faixa rodape"><div><strong>${f.nome}</strong><p>${f.endereco}</p><p>${f.horario}</p></div>
<div><p>${f.telefone ? html`Telefone <a href="tel:${f.telefone.replace(/\D/g, '')}">${f.telefone}</a>` : ''}</p><p>${f.email ? html`<a href="mailto:${f.email}">${f.email}</a>` : ''}</p><p>${f.cnpj ? `CNPJ ${f.cnpj}` : ''}</p></div>
<ul>${paginas.map((p) => html`<li><a href="${u('/p/' + p.slug)}">${p.titulo}</a></li>`)}<li><a href="${u('/admin')}">Área restrita</a></li></ul></div></footer></body></html>`)
}

export const MENU_ADMIN = [
  ['', 'Início', null],
  ['/noticias', 'Notícias', ['comunicacao']], ['/paginas', 'Páginas', ['comunicacao']],
  ['/documentos', 'Documentos', ['comunicacao', 'financeiro', 'controle']],
  ['/pagamentos', 'Datas de pagamento', ['comunicacao', 'financeiro']],
  ['/colegiados', 'Conselhos', ['comunicacao', 'controle']], ['/membros', 'Membros', ['comunicacao', 'controle']], ['/reunioes', 'Reuniões', ['comunicacao', 'controle']],
  ['/lancamentos', 'Receitas e despesas', ['financeiro']], ['/contratos', 'Contratos', ['financeiro']], ['/folha', 'Folha', ['financeiro']],
  ['/pro-gestao', 'Pró-Gestão', ['controle']], ['/ouvidoria', 'Ouvidoria', ['ouvidoria']],
  ['/usuarios', 'Usuários', []], ['/fundo', 'Dados do fundo', []], ['/historico', 'Histórico', []],
]
export const pode = (u, papeis) => papeis === null || u.papel === 'admin' || papeis.includes(u.papel)

export function painel(req, titulo, corpo, acao = '') {
  const u = (p) => req.base + '/admin' + p
  const aviso = req.query.ok, atual = req.originalUrl.split('?')[0].slice(u('').length)
  const avisos = { salvo: 'Salvo.', excluido: 'Excluído.', importado: 'Importação concluída.', respondido: 'Resposta registrada.' }
  return novaGuia(html`${cabeca(`${titulo} | Painel ${req.fundo.sigla}`, html`<link rel="stylesheet" href="${req.base}/tema.css"><link rel="stylesheet" href="/_/admin.css">`)}
<body><a class="pular" href="#conteudo">Ir para o conteúdo</a><div class="painel"><aside><a class="sigla" href="${u('')}">${req.fundo.sigla}</a><nav aria-label="Painel"><ul>${MENU_ADMIN.filter((m) => pode(req.usuario, m[2])).map(([h, t]) => html`<li><a href="${u(h)}"${(h ? atual.startsWith(h) : !atual || atual === '/') ? bruto(' aria-current="true"') : ''}>${t}</a></li>`)}</ul></nav>
<div class="conta"><p>${req.usuario.nome}<br><small>${PAPEIS[req.usuario.papel]}</small></p><a href="${u('/senha')}">Trocar senha</a><a href="${req.base}/">Ver o site</a><form method="post" action="${u('/sair')}"><button class="texto">Sair</button></form></div></aside>
<main id="conteudo" tabindex="-1"><div class="titulo"><h1>${titulo}</h1>${acao}</div>${avisos[aviso] ? html`<p class="aviso" role="status">${avisos[aviso]}</p>` : ''}${corpo}</main></div></body></html>`)
}
