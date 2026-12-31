import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { DADOS } from './config.js'
import { semAcento } from './html.js'

fs.mkdirSync(path.join(DADOS, 'arquivos'), { recursive: true })
export const db = new DatabaseSync(path.join(DADOS, 'portal.db'))
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')

// Todo registro pertence a um fundo. Valores em centavos; datas em AAAA-MM-DD.
db.exec(`
CREATE TABLE IF NOT EXISTS fundos (
  id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, dominio TEXT UNIQUE,
  sigla TEXT NOT NULL, nome TEXT NOT NULL, municipio TEXT NOT NULL, uf TEXT NOT NULL,
  cnpj TEXT, cor TEXT NOT NULL DEFAULT '#3a2a6d', destaque TEXT NOT NULL DEFAULT '#f4bd19',
  telefone TEXT, email TEXT, endereco TEXT, horario TEXT,
  nivel_meta INTEGER NOT NULL DEFAULT 1, nivel_certificado INTEGER NOT NULL DEFAULT 0,
  isp TEXT NOT NULL DEFAULT '', demo INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY, fundo_id INTEGER NOT NULL REFERENCES fundos(id),
  nome TEXT NOT NULL, email TEXT NOT NULL, senha TEXT NOT NULL, papel TEXT NOT NULL,
  ativo INTEGER NOT NULL DEFAULT 1, UNIQUE (fundo_id, email));
CREATE TABLE IF NOT EXISTS sessoes (
  hash TEXT PRIMARY KEY, usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  expira INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS noticias (
  id INTEGER PRIMARY KEY, fundo_id INTEGER NOT NULL REFERENCES fundos(id), slug TEXT NOT NULL,
  titulo TEXT NOT NULL, resumo TEXT, corpo TEXT, data TEXT NOT NULL,
  publicado INTEGER NOT NULL DEFAULT 0, UNIQUE (fundo_id, slug));
CREATE TABLE IF NOT EXISTS paginas (
  id INTEGER PRIMARY KEY, fundo_id INTEGER NOT NULL REFERENCES fundos(id), slug TEXT NOT NULL,
  titulo TEXT NOT NULL, resumo TEXT, corpo TEXT, atalho INTEGER NOT NULL DEFAULT 0,
  ordem INTEGER NOT NULL DEFAULT 0, publicado INTEGER NOT NULL DEFAULT 0, UNIQUE (fundo_id, slug));
CREATE TABLE IF NOT EXISTS documentos (
  id INTEGER PRIMARY KEY, fundo_id INTEGER NOT NULL REFERENCES fundos(id),
  titulo TEXT NOT NULL, item TEXT NOT NULL, referencia TEXT NOT NULL,
  arquivo TEXT NOT NULL, nome_original TEXT NOT NULL, mime TEXT NOT NULL, tamanho INTEGER NOT NULL,
  publicado INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS colegiados (
  id INTEGER PRIMARY KEY, fundo_id INTEGER NOT NULL REFERENCES fundos(id),
  nome TEXT NOT NULL, descricao TEXT, ordem INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS membros (
  id INTEGER PRIMARY KEY, fundo_id INTEGER NOT NULL REFERENCES fundos(id),
  colegiado_id INTEGER NOT NULL REFERENCES colegiados(id), nome TEXT NOT NULL, cargo TEXT,
  representa TEXT, mandato_fim TEXT, certificacao TEXT, certificacao_fim TEXT);
CREATE TABLE IF NOT EXISTS reunioes (
  id INTEGER PRIMARY KEY, fundo_id INTEGER NOT NULL REFERENCES fundos(id),
  colegiado_id INTEGER NOT NULL REFERENCES colegiados(id), data TEXT NOT NULL, hora TEXT, pauta TEXT);
CREATE TABLE IF NOT EXISTS pagamentos (
  id INTEGER PRIMARY KEY, fundo_id INTEGER NOT NULL REFERENCES fundos(id),
  data TEXT NOT NULL, descricao TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS lancamentos (
  id INTEGER PRIMARY KEY, fundo_id INTEGER NOT NULL REFERENCES fundos(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('receita','despesa')), data TEXT NOT NULL, categoria TEXT NOT NULL,
  descricao TEXT NOT NULL, favorecido TEXT, documento TEXT, valor INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS contratos (
  id INTEGER PRIMARY KEY, fundo_id INTEGER NOT NULL REFERENCES fundos(id),
  numero TEXT NOT NULL, objeto TEXT NOT NULL, contratado TEXT NOT NULL, cnpj TEXT, modalidade TEXT NOT NULL,
  inicio TEXT NOT NULL, fim TEXT NOT NULL, valor INTEGER NOT NULL, link TEXT);
CREATE TABLE IF NOT EXISTS folha (
  id INTEGER PRIMARY KEY, fundo_id INTEGER NOT NULL REFERENCES fundos(id),
  competencia TEXT NOT NULL, nome TEXT NOT NULL, cargo TEXT NOT NULL, vinculo TEXT NOT NULL,
  bruto INTEGER NOT NULL, descontos INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS manifestacoes (
  id INTEGER PRIMARY KEY, fundo_id INTEGER NOT NULL REFERENCES fundos(id),
  protocolo TEXT NOT NULL, chave TEXT NOT NULL, tipo TEXT NOT NULL, nome TEXT, email TEXT,
  assunto TEXT NOT NULL, mensagem TEXT NOT NULL, criado TEXT NOT NULL, prazo TEXT NOT NULL,
  resposta TEXT, respondido TEXT, UNIQUE (fundo_id, protocolo));
CREATE TABLE IF NOT EXISTS acoes (
  fundo_id INTEGER NOT NULL REFERENCES fundos(id), codigo TEXT NOT NULL,
  nivel INTEGER NOT NULL DEFAULT 0, responsavel TEXT, prazo TEXT, notas TEXT,
  PRIMARY KEY (fundo_id, codigo));
CREATE TABLE IF NOT EXISTS evidencias (
  id INTEGER PRIMARY KEY, fundo_id INTEGER NOT NULL REFERENCES fundos(id), codigo TEXT NOT NULL,
  documento_id INTEGER NOT NULL REFERENCES documentos(id) ON DELETE CASCADE,
  UNIQUE (fundo_id, codigo, documento_id));
CREATE TABLE IF NOT EXISTS auditoria (
  id INTEGER PRIMARY KEY, fundo_id INTEGER NOT NULL, usuario TEXT NOT NULL,
  quando TEXT NOT NULL, acao TEXT NOT NULL, detalhe TEXT);
CREATE TABLE IF NOT EXISTS contratos_pncp (
  id INTEGER PRIMARY KEY, fundo_id INTEGER NOT NULL REFERENCES fundos(id), controle TEXT NOT NULL,
  orgao TEXT NOT NULL, unidade TEXT NOT NULL, numero TEXT NOT NULL, objeto TEXT NOT NULL, contratado TEXT NOT NULL,
  cnpj TEXT, assinatura TEXT NOT NULL, inicio TEXT, fim TEXT, valor INTEGER NOT NULL, link TEXT NOT NULL,
  publicado TEXT NOT NULL, UNIQUE (fundo_id, controle));
-- Dados reais por município. Cada bloco guarda a consulta feita e a hora, para a fonte ser conferida.
CREATE TABLE IF NOT EXISTS municipios (
  ibge INTEGER PRIMARY KEY, nome TEXT NOT NULL, uf TEXT NOT NULL, cnpj TEXT NOT NULL, populacao INTEGER,
  incluido TEXT NOT NULL, concluido TEXT);
CREATE TABLE IF NOT EXISTS blocos (
  ibge INTEGER NOT NULL REFERENCES municipios(ibge), chave TEXT NOT NULL, dados TEXT, url TEXT, consultado TEXT, erro TEXT,
  PRIMARY KEY (ibge, chave));
CREATE TABLE IF NOT EXISTS contratos_reais (
  id INTEGER PRIMARY KEY, ibge INTEGER NOT NULL REFERENCES municipios(ibge), controle TEXT NOT NULL UNIQUE, tipo TEXT,
  orgao TEXT NOT NULL, unidade TEXT NOT NULL, numero TEXT NOT NULL, objeto TEXT NOT NULL, contratado TEXT NOT NULL,
  cnpj TEXT, assinatura TEXT NOT NULL, inicio TEXT, fim TEXT, valor INTEGER NOT NULL, link TEXT NOT NULL,
  publicado TEXT NOT NULL, previdencia INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS lotes_pncp (
  ibge INTEGER NOT NULL, cnpj TEXT NOT NULL, de TEXT NOT NULL, ate TEXT NOT NULL, consultado TEXT, erro TEXT,
  PRIMARY KEY (cnpj, de));
-- Registro de cada consulta às fontes, para acompanhar falhas e demora.
CREATE TABLE IF NOT EXISTS execucoes (
  id INTEGER PRIMARY KEY, ibge INTEGER NOT NULL, fonte TEXT NOT NULL, item TEXT NOT NULL, inicio TEXT NOT NULL,
  duracao INTEGER NOT NULL, registros INTEGER, erro TEXT);
CREATE INDEX IF NOT EXISTS i_exec ON execucoes (ibge, id);
CREATE INDEX IF NOT EXISTS i_creais ON contratos_reais (ibge, assinatura);
CREATE INDEX IF NOT EXISTS i_lanc ON lancamentos (fundo_id, tipo, data);
CREATE INDEX IF NOT EXISTS i_folha ON folha (fundo_id, competencia);
CREATE INDEX IF NOT EXISTS i_docs ON documentos (fundo_id, item, referencia);
`)

// Colunas criadas depois da primeira versão: acrescenta em bancos que já existem.
const temColuna = (t, c) => db.prepare(`PRAGMA table_info(${t})`).all().some((x) => x.name === c)
for (const [c, tipo] of [['pncp_cnpj', "TEXT NOT NULL DEFAULT ''"], ['pncp_unidade', "TEXT NOT NULL DEFAULT ''"], ['pncp_ok', 'TEXT'], ['pncp_erro', 'TEXT']]) {
  if (!temColuna('fundos', c)) db.exec(`ALTER TABLE fundos ADD COLUMN ${c} ${tipo}`)
}

if (!temColuna('contratos_reais', 'busca')) db.exec('ALTER TABLE contratos_reais ADD COLUMN busca TEXT')
db.exec('CREATE INDEX IF NOT EXISTS i_creais2 ON contratos_reais (ibge, unidade, tipo, valor, fim, inicio, assinatura, previdencia, contratado, cnpj)')
db.function('semacento', { deterministic: true }, semAcento)
/** Texto pesquisável do contrato, já sem acento, para a busca não depender de como a pessoa escreve. */
export const textoBusca = (c) => semAcento([c.numero, c.objeto, c.contratado, c.unidade].join(' '))

const cache = new Map()
const st = (sql) => {
  if (!cache.has(sql)) cache.set(sql, db.prepare(sql))
  return cache.get(sql)
}
export const todos = (sql, ...p) => st(sql).all(...p)
export const um = (sql, ...p) => st(sql).get(...p)
export const roda = (sql, ...p) => st(sql).run(...p)

db.function('textobusca', { deterministic: true }, (numero, objeto, contratado, unidade) => textoBusca({ numero, objeto, contratado, unidade }))
db.exec('UPDATE contratos_reais SET busca=textobusca(numero,objeto,contratado,unidade) WHERE busca IS NULL')

export function insere(tabela, dados) {
  const c = Object.keys(dados)
  return Number(roda(`INSERT INTO ${tabela} (${c.join(',')}) VALUES (${c.map(() => '?').join(',')})`, ...Object.values(dados)).lastInsertRowid)
}
export function atualiza(tabela, fundoId, id, dados) {
  const c = Object.keys(dados)
  return roda(`UPDATE ${tabela} SET ${c.map((x) => x + '=?').join(',')} WHERE id=? AND fundo_id=?`, ...Object.values(dados), id, fundoId).changes
}
export function transacao(fn) {
  db.exec('BEGIN IMMEDIATE')
  try { const r = fn(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e }
}
export function audita(fundoId, usuario, acao, detalhe = '') {
  insere('auditoria', { fundo_id: fundoId, usuario, quando: new Date().toISOString(), acao, detalhe })
}
