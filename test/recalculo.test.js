import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/db.js';
import { criarApp } from '../src/server.js';

function preparar(db) {
  const cidadeId = Number(db.prepare('INSERT INTO cidade (nome, lat, lon) VALUES (?, 0, 0)')
    .run('Cidade recálculo').lastInsertRowid);
  const inserirNo = db.prepare('INSERT INTO no (id, cidade_id, lat, lon) VALUES (?, ?, ?, ?)');
  [[1, 0, 0], [2, 0, 0.001], [3, 0, 0.002], [4, 0.001, 0.001]].forEach(([id, lat, lon]) =>
    inserirNo.run(id, cidadeId, lat, lon));
  const inserirTrecho = db.prepare('INSERT INTO trecho (cidade_id, de, para, metros, segundos) VALUES (?, ?, ?, ?, ?)');
  [[1, 2, 100, 10], [2, 1, 100, 10], [2, 3, 100, 10], [3, 2, 100, 10],
    [1, 4, 150, 20], [4, 1, 150, 20], [4, 3, 150, 20], [3, 4, 150, 20]]
    .forEach(([de, para, metros, segundos]) => inserirTrecho.run(cidadeId, de, para, metros, segundos));
  const baseId = Number(db.prepare('INSERT INTO base (cidade_id, nome, lat, lon) VALUES (?, ?, 0, 0)')
    .run(cidadeId, 'Base').lastInsertRowid);
  db.prepare('INSERT INTO ambulancia (base_id, lat, lon) VALUES (?, 0, 0)').run(baseId);
  const hospitalId = Number(db.prepare(
    'INSERT INTO hospital (cidade_id, nome, lat, lon, capacidade, ocupacao) VALUES (?, ?, 0, 0, 1, 0)',
  ).run(cidadeId, 'Hospital').lastInsertRowid);
  const ocorrenciaId = Number(db.prepare(
    "INSERT INTO ocorrencia (cidade_id, lat, lon, urgencia, estado) VALUES (?, 0, 0.002, 'alta', 'registrada')",
  ).run(cidadeId).lastInsertRowid);
  return { cidadeId, ocorrenciaId, hospitalId };
}

test('recalcula a partir do nó atual e evita a via bloqueada', async () => {
  const db = abrirBanco(':memory:');
  const { ocorrenciaId } = preparar(db);
  const servidor = criarApp(db).listen(0);
  const base = `http://localhost:${servidor.address().port}/api`;
  try {
    const despacho = await (await fetch(`${base}/ocorrencias/${ocorrenciaId}/despachar`, { method: 'POST' })).json();
    assert.deepEqual(despacho.rota_ida.map((p) => p.id), [1, 2, 3]);
    const via = db.prepare('SELECT id FROM trecho WHERE de = 1 AND para = 2').get();
    const bloqueio = await fetch(`${base}/trechos/${via.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ estado: 'bloqueado' }),
    });
    assert.equal(bloqueio.status, 200);
    const resposta = await fetch(`${base}/atendimentos/${despacho.atendimento_id}/recalcular`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ noAtual: 1 }),
    });
    assert.equal(resposta.status, 200);
    const dados = await resposta.json();
    assert.deepEqual(dados.rota.map((p) => p.id), [1, 4, 3]);
    assert.equal(dados.rota_hospital.at(-1).id, 1);
    assert.equal(db.prepare('SELECT hospital_id FROM atendimento WHERE id = ?').get(despacho.atendimento_id).hospital_id, 1);
    await fetch(`${base}/atendimentos/${despacho.atendimento_id}/avancar`, { method: 'POST' });
    await fetch(`${base}/atendimentos/${despacho.atendimento_id}/avancar`, { method: 'POST' });
    const transporte = await fetch(`${base}/atendimentos/${despacho.atendimento_id}/recalcular`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ noAtual: 3 }),
    });
    assert.deepEqual((await transporte.json()).rota.map((p) => p.id), [3, 4, 1]);
  } finally {
    await new Promise((resolve) => servidor.close(resolve));
    db.close();
  }
});

test('sem alternativa retorna 422 e preserva a rota salva; nó inválido retorna 400', async () => {
  const db = abrirBanco(':memory:');
  const { ocorrenciaId } = preparar(db);
  const servidor = criarApp(db).listen(0);
  const base = `http://localhost:${servidor.address().port}/api`;
  try {
    const despacho = await (await fetch(`${base}/ocorrencias/${ocorrenciaId}/despachar`, { method: 'POST' })).json();
    const original = db.prepare('SELECT rota_ida FROM atendimento WHERE id = ?').get(despacho.atendimento_id).rota_ida;
    for (const [de, para] of [[1, 2], [1, 4]]) {
      const via = db.prepare('SELECT id FROM trecho WHERE de = ? AND para = ?').get(de, para);
      await fetch(`${base}/trechos/${via.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ estado: 'bloqueado' }),
      });
    }
    const falha = await fetch(`${base}/atendimentos/${despacho.atendimento_id}/recalcular`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ noAtual: 1 }),
    });
    assert.equal(falha.status, 422);
    assert.equal((await falha.json()).erro, 'Sem rota alternativa.');
    assert.equal(db.prepare('SELECT rota_ida FROM atendimento WHERE id = ?').get(despacho.atendimento_id).rota_ida, original);
    const invalido = await fetch(`${base}/atendimentos/${despacho.atendimento_id}/recalcular`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ noAtual: 999 }),
    });
    assert.equal(invalido.status, 400);
  } finally {
    await new Promise((resolve) => servidor.close(resolve));
    db.close();
  }
});
