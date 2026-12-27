import { Router } from 'express';
import { invalidarGrafo } from '../servicos/roteamento.js';

const RAIO_TERRA = 6_371_000;
const RAD_POR_GRAU = Math.PI / 180;

function inteiroPositivo(valor) {
  const numero = Number(valor);
  return Number.isInteger(numero) && numero > 0 ? numero : null;
}

function pontoValido(latBruto, lonBruto) {
  if (String(latBruto ?? '').trim() === '' || String(lonBruto ?? '').trim() === '') return null;
  const lat = Number(latBruto);
  const lon = Number(lonBruto);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return null;
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

function distanciaAteSegmento(ponto, de, para) {
  const fatorX = RAIO_TERRA * RAD_POR_GRAU * Math.cos(ponto.lat * RAD_POR_GRAU);
  const fatorY = RAIO_TERRA * RAD_POR_GRAU;
  const x1 = (de.lon - ponto.lon) * fatorX;
  const y1 = (de.lat - ponto.lat) * fatorY;
  const x2 = (para.lon - ponto.lon) * fatorX;
  const y2 = (para.lat - ponto.lat) * fatorY;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const tamanho = dx * dx + dy * dy;
  const fracao = tamanho === 0 ? 0 : Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / tamanho));
  return Math.hypot(x1 + fracao * dx, y1 + fracao * dy);
}

export function criarRotasTrechos(dbOuGetter) {
  const obterDb = typeof dbOuGetter === 'function' ? dbOuGetter : () => dbOuGetter;
  const router = Router();

  router.get('/cidades/:id/trechos', (req, res) => {
    const cidadeId = inteiroPositivo(req.params.id);
    if (!cidadeId) return res.status(400).json({ erro: 'ID de cidade inválido.' });
    const db = obterDb();
    const cidade = db.prepare('SELECT id FROM cidade WHERE id = ?').get(cidadeId);
    if (!cidade) return res.status(404).json({ erro: 'Cidade não encontrada.' });

    if (req.query.estado === 'alterados') {
      const trechos = db.prepare(
        `SELECT t.id, t.de AS de_id, t.para AS para_id, t.nome, t.estado, n1.lat AS de_lat, n1.lon AS de_lon,
                n2.lat AS para_lat, n2.lon AS para_lon
         FROM trecho t
         JOIN no n1 ON n1.cidade_id = t.cidade_id AND n1.id = t.de
         JOIN no n2 ON n2.cidade_id = t.cidade_id AND n2.id = t.para
         WHERE t.cidade_id = ? AND t.estado <> 'livre'
         ORDER BY t.id`,
      ).all(cidade.id);
      const unicos = new Map();
      for (const trecho of trechos) {
        const chave = `${Math.min(trecho.de_id, trecho.para_id)}:${Math.max(trecho.de_id, trecho.para_id)}`;
        if (!unicos.has(chave)) {
          unicos.set(chave, {
            id: trecho.id,
            nome: trecho.nome,
            estado: trecho.estado,
            de: { lat: trecho.de_lat, lon: trecho.de_lon },
            para: { lat: trecho.para_lat, lon: trecho.para_lon },
          });
        }
      }
      return res.json([...unicos.values()]);
    }
    if (req.query.estado !== undefined) {
      return res.status(400).json({ erro: 'Filtro de estado inválido.' });
    }
    if (req.query.lat === undefined || req.query.lon === undefined) {
      return res.status(400).json({ erro: 'Informe latitude e longitude.' });
    }
    const ponto = pontoValido(req.query.lat, req.query.lon);
    if (!ponto) return res.status(400).json({ erro: 'Coordenadas inválidas.' });

    const trechos = db.prepare(
      `SELECT t.id, t.de AS de_id, t.para AS para_id, t.nome, t.estado, n1.lat AS de_lat, n1.lon AS de_lon,
              n2.lat AS para_lat, n2.lon AS para_lon
       FROM trecho t
       JOIN no n1 ON n1.cidade_id = t.cidade_id AND n1.id = t.de
       JOIN no n2 ON n2.cidade_id = t.cidade_id AND n2.id = t.para
       WHERE t.cidade_id = ? ORDER BY t.id`,
    ).all(cidade.id);
    let maisProximo = null;
    let menorDistancia = 50;
    for (const trecho of trechos) {
      const de = { lat: trecho.de_lat, lon: trecho.de_lon };
      const para = { lat: trecho.para_lat, lon: trecho.para_lon };
      const distancia = distanciaAteSegmento(ponto, de, para);
      if (distancia <= menorDistancia) {
        menorDistancia = distancia;
        maisProximo = { id: trecho.id, nome: trecho.nome, estado: trecho.estado, de, para };
      }
    }
    if (!maisProximo) return res.status(404).json({ erro: 'Nenhum trecho a até 50 m do ponto.' });
    return res.json(maisProximo);
  });

  router.patch('/trechos/:id', (req, res) => {
    const id = inteiroPositivo(req.params.id);
    if (!id) return res.status(400).json({ erro: 'ID de trecho inválido.' });
    const estado = req.body?.estado;
    if (!['livre', 'congestionado', 'bloqueado'].includes(estado)) {
      return res.status(400).json({ erro: 'Estado de via inválido.' });
    }
    const db = obterDb();
    const trecho = db.prepare('SELECT id, cidade_id, de, para FROM trecho WHERE id = ?').get(id);
    if (!trecho) return res.status(404).json({ erro: 'Trecho não encontrado.' });
    db.prepare(
      `UPDATE trecho SET estado = ?
       WHERE cidade_id = ? AND ((de = ? AND para = ?) OR (de = ? AND para = ?))`,
    ).run(estado, trecho.cidade_id, trecho.de, trecho.para, trecho.para, trecho.de);
    invalidarGrafo(db, trecho.cidade_id);
    return res.json({ id: trecho.id, estado });
  });

  return router;
}
