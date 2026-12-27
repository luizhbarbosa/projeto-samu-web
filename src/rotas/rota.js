import { Router } from 'express';
import { calcularRota } from '../servicos/roteamento.js';

function pontoValido(p) {
  if (!p || typeof p !== 'object') return null;
  const lat = Number(p.lat);
  const lon = Number(p.lon);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return null;
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

export function criarRotasRota(dbOuGetter) {
  const obterDb = typeof dbOuGetter === 'function' ? dbOuGetter : () => dbOuGetter;
  const router = Router();

  router.post('/cidades/:id/rota', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ erro: 'ID de cidade inválido.' });
    }

    const de = pontoValido(req.body?.de);
    const para = pontoValido(req.body?.para);
    if (!de || !para) {
      return res.status(400).json({ erro: 'Informe pontos de origem e destino válidos.' });
    }

    const db = obterDb();
    const cidade = db.prepare('SELECT id FROM cidade WHERE id = ?').get(id);
    if (!cidade) {
      return res.status(404).json({ erro: 'Cidade não encontrada.' });
    }

    try {
      const rota = calcularRota(db, cidade.id, de, para);
      return res.json(rota);
    } catch (e) {
      if (e?.status === 422) {
        return res.status(422).json({ erro: e.message });
      }
      throw e;
    }
  });

  return router;
}
