import { Router } from 'express';
import { buscarCidades } from '../servicos/geocodificacao.js';

export function criarRotasGeocodificacao(buscar = buscarCidades) {
  const router = Router();

  router.get('/geocodificar', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) return res.status(400).json({ erro: 'Informe o parâmetro q.' });

    try {
      const cidades = await buscar(q);
      res.json(cidades);
    } catch (e) {
      const status = e?.status === 400 ? 400 : 502;
      res.status(status).json({
        erro: e?.message || 'Falha ao consultar o serviço de geocodificação.',
      });
    }
  });

  return router;
}
