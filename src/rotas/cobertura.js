import { Router } from 'express';
import { cobertura } from '../grafo/cobertura.js';
import { noMaisProximo } from '../grafo/proximo.js';
import { obterGrafo } from '../servicos/roteamento.js';

export function criarRotasCobertura(dbOuGetter) {
  const obterDb = typeof dbOuGetter === 'function' ? dbOuGetter : () => dbOuGetter;
  const router = Router();

  router.get('/cidades/:id/cobertura', (req, res) => {
    const cidadeId = Number(req.params.id);
    if (!Number.isInteger(cidadeId) || cidadeId <= 0) {
      return res.status(400).json({ erro: 'ID de cidade inválido.' });
    }
    const limiteBruto = req.query.limite;
    const limite = limiteBruto === undefined ? 900 : Number(limiteBruto);
    if ((limiteBruto !== undefined && String(limiteBruto).trim() === '')
      || !Number.isFinite(limite) || limite < 0) {
      return res.status(400).json({ erro: 'Limite deve ser um número não negativo em segundos.' });
    }
    const db = obterDb();
    if (!db.prepare('SELECT id FROM cidade WHERE id = ?').get(cidadeId)) {
      return res.status(404).json({ erro: 'Cidade não encontrada.' });
    }

    const { grafo } = obterGrafo(db, cidadeId);
    const nos = new Set(grafo.nos.keys());
    const hospitais = db.prepare(
      `SELECT lat, lon FROM hospital
       WHERE cidade_id = ? AND capacidade IS NOT NULL AND ocupacao < capacidade`,
    ).all(cidadeId);
    const origens = hospitais
      .map((hospital) => noMaisProximo(grafo, hospital, nos))
      .filter((id) => id !== null);
    const resultado = cobertura(grafo, origens, limite);
    const pontos = (ids) => ids.map((id) => {
      const no = grafo.nos.get(id);
      return { lat: no.lat, lon: no.lon };
    });
    return res.json({
      semAcesso: pontos(resultado.semAcesso),
      acimaDoLimite: pontos(resultado.acimaDoLimite),
      total: resultado.total,
    });
  });

  return router;
}
