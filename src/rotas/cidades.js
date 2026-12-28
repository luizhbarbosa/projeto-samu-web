import { Router } from 'express';
import { converterOsm } from '../grafo/importar.js';
import { consultarOverpass } from '../servicos/overpass.js';
import { invalidarGrafo } from '../servicos/roteamento.js';

function numeroOpcional(valor) {
  if (valor === undefined || valor === null || valor === '') return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : NaN;
}

export function criarRotasCidades(dbOuGetter, consultarOverpassFn = consultarOverpass) {
  const obterDb = typeof dbOuGetter === 'function' ? dbOuGetter : () => dbOuGetter;
  const router = Router();

  router.get('/cidades', (req, res) => {
    const db = obterDb();
    const cidades = db.prepare(
      'SELECT id, nome, lat, lon, sul, oeste, norte, leste, importada_em FROM cidade ORDER BY nome',
    ).all();
    res.json(cidades);
  });

  router.post('/cidades', (req, res) => {
    const corpo = req.body ?? {};
    const nome = typeof corpo.nome === 'string' ? corpo.nome.trim() : '';
    const lat = Number(corpo.lat);
    const lon = Number(corpo.lon);
    const sul = numeroOpcional(corpo.sul);
    const oeste = numeroOpcional(corpo.oeste);
    const norte = numeroOpcional(corpo.norte);
    const leste = numeroOpcional(corpo.leste);

    if (!nome) {
      return res.status(400).json({ erro: 'Informe o nome da cidade.' });
    }
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      return res.status(400).json({ erro: 'Coordenadas inválidas.' });
    }
    if ([sul, oeste, norte, leste].some((v) => v !== null && !Number.isFinite(v))) {
      return res.status(400).json({ erro: 'Limites geográficos inválidos.' });
    }

    const db = obterDb();
    try {
      const info = db.prepare(
        'INSERT INTO cidade (nome, lat, lon, sul, oeste, norte, leste) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run(nome, lat, lon, sul, oeste, norte, leste);
      const cidade = db.prepare(
        'SELECT id, nome, lat, lon, sul, oeste, norte, leste, importada_em FROM cidade WHERE id = ?',
      ).get(info.lastInsertRowid);
      return res.status(201).json(cidade);
    } catch (e) {
      if (String(e?.message).includes('UNIQUE')) {
        return res.status(409).json({ erro: 'Cidade já cadastrada.' });
      }
      throw e;
    }
  });

  router.patch('/cidades/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ erro: 'ID de cidade inválido.' });
    const nome = typeof req.body?.nome === 'string' ? req.body.nome.trim() : '';
    if (!nome) return res.status(400).json({ erro: 'Informe o nome da cidade.' });
    const db = obterDb();
    const atual = db.prepare('SELECT id FROM cidade WHERE id = ?').get(id);
    if (!atual) return res.status(404).json({ erro: 'Cidade não encontrada.' });
    try {
      db.prepare('UPDATE cidade SET nome = ? WHERE id = ?').run(nome, id);
    } catch (falha) {
      if (String(falha?.message).includes('UNIQUE')) return res.status(409).json({ erro: 'Cidade já cadastrada.' });
      throw falha;
    }
    return res.json(db.prepare(
      'SELECT id, nome, lat, lon, sul, oeste, norte, leste, importada_em FROM cidade WHERE id = ?',
    ).get(id));
  });

  router.delete('/cidades/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ erro: 'ID de cidade inválido.' });
    const db = obterDb();
    if (!db.prepare('SELECT id FROM cidade WHERE id = ?').get(id)) {
      return res.status(404).json({ erro: 'Cidade não encontrada.' });
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      const ativa = db.prepare(
        `SELECT 1 AS existe FROM ocorrencia
         WHERE cidade_id = ? AND estado IN ('despachada', 'no_local', 'em_transporte') LIMIT 1`,
      ).get(id);
      if (ativa) throw Object.assign(new Error('Cidade tem ocorrência em atendimento.'), { status: 409 });
      db.prepare('DELETE FROM atendimento WHERE ocorrencia_id IN (SELECT id FROM ocorrencia WHERE cidade_id = ?)')
        .run(id);
      db.prepare('DELETE FROM cidade WHERE id = ?').run(id);
      db.exec('COMMIT');
    } catch (falha) {
      db.exec('ROLLBACK');
      if (falha?.status) return res.status(falha.status).json({ erro: falha.message });
      throw falha;
    }
    invalidarGrafo(db, id);
    return res.status(204).end();
  });

  router.post('/cidades/:id/importar', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ erro: 'ID de cidade inválido.' });
    }

    const db = obterDb();
    const cidade = db.prepare(
      'SELECT id, nome, lat, lon, sul, oeste, norte, leste FROM cidade WHERE id = ?',
    ).get(id);
    if (!cidade) {
      return res.status(404).json({ erro: 'Cidade não encontrada.' });
    }

    let dadosOsm;
    try {
      dadosOsm = await consultarOverpassFn(cidade);
    } catch (e) {
      return res.status(502).json({
        erro: e?.message || 'Falha ao consultar a Overpass API.',
      });
    }

    const { nos, trechos, hospitais } = converterOsm(dadosOsm);

    const inserirNo = db.prepare('INSERT INTO no (id, cidade_id, lat, lon) VALUES (?, ?, ?, ?)');
    const inserirTrecho = db.prepare(
      'INSERT INTO trecho (cidade_id, de, para, metros, segundos, nome) VALUES (?, ?, ?, ?, ?, ?)',
    );
    const buscarHospitalOsm = db.prepare(
      'SELECT id FROM hospital WHERE cidade_id = ? AND osm_id = ?',
    );
    const atualizarHospitalOsm = db.prepare(
      'UPDATE hospital SET nome = ?, lat = ?, lon = ? WHERE id = ?',
    );
    const inserirHospitalOsm = db.prepare(
      'INSERT INTO hospital (cidade_id, nome, lat, lon, capacidade, ocupacao, osm_id) VALUES (?, ?, ?, ?, NULL, 0, ?)',
    );

    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM trecho WHERE cidade_id = ?').run(cidade.id);
      db.prepare('DELETE FROM no WHERE cidade_id = ?').run(cidade.id);

      for (const n of nos) {
        inserirNo.run(n.id, cidade.id, n.lat, n.lon);
      }
      for (const t of trechos) {
        inserirTrecho.run(cidade.id, t.de, t.para, t.metros, t.segundos, t.nome);
      }
      for (const h of hospitais) {
        const existente = buscarHospitalOsm.get(cidade.id, h.osm_id);
        if (existente) {
          atualizarHospitalOsm.run(h.nome, h.lat, h.lon, existente.id);
        } else {
          inserirHospitalOsm.run(cidade.id, h.nome, h.lat, h.lon, h.osm_id);
        }
      }
      db.prepare("UPDATE cidade SET importada_em = datetime('now') WHERE id = ?").run(cidade.id);
      db.exec('COMMIT');
      invalidarGrafo(db, cidade.id);
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }

    return res.json({
      nos: nos.length,
      trechos: trechos.length,
      hospitais: hospitais.length,
    });
  });

  return router;
}
