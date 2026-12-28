import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/db.js';
import { criarApp } from '../src/server.js';

test('lista apenas atendimentos ativos da cidade e devolve rotas para retomada', async () => {
  const db = abrirBanco(':memory:');
  const cidadeId = Number(db.prepare('INSERT INTO cidade (nome, lat, lon) VALUES (?, 0, 0)')
    .run('Cidade retomada').lastInsertRowid);
  const baseId = Number(db.prepare('INSERT INTO base (cidade_id, nome, lat, lon) VALUES (?, ?, 0, 0)')
    .run(cidadeId, 'Base').lastInsertRowid);
  const ambulanciaId = Number(db.prepare('INSERT INTO ambulancia (base_id, lat, lon) VALUES (?, 0, 0)')
    .run(baseId).lastInsertRowid);
  const hospitalId = Number(db.prepare('INSERT INTO hospital (cidade_id, nome, lat, lon) VALUES (?, ?, 0, 0)')
    .run(cidadeId, 'Hospital').lastInsertRowid);
  const ativaId = Number(db.prepare(
    "INSERT INTO ocorrencia (cidade_id, lat, lon, urgencia, estado) VALUES (?, 0, 0, 'alta', 'em_transporte')",
  ).run(cidadeId).lastInsertRowid);
  const concluidaId = Number(db.prepare(
    "INSERT INTO ocorrencia (cidade_id, lat, lon, urgencia, estado) VALUES (?, 0, 0, 'media', 'concluida')",
  ).run(cidadeId).lastInsertRowid);
  const rota = JSON.stringify([{ id: 1, lat: 0, lon: 0 }]);
  db.prepare('INSERT INTO atendimento (ocorrencia_id, ambulancia_id, hospital_id, rota_ida, rota_hospital, seg_ida, seg_hospital) VALUES (?, ?, ?, ?, ?, 10, 20)')
    .run(ativaId, ambulanciaId, hospitalId, rota, rota);
  db.prepare('INSERT INTO atendimento (ocorrencia_id, ambulancia_id) VALUES (?, ?)')
    .run(concluidaId, ambulanciaId);
  const servidor = criarApp(db).listen(0);
  try {
    const base = `http://localhost:${servidor.address().port}/api`;
    const resposta = await fetch(`${base}/cidades/${cidadeId}/atendimentos?ativos=1`);
    assert.equal(resposta.status, 200);
    const itens = await resposta.json();
    assert.equal(itens.length, 1);
    assert.equal(itens[0].estado, 'em_transporte');
    assert.deepEqual(itens[0].rota_hospital, [{ id: 1, lat: 0, lon: 0 }]);
    assert.equal(itens[0].seg_hospital, 20);
  } finally {
    await new Promise((resolve) => servidor.close(resolve));
    db.close();
  }
});
