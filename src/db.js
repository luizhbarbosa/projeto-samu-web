import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const schema = `
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS cidade(id INTEGER PRIMARY KEY, nome TEXT NOT NULL UNIQUE, lat REAL NOT NULL, lon REAL NOT NULL,
  sul REAL, oeste REAL, norte REAL, leste REAL, importada_em TEXT);
CREATE TABLE IF NOT EXISTS no(id INTEGER NOT NULL, cidade_id INTEGER NOT NULL REFERENCES cidade ON DELETE CASCADE,
  lat REAL NOT NULL, lon REAL NOT NULL, PRIMARY KEY(cidade_id, id));
CREATE TABLE IF NOT EXISTS trecho(id INTEGER PRIMARY KEY, cidade_id INTEGER NOT NULL REFERENCES cidade ON DELETE CASCADE,
  de INTEGER NOT NULL, para INTEGER NOT NULL, metros REAL NOT NULL, segundos REAL NOT NULL, nome TEXT,
  estado TEXT NOT NULL DEFAULT 'livre' CHECK(estado IN ('livre','congestionado','bloqueado')));
CREATE TABLE IF NOT EXISTS base(id INTEGER PRIMARY KEY, cidade_id INTEGER NOT NULL REFERENCES cidade ON DELETE CASCADE,
  nome TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL);
CREATE TABLE IF NOT EXISTS ambulancia(id INTEGER PRIMARY KEY, base_id INTEGER NOT NULL REFERENCES base ON DELETE CASCADE,
  estado TEXT NOT NULL DEFAULT 'disponivel' CHECK(estado IN ('disponivel','atendendo','retornando')), lat REAL, lon REAL);
CREATE TABLE IF NOT EXISTS hospital(id INTEGER PRIMARY KEY, cidade_id INTEGER NOT NULL REFERENCES cidade ON DELETE CASCADE,
  nome TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, capacidade INTEGER CHECK(capacidade >= 0),
  ocupacao INTEGER NOT NULL DEFAULT 0 CHECK(ocupacao >= 0 AND (capacidade IS NULL OR ocupacao <= capacidade)), osm_id TEXT);
CREATE TABLE IF NOT EXISTS ocorrencia(id INTEGER PRIMARY KEY, cidade_id INTEGER NOT NULL REFERENCES cidade ON DELETE CASCADE,
  lat REAL NOT NULL, lon REAL NOT NULL, urgencia TEXT NOT NULL CHECK(urgencia IN ('alta','media','baixa')), descricao TEXT,
  estado TEXT NOT NULL DEFAULT 'registrada' CHECK(estado IN ('registrada','pendente','despachada','no_local','em_transporte','concluida','cancelada')),
  criada_em TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS atendimento(id INTEGER PRIMARY KEY, ocorrencia_id INTEGER NOT NULL REFERENCES ocorrencia ON DELETE CASCADE,
  ambulancia_id INTEGER NOT NULL REFERENCES ambulancia, hospital_id INTEGER REFERENCES hospital,
  rota_ida TEXT, rota_hospital TEXT, seg_ida REAL, seg_hospital REAL);
`;

export function abrirBanco(caminho = process.env.SAMU_DB ?? 'data/samu.db') {
  if (caminho !== ':memory:') mkdirSync(dirname(caminho), { recursive: true });
  const db = new DatabaseSync(caminho);
  db.exec(schema);
  return db;
}
