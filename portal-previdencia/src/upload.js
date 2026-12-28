import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import multer from 'multer'
import { DADOS, MAX_UPLOAD } from './config.js'

const ZIP = (b) => b.subarray(0, 4).toString('latin1') === 'PK\x03\x04'
const TIPOS = {
  '.pdf': ['application/pdf', (b) => b.subarray(0, 5).toString() === '%PDF-'],
  '.png': ['image/png', (b) => b.subarray(1, 4).toString() === 'PNG'],
  '.jpg': ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', ZIP],
  '.xlsx': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ZIP],
  '.odt': ['application/vnd.oasis.opendocument.text', ZIP],
  '.ods': ['application/vnd.oasis.opendocument.spreadsheet', ZIP],
  '.csv': ['text/csv', (b) => !b.includes(0)],
}
TIPOS['.jpeg'] = TIPOS['.jpg']
export const ACEITA = Object.keys(TIPOS).join(',')
export const recebe = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD, files: 1, fields: 40 } }).single('arquivo')

/** Valida extensão e conteúdo e grava com nome aleatório. Lança mensagem legível se recusar. */
export function guarda(fundoId, f) {
  const nome = Buffer.from(f.originalname, 'latin1').toString('utf8')
  const ext = path.extname(nome).toLowerCase()
  const t = TIPOS[ext]
  if (!t) throw new Error('Formato não aceito. Envie PDF, Word, Excel, ODT, ODS, CSV, PNG ou JPG.')
  if (!t[1](f.buffer)) throw new Error(`O conteúdo do arquivo não corresponde a ${ext}. Exporte o arquivo de novo e tente outra vez.`)
  const rel = path.join(String(fundoId), crypto.randomUUID() + ext)
  fs.mkdirSync(path.join(DADOS, 'arquivos', String(fundoId)), { recursive: true })
  fs.writeFileSync(path.join(DADOS, 'arquivos', rel), f.buffer)
  return { arquivo: rel.replaceAll('\\', '/'), nome_original: nome.slice(-150), mime: t[0], tamanho: f.buffer.length }
}
export const caminho = (rel) => path.join(DADOS, 'arquivos', rel)
export const apaga = (rel) => fs.rmSync(caminho(rel), { force: true })
