import { Router } from 'express';

const POR_PAGINA = 20;

export function criarRotasHistorico(dbOuGetter) {
  const obterDb = typeof dbOuGetter === 'function' ? dbOuGetter : () => dbOuGetter;
  const router = Router();

  router.get('/cidades/:id/historico', (req, res) => {
    const cidadeId = Number(req.params.id);
    if (!Number.isInteger(cidadeId) || cidadeId <= 0) {
      return res.status(400).json({ erro: 'ID de cidade inválido.' });
    }
    const paginaBruta = req.query.pagina;
    const pagina = paginaBruta === undefined ? 1 : Number(paginaBruta);
    if ((paginaBruta !== undefined && String(paginaBruta).trim() === '')
      || !Number.isInteger(pagina) || pagina <= 0) {
      return res.status(400).json({ erro: 'Página deve ser um inteiro positivo.' });
    }

    const db = obterDb();
    if (!db.prepare('SELECT id FROM cidade WHERE id = ?').get(cidadeId)) {
      return res.status(404).json({ erro: 'Cidade não encontrada.' });
    }
    const filtro = "cidade_id = ? AND estado IN ('concluida', 'cancelada')";
    const total = db.prepare(`SELECT COUNT(*) AS total FROM ocorrencia WHERE ${filtro}`).get(cidadeId).total;
    const itens = db.prepare(
      `SELECT o.id, o.urgencia, o.descricao, o.estado, o.criada_em,
              at.ambulancia_id, at.hospital_id, h.nome AS hospital,
              at.seg_ida, at.seg_hospital
       FROM ocorrencia o
       LEFT JOIN atendimento at ON at.id = (
         SELECT MAX(at2.id) FROM atendimento at2 WHERE at2.ocorrencia_id = o.id
       )
       LEFT JOIN hospital h ON h.id = at.hospital_id
       WHERE o.${filtro}
       ORDER BY o.criada_em DESC, o.id DESC
       LIMIT ? OFFSET ?`,
    ).all(cidadeId, POR_PAGINA, (pagina - 1) * POR_PAGINA);
    return res.json({ itens, total });
  });

  return router;
}
