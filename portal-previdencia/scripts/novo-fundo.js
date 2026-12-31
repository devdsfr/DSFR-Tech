// Uso: npm run novo-fundo -- --slug=meufundo --sigla=MEUPREV --nome="Fundo de Previdencia de ..." --municipio="..." --uf=GO --email=admin@... [--dominio=www....gov.br]
import { parseArgs } from 'node:util'
import { insere, um, transacao } from '../src/db.js'
import { geraHash, senhaAleatoria } from '../src/auth.js'
import { conteudoInicial } from '../src/modelo.js'

const s = { type: 'string' }
const { values: v } = parseArgs({ options: { slug: s, sigla: s, nome: s, municipio: s, uf: s, email: s, dominio: s } })
const falta = ['slug', 'sigla', 'nome', 'municipio', 'uf', 'email'].filter((k) => !v[k])
const sai = (m) => { console.error(m); process.exit(1) }
if (falta.length) sai('Faltou informar: ' + falta.map((k) => '--' + k).join(', '))
if (!/^[a-z0-9-]{2,40}$/.test(v.slug) || ['saude', '_', 'm', 'regiao', 'tema.css'].includes(v.slug)) sai('--slug aceita letras minusculas, numeros e hifen.')
if (um('SELECT 1 x FROM fundos WHERE slug=?', v.slug)) sai('Ja existe um fundo com esse slug.')
const senha = senhaAleatoria(), hash = await geraHash(senha)
transacao(() => {
  const id = insere('fundos', { slug: v.slug, sigla: v.sigla, nome: v.nome, municipio: v.municipio, uf: v.uf.toUpperCase(), dominio: v.dominio?.toLowerCase() || null })
  insere('usuarios', { fundo_id: id, nome: 'Administrador', email: v.email.toLowerCase(), senha: hash, papel: 'admin' })
  conteudoInicial(id, 0)
})
console.log(`Fundo criado em /${v.slug}/\nPainel: /${v.slug}/admin\nE-mail: ${v.email}\nSenha: ${senha}\nAnote a senha agora: ela nao sera mostrada de novo.\nAs paginas iniciais estao como rascunho. Revise e publique pelo painel.`)
