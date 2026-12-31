import express from 'express'
import path from 'node:path'
import { RAIZ, PROXY } from './config.js'
import { um, todos } from './db.js'
import { html, contraste, legivel } from './html.js'
import { publico } from './publico.js'
import { admin } from './admin.js'
import { simples } from './layout.js'
import { dadosReais } from './reais.js'

export function criaApp() {
  const app = express()
  app.disable('x-powered-by')
  app.set('query parser', 'simple')
  if (PROXY) app.set('trust proxy', 1)

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
    })
    if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000')
    next()
  })
  app.use('/_', express.static(path.join(RAIZ, 'public'), { maxAge: '1h' }))
  app.use('/_/fontes', express.static(path.join(RAIZ, 'node_modules/@fontsource-variable/atkinson-hyperlegible-next/files'), { maxAge: '30d', immutable: true }))
  app.get('/saude', (_q, r) => r.json({ ok: true }))

  // Um formulário só é aceito se tiver sido enviado pelo próprio site (proteção CSRF).
  app.use((req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next()
    let ok = false
    try { ok = new URL(req.get('origin') || req.get('referer')).host === req.host } catch { /* sem origem: recusa */ }
    if (!ok) return res.status(403).send(String(simples('Envio recusado', html`<p>O formulário não veio deste site. Volte, recarregue a página e envie de novo.</p>`)))
    next()
  })

  // Descobre o fundo pelo domínio próprio ou pelo primeiro trecho do endereço (/slug/...).
  app.use((req, res, next) => {
    let f = um('SELECT * FROM fundos WHERE dominio=?', req.hostname || '')
    req.base = ''
    if (!f) {
      const slug = req.path.split('/')[1]
      f = slug && um('SELECT * FROM fundos WHERE slug=?', slug)
      if (f) {
        if (req.path === '/' + slug && !req.url.startsWith(`/${slug}/`)) return res.redirect(301, `/${slug}/` + req.url.slice(slug.length + 1))
        req.base = '/' + slug
        req.url = req.url.slice(slug.length + 1)
      }
    }
    req.fundo = f || null
    if (!f || f.demo) res.set('X-Robots-Tag', 'noindex') // demonstração não deve aparecer no Google
    if (f || req.path !== '/portais') return f ? next() : dadosReais(req, res, next)
    const fs = todos('SELECT * FROM fundos ORDER BY nome')
    res.send(String(simples('Portais de previdência', fs.length
      ? html`<p>Escolha o fundo que você quer visitar.</p><ul class="fundos">${fs.map((x) => html`<li><a href="/${x.slug}/"><strong>${x.sigla}</strong><span>${x.nome}, ${x.municipio}/${x.uf}</span></a></li>`)}</ul>`
      : html`<p>Nenhum fundo cadastrado. No terminal, rode <code>npm run demo</code> para carregar os exemplos ou <code>npm run novo-fundo</code> para cadastrar um.</p>`)))
  })
  app.use((req, res, next) => req.fundo ? next() : res.status(404).send(String(simples('Página não encontrada', html`<p><a href="/">Ir para o início</a></p>`))))

  app.get('/tema.css', (req, res) => {
    const c = legivel(req.fundo.cor), d = req.fundo.destaque
    const sobre = contraste(d, '#16131f') >= contraste(d, '#ffffff') ? '#16131f' : '#ffffff'
    res.type('css').set('Cache-Control', 'no-cache').send(`:root{--cor:${c};--destaque:${d};--sobre-destaque:${sobre}}`)
  })
  app.use('/admin', admin)
  app.use(publico)

  app.use((err, req, res, _next) => {
    const cod = err.status || (err.name === 'MulterError' ? 400 : 500)
    if (cod >= 500) console.error(err)
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'O arquivo passa de 20 MB. Reduza o tamanho e envie de novo.'
      : cod < 500 ? 'Não foi possível ler o envio. Volte e confira os campos.' : 'O erro foi registrado. Tente de novo em alguns minutos.'
    res.status(cod).send(String(simples('Não deu certo', html`<p>${msg}</p>`)))
  })
  return app
}
