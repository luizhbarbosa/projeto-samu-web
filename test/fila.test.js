import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/db.js';
import { criarApp } from '../src/server.js';
import { atenderFila, proximaPendente } from '../src/servicos/fila-ocorrencias.js';
import { ambulanciaChegou } from '../src/servicos/despacho.js';

function preparar(db) {
  const cidadeId = Number(db.prepare('INSERT INTO cidade (nome, lat, lon) VALUES (?, 0, 0)')
    .run('Cidade fila').lastInsertRowid);
  db.prepare('INSERT INTO no (id, cidade_id, lat, lon) VALUES (1, ?, 0, 0), (2, ?, 0, 0.01)')
    .run(cidadeId, cidadeId);
  db.prepare('INSERT INTO trecho (cidade_id, de, para, metros, segundos) VALUES (?, 1, 2, 1000, 10), (?, 2, 1, 1000, 10)')
    .run(cidadeId, cidadeId);
  const baseId = Number(db.prepare('INSERT INTO base (cidade_id, nome, lat, lon) VALUES (?, ?, 0, 0)')
    .run(cidadeId, 'Base fila').lastInsertRowid);
  const ambulanciaId = Number(db.prepare("INSERT INTO ambulancia (base_id, estado, lat, lon) VALUES (?, 'retornando', 0, 0)")
    .run(baseId).lastInsertRowid);
  const criarOcorrencia = db.prepare(
    'INSERT INTO ocorrencia (cidade_id, lat, lon, urgencia, estado, criada_em) VALUES (?, 0, 0.01, ?, \'pendente\', ?)');
  const mediaAntiga = Number(criarOcorrencia.run(cidadeId, 'media', '2026-01-01 10:00:00').lastInsertRowid);
  const alta1 = Number(criarOcorrencia.run(cidadeId, 'alta', '2026-01-01 10:01:00').lastInsertRowid);
  const alta2 = Number(criarOcorrencia.run(cidadeId, 'alta', '2026-01-01 10:02:00').lastInsertRowid);
  return { cidadeId, ambulanciaId, mediaAntiga, alta1, alta2 };
}

test('prioriza alta sobre média mais antiga e atende altas por ordem de chegada', () => {
  const db = abrirBanco(':memory:');
  try {
    const { cidadeId, ambulanciaId, mediaAntiga, alta1, alta2 } = preparar(db);
    assert.equal(proximaPendente(db, cidadeId).id, alta1);

    ambulanciaChegou(db, ambulanciaId);
    const primeiro = atenderFila(db, cidadeId);
    assert.equal(primeiro.ocorrencia_id, alta1);
    assert.equal(db.prepare('SELECT estado FROM ocorrencia WHERE id = ?').get(mediaAntiga).estado, 'pendente');

    db.prepare("UPDATE ambulancia SET estado = 'retornando' WHERE id = ?").run(ambulanciaId);
    ambulanciaChegou(db, ambulanciaId);
    const segundo = atenderFila(db, cidadeId);
    assert.equal(segundo.ocorrencia_id, alta2);
  } finally {
    db.close();
  }
});

test('fila vazia retorna null e chegada da ambulância responde com o despacho da fila', async () => {
  const db = abrirBanco(':memory:');
  const { cidadeId, ambulanciaId, alta1 } = preparar(db);
  db.prepare('UPDATE ocorrencia SET estado = \'concluida\' WHERE id = ?').run(alta1);
  assert.equal(atenderFila(db, cidadeId), null);
  db.prepare("UPDATE ambulancia SET estado = 'retornando' WHERE id = ?").run(ambulanciaId);
  db.prepare("UPDATE ocorrencia SET estado = 'pendente' WHERE id = ?").run(alta1);
  const servidor = criarApp(db).listen(0);
  try {
    const resposta = await fetch(`http://localhost:${servidor.address().port}/api/ambulancias/${ambulanciaId}/chegou`, { method: 'POST' });
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.equal(corpo.estado, 'disponivel');
    assert.equal(corpo.despacho.ocorrencia_id, alta1);
  } finally {
    await new Promise((resolve) => servidor.close(resolve));
    db.close();
  }
});

test('fila tenta a próxima ocorrência quando a mais urgente não tem rota', () => {
  const db = abrirBanco(':memory:');
  try {
    const { cidadeId, mediaAntiga, alta1, alta2 } = preparar(db);
    db.prepare('UPDATE ocorrencia SET lat = 1, lon = 1 WHERE id = ?').run(alta1);
    db.prepare("UPDATE ocorrencia SET estado = 'concluida' WHERE id = ?").run(alta2);
    db.prepare("UPDATE ambulancia SET estado = 'disponivel' WHERE base_id IN (SELECT id FROM base WHERE cidade_id = ?)")
      .run(cidadeId);
    assert.equal(atenderFila(db, cidadeId).ocorrencia_id, mediaAntiga);
    assert.equal(db.prepare('SELECT estado FROM ocorrencia WHERE id = ?').get(alta1).estado, 'pendente');
  } finally {
    db.close();
  }
});
