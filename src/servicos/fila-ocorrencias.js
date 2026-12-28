import { despacharOcorrencia } from './despacho.js';

function erro(status, mensagem) {
  const falha = new Error(mensagem);
  falha.status = status;
  return falha;
}

export function proximaPendente(db, cidadeId) {
  const id = Number(cidadeId);
  if (!Number.isInteger(id) || id <= 0) throw erro(400, 'ID de cidade inválido.');
  return db.prepare(
    `SELECT id, urgencia, criada_em FROM ocorrencia
     WHERE cidade_id = ? AND estado = 'pendente'
     ORDER BY CASE urgencia WHEN 'alta' THEN 0 WHEN 'media' THEN 1 ELSE 2 END,
              criada_em, id`,
  ).get(id) ?? null;
}

export function atenderFila(db, cidadeId) {
  const id = Number(cidadeId);
  if (!Number.isInteger(id) || id <= 0) throw erro(400, 'ID de cidade inválido.');
  const pendentes = db.prepare(
    `SELECT id FROM ocorrencia WHERE cidade_id = ? AND estado = 'pendente'
     ORDER BY CASE urgencia WHEN 'alta' THEN 0 WHEN 'media' THEN 1 ELSE 2 END,
              criada_em, id`,
  ).all(id);
  for (const ocorrencia of pendentes) {
    try {
      const despacho = despacharOcorrencia(db, ocorrencia.id);
      if (despacho.estado === 'despachada') return despacho;
      return null;
    } catch (falha) {
      if (falha?.status !== 422) throw falha;
    }
  }
  return null;
}
