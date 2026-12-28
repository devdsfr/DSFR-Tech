import crypto from 'node:crypto'
import { um, roda, insere } from './db.js'

export const PAPEIS = {
  admin: 'Administrador', comunicacao: 'Comunicação', financeiro: 'Financeiro',
  controle: 'Controle interno e Pró-Gestão', ouvidoria: 'Ouvidoria',
}
const HORAS = 8
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex')
const scrypt = (s, sal) => new Promise((ok, erro) => crypto.scrypt(s, sal, 64, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }, (e, k) => e ? erro(e) : ok(k)))

export async function geraHash(senha) {
  const sal = crypto.randomBytes(16)
  return sal.toString('hex') + ':' + (await scrypt(senha, sal)).toString('hex')
}
export async function confere(senha, guardada) {
  const [sal, h] = guardada.split(':')
  return crypto.timingSafeEqual(await scrypt(senha, Buffer.from(sal, 'hex')), Buffer.from(h, 'hex'))
}
export const senhaAleatoria = () => crypto.randomBytes(12).toString('base64url')
const FALSO = await geraHash(senhaAleatoria())

export async function entra(fundoId, email, senha) {
  const u = um('SELECT * FROM usuarios WHERE fundo_id=? AND email=? AND ativo=1', fundoId, email.trim().toLowerCase())
  // Confere sempre, mesmo sem usuário, para o tempo de resposta não revelar quem existe.
  const ok = await confere(senha, u?.senha || FALSO)
  if (!u || !ok) return null
  const token = crypto.randomBytes(32).toString('base64url')
  roda('DELETE FROM sessoes WHERE expira < ?', Date.now())
  insere('sessoes', { hash: sha(token), usuario_id: u.id, expira: Date.now() + HORAS * 3600e3 })
  return { u, token }
}
const doCookie = (req) => (req.headers.cookie || '').match(/(?:^|;\s*)sessao=([\w-]+)/)?.[1]
export function usuarioDaSessao(req) {
  const t = doCookie(req)
  if (!t) return null
  return um(`SELECT u.* FROM sessoes s JOIN usuarios u ON u.id=s.usuario_id
    WHERE s.hash=? AND s.expira>? AND u.ativo=1 AND u.fundo_id=?`, sha(t), Date.now(), req.fundo.id) || null
}
export function sai(req) { const t = doCookie(req); if (t) roda('DELETE FROM sessoes WHERE hash=?', sha(t)) }
export const opcoesCookie = (req) => ({ httpOnly: true, sameSite: 'strict', secure: req.secure, path: req.base || '/', maxAge: HORAS * 3600e3 })

/** Limite de tentativas em memória (por processo). */
export function limite(max, janelaMs) {
  const m = new Map()
  return {
    bloqueado(k) { const r = m.get(k); if (r && r.ate < Date.now()) { m.delete(k); return false } return !!r && r.n >= max },
    conta(k) {
      if (m.size > 5000) for (const [c, r] of m) if (r.ate < Date.now()) m.delete(c)
      const r = m.get(k); if (r && r.ate > Date.now()) r.n++; else m.set(k, { n: 1, ate: Date.now() + janelaMs })
    },
    limpa(k) { m.delete(k) },
  }
}
