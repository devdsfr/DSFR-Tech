import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const DADOS = path.resolve(process.env.DADOS_DIR || path.join(RAIZ, 'dados'))
export const PORTA = Number(process.env.PORT || 3000)
// Defina PROXY=1 somente quando houver um proxy reverso (Nginx, Render...) na frente.
export const PROXY = process.env.PROXY === '1'
export const MAX_UPLOAD = 20 * 1024 * 1024
