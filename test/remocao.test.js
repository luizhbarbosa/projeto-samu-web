import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/db.js';
import { criarApp } from '../src/server.js';

function iniciar(db) {
  const servidor = criarApp(db).listen(0);
  return {
    base: `http://localhost:${servidor.address().port}/api`,
    fechar: () => new Promise((resolve) => servidor.close(resolve)),
  };
}

test('PATCH atualiza nomes de cidade, base e hospital', async () => {
  const db = abrirBanco(':memory:');
  const app = iniciar(db);
  try {
    const cidadeId = Number(db.prepare('INSERT INTO cidade (nome, lat, lon) VALUES (?, 0, 0)')
      .run('Cidade antiga').lastInsertRowid);
    const baseId = Number(db.prepare('INSERT INTO base (cidade_id, nome, lat, lon) VALUES (?, ?, 0, 0)')
      .run(cidadeId, 'Base antiga').lastInsertRowid);
    const hospitalId = Number(db.prepare('INSERT INTO hospital (cidade_id, nome, lat, lon) VALUES (?, ?, 0, 0)')
      .run(cidadeId, 'Hospital antigo').lastInsertRowid);

    const cidade = await fetch(`${app.base}/cidades/${cidadeId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: 'Cidade nova' }),
    });
    assert.equal(cidade.status, 200);
    assert.equal((await cidade.json()).nome, 'Cidade nova');
    const base = await fetch(`${app.base}/bases/${baseId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: 'Base nova' }),
    });
    assert.equal((await base.json()).nome, 'Base nova');
    const hospital = await fetch(`${app.base}/hospitais/${hospitalId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: 'Hospital novo' }),
    });
    assert.equal((await hospital.json()).nome, 'Hospital novo');
  } finally {
    await app.fechar();
    db.close();
  }
});

test('bloqueia remoção de vínculos ativos e apaga histórico da cidade sem órfãos', async () => {
  const db = abrirBanco(':memory:');
  const app = iniciar(db);
  try {
    const cidadeId = Number(db.prepare('INSERT INTO cidade (nome, lat, lon) VALUES (?, 0, 0)')
      .run('Cidade com histórico').lastInsertRowid);
    const baseId = Number(db.prepare('INSERT INTO base (cidade_id, nome, lat, lon) VALUES (?, ?, 0, 0)')
      .run(cidadeId, 'Base com histórico').lastInsertRowid);
    const ambulanciaId = Number(db.prepare("INSERT INTO ambulancia (base_id, estado, lat, lon) VALUES (?, 'atendendo', 0, 0)")
      .run(baseId).lastInsertRowid);
    const hospitalId = Number(db.prepare('INSERT INTO hospital (cidade_id, nome, lat, lon, capacidade, ocupacao) VALUES (?, ?, 0, 0, 1, 1)')
      .run(cidadeId, 'Hospital com histórico').lastInsertRowid);
    const ocorrenciaId = Number(db.prepare(
      "INSERT INTO ocorrencia (cidade_id, lat, lon, urgencia, estado) VALUES (?, 0, 0, 'alta', 'despachada')",
    ).run(cidadeId).lastInsertRowid);
    db.prepare('INSERT INTO atendimento (ocorrencia_id, ambulancia_id, hospital_id) VALUES (?, ?, ?)')
      .run(ocorrenciaId, ambulanciaId, hospitalId);

    for (const caminho of [
      `/ambulancias/${ambulanciaId}`, `/bases/${baseId}`, `/hospitais/${hospitalId}`, `/cidades/${cidadeId}`,
    ]) {
      const resposta = await fetch(`${app.base}${caminho}`, { method: 'DELETE' });
      assert.equal(resposta.status, 409, caminho);
    }
    db.prepare("UPDATE ocorrencia SET estado = 'concluida' WHERE id = ?").run(ocorrenciaId);
    db.prepare("UPDATE ambulancia SET estado = 'disponivel' WHERE id = ?").run(ambulanciaId);
    const removida = await fetch(`${app.base}/cidades/${cidadeId}`, { method: 'DELETE' });
    assert.equal(removida.status, 204);
    assert.equal(db.prepare('SELECT count(*) AS total FROM atendimento').get().total, 0);
    assert.equal(db.prepare('SELECT count(*) AS total FROM cidade').get().total, 0);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally {
    await app.fechar();
    db.close();
  }
});

test('remove ambulância disponível, base sem vínculos e hospital sem atendimento', async () => {
  const db = abrirBanco(':memory:');
  const app = iniciar(db);
  try {
    const cidadeId = Number(db.prepare('INSERT INTO cidade (nome, lat, lon) VALUES (?, 0, 0)')
      .run('Cidade removível').lastInsertRowid);
    const baseId = Number(db.prepare('INSERT INTO base (cidade_id, nome, lat, lon) VALUES (?, ?, 0, 0)')
      .run(cidadeId, 'Base removível').lastInsertRowid);
    const ambulanciaId = Number(db.prepare('INSERT INTO ambulancia (base_id, lat, lon) VALUES (?, 0, 0)')
      .run(baseId).lastInsertRowid);
    const hospitalId = Number(db.prepare('INSERT INTO hospital (cidade_id, nome, lat, lon) VALUES (?, ?, 0, 0)')
      .run(cidadeId, 'Hospital removível').lastInsertRowid);

    assert.equal((await fetch(`${app.base}/ambulancias/${ambulanciaId}`, { method: 'DELETE' })).status, 204);
    assert.equal((await fetch(`${app.base}/bases/${baseId}`, { method: 'DELETE' })).status, 204);
    assert.equal((await fetch(`${app.base}/hospitais/${hospitalId}`, { method: 'DELETE' })).status, 204);
  } finally {
    await app.fechar();
    db.close();
  }
});
