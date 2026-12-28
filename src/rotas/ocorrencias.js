import { Router } from 'express';
import {
  avancarAtendimento,
  ambulanciaChegou,
  cancelarOcorrencia,
  despacharOcorrencia,
  recalcularAtendimento,
  sugerirAmbulancia,
} from '../servicos/despacho.js';
import { atenderFila } from '../servicos/fila-ocorrencias.js';

function inteiroPositivo(valor) {
  const numero = Number(valor);
  return Number.isInteger(numero) && numero > 0 ? numero : null;
}

function coordenadasValidas(lat, lon) {
  const latitude = Number(lat);
  const longitude = Number(lon);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) return null;
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) return null;
  return { lat: latitude, lon: longitude };
}

export function criarRotasOcorrencias(dbOuGetter) {
  const obterDb = typeof dbOuGetter === 'function' ? dbOuGetter : () => dbOuGetter;
  const router = Router();

  function obterCidade(db, idParam, res) {
    const id = inteiroPositivo(idParam);
    if (!id) {
      res.status(400).json({ erro: 'ID de cidade inválido.' });
      return null;
    }
    const cidade = db.prepare('SELECT id FROM cidade WHERE id = ?').get(id);
    if (!cidade) {
      res.status(404).json({ erro: 'Cidade não encontrada.' });
      return null;
    }
    return cidade;
  }

  router.get('/cidades/:id/ocorrencias', (req, res) => {
    const db = obterDb();
    const cidade = obterCidade(db, req.params.id, res);
    if (!cidade) return;
    const ocorrencias = db.prepare(
      `SELECT o.id, o.cidade_id, o.lat, o.lon, o.urgencia, o.descricao, o.estado, o.criada_em,
              (SELECT at.id FROM atendimento at WHERE at.ocorrencia_id = o.id ORDER BY at.id DESC LIMIT 1) AS atendimento_id,
              (SELECT at.ambulancia_id FROM atendimento at WHERE at.ocorrencia_id = o.id ORDER BY at.id DESC LIMIT 1) AS ambulancia_id
       FROM ocorrencia o WHERE o.cidade_id = ? ORDER BY o.criada_em DESC, o.id DESC`,
    ).all(cidade.id);
    return res.json(ocorrencias);
  });

  router.get('/cidades/:id/atendimentos', (req, res) => {
    const db = obterDb();
    const cidade = obterCidade(db, req.params.id, res);
    if (!cidade) return;
    const ativos = req.query.ativos === '1';
    const atendimentos = db.prepare(
      `SELECT at.id AS atendimento_id, at.ocorrencia_id, at.ambulancia_id, at.hospital_id,
              at.rota_ida, at.rota_hospital, at.seg_ida, at.seg_hospital,
              o.estado, o.cidade_id
       FROM atendimento at JOIN ocorrencia o ON o.id = at.ocorrencia_id
       WHERE o.cidade_id = ? ${ativos ? "AND o.estado IN ('despachada', 'no_local', 'em_transporte')" : ''}
       ORDER BY at.id`,
    ).all(cidade.id).map((atendimento) => ({
      ...atendimento,
      rota_ida: atendimento.rota_ida ? JSON.parse(atendimento.rota_ida) : null,
      rota_hospital: atendimento.rota_hospital ? JSON.parse(atendimento.rota_hospital) : null,
    }));
    return res.json(atendimentos);
  });

  router.post('/cidades/:id/ocorrencias', (req, res) => {
    const db = obterDb();
    const cidade = obterCidade(db, req.params.id, res);
    if (!cidade) return;
    const corpo = req.body ?? {};
    const coords = coordenadasValidas(corpo.lat, corpo.lon);
    if (!coords) return res.status(400).json({ erro: 'Coordenadas inválidas.' });
    if (!['alta', 'media', 'baixa'].includes(corpo.urgencia)) {
      return res.status(400).json({ erro: 'Urgência inválida.' });
    }
    if (corpo.descricao !== undefined && typeof corpo.descricao !== 'string') {
      return res.status(400).json({ erro: 'Descrição inválida.' });
    }
    const descricao = typeof corpo.descricao === 'string' ? corpo.descricao.trim() : '';
    const info = db.prepare(
      `INSERT INTO ocorrencia (cidade_id, lat, lon, urgencia, descricao, estado)
       VALUES (?, ?, ?, ?, ?, 'registrada')`,
    ).run(cidade.id, coords.lat, coords.lon, corpo.urgencia, descricao || null);
    const ocorrencia = db.prepare(
      `SELECT id, cidade_id, lat, lon, urgencia, descricao, estado, criada_em
       FROM ocorrencia WHERE id = ?`,
    ).get(info.lastInsertRowid);
    return res.status(201).json(ocorrencia);
  });

  router.post('/ocorrencias/:id/sugerir', (req, res) => {
    try {
      return res.json({ sugestao: sugerirAmbulancia(obterDb(), req.params.id) });
    } catch (falha) {
      if (falha?.status) return res.status(falha.status).json({ erro: falha.message });
      throw falha;
    }
  });

  router.post('/ocorrencias/:id/despachar', (req, res) => {
    try {
      return res.json(despacharOcorrencia(obterDb(), req.params.id));
    } catch (falha) {
      if (falha?.status) return res.status(falha.status).json({ erro: falha.message });
      throw falha;
    }
  });

  router.post('/ocorrencias/:id/cancelar', (req, res) => {
    try {
      return res.json(cancelarOcorrencia(obterDb(), req.params.id, req.body?.noAtual ?? null));
    } catch (falha) {
      if (falha?.status) return res.status(falha.status).json({ erro: falha.message });
      throw falha;
    }
  });

  router.post('/atendimentos/:id/avancar', (req, res) => {
    try {
      return res.json(avancarAtendimento(obterDb(), req.params.id));
    } catch (falha) {
      if (falha?.status) return res.status(falha.status).json({ erro: falha.message });
      throw falha;
    }
  });

  router.post('/atendimentos/:id/recalcular', (req, res) => {
    const noAtual = Number(req.body?.noAtual);
    if (!Number.isInteger(noAtual) || noAtual <= 0) {
      return res.status(400).json({ erro: 'Nó atual inválido.' });
    }
    try {
      return res.json(recalcularAtendimento(obterDb(), req.params.id, noAtual));
    } catch (falha) {
      if (falha?.status) return res.status(falha.status).json({ erro: falha.message });
      throw falha;
    }
  });

  router.post('/ambulancias/:id/chegou', (req, res) => {
    try {
      const db = obterDb();
      const ambulancia = ambulanciaChegou(db, req.params.id);
      const base = db.prepare('SELECT cidade_id FROM base WHERE id = ?').get(ambulancia.base_id);
      const despacho = atenderFila(db, base.cidade_id);
      return res.json({ ...ambulancia, despacho });
    } catch (falha) {
      if (falha?.status) return res.status(falha.status).json({ erro: falha.message });
      throw falha;
    }
  });

  return router;
}
