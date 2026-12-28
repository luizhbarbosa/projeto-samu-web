import { Router } from 'express';

function inteiroPositivo(valor) {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function criarRotasAmbulancias(dbOuGetter) {
  const obterDb = typeof dbOuGetter === 'function' ? dbOuGetter : () => dbOuGetter;
  const router = Router();

  router.get('/cidades/:id/ambulancias', (req, res) => {
    const id = inteiroPositivo(req.params.id);
    if (!id) return res.status(400).json({ erro: 'ID de cidade inválido.' });

    const db = obterDb();
    const cidade = db.prepare('SELECT id FROM cidade WHERE id = ?').get(id);
    if (!cidade) return res.status(404).json({ erro: 'Cidade não encontrada.' });

    const ambulancias = db.prepare(
      `SELECT a.id, a.base_id, a.estado, a.lat, a.lon, b.nome AS base_nome, b.cidade_id
       FROM ambulancia a
       JOIN base b ON b.id = a.base_id
       WHERE b.cidade_id = ?
       ORDER BY a.id`,
    ).all(cidade.id);

    return res.json(ambulancias);
  });

  router.post('/bases/:id/ambulancias', (req, res) => {
    const baseId = inteiroPositivo(req.params.id);
    if (!baseId) return res.status(400).json({ erro: 'ID de base inválido.' });

    const db = obterDb();
    const base = db.prepare(
      'SELECT id, cidade_id, nome, lat, lon FROM base WHERE id = ?',
    ).get(baseId);
    if (!base) return res.status(404).json({ erro: 'Base não encontrada.' });

    const info = db.prepare(
      "INSERT INTO ambulancia (base_id, estado, lat, lon) VALUES (?, 'disponivel', ?, ?)",
    ).run(base.id, base.lat, base.lon);

    const ambulancia = db.prepare(
      `SELECT a.id, a.base_id, a.estado, a.lat, a.lon, b.nome AS base_nome, b.cidade_id
       FROM ambulancia a
       JOIN base b ON b.id = a.base_id
       WHERE a.id = ?`,
    ).get(info.lastInsertRowid);

    return res.status(201).json(ambulancia);
  });

  router.delete('/ambulancias/:id', (req, res) => {
    const id = inteiroPositivo(req.params.id);
    if (!id) return res.status(400).json({ erro: 'ID de ambulância inválido.' });
    const db = obterDb();
    const ambulancia = db.prepare('SELECT id, estado FROM ambulancia WHERE id = ?').get(id);
    if (!ambulancia) return res.status(404).json({ erro: 'Ambulância não encontrada.' });
    if (ambulancia.estado !== 'disponivel') {
      return res.status(409).json({ erro: 'Ambulância precisa estar disponível para ser removida.' });
    }
    if (db.prepare('SELECT 1 AS existe FROM atendimento WHERE ambulancia_id = ? LIMIT 1').get(id)) {
      return res.status(409).json({ erro: 'Ambulância está ligada a um atendimento.' });
    }
    db.prepare('DELETE FROM ambulancia WHERE id = ?').run(id);
    return res.status(204).end();
  });

  return router;
}
