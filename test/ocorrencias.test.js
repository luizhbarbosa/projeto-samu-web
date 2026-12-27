import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/db.js';
import { criarApp } from '../src/server.js';

test('registra e lista ocorrências por cidade', async () => {
  const db = abrirBanco(':memory:');
  const info = db.prepare(
    'INSERT INTO cidade (nome, lat, lon) VALUES (?, ?, ?)',
  ).run('Cidade de teste', -12, -38);
  const app = criarApp(db);
  const servidor = app.listen(0);
  const base = `http://localhost:${servidor.address().port}/api/cidades/${info.lastInsertRowid}/ocorrencias`;
  try {
    const criado = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat: -12.1, lon: -38.2, urgencia: 'alta', descricao: 'Colisão em cruzamento' }),
    });
    assert.equal(criado.status, 201);
    const ocorrencia = await criado.json();
    assert.equal(ocorrencia.estado, 'registrada');
    assert.equal(ocorrencia.urgencia, 'alta');

    const resposta = await fetch(base);
    assert.equal(resposta.status, 200);
    assert.deepEqual(await resposta.json(), [{ ...ocorrencia, atendimento_id: null }]);

    const invalida = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat: -12, lon: -38, urgencia: 'urgente' }),
    });
    assert.equal(invalida.status, 400);
    assert.deepEqual(await invalida.json(), { erro: 'Urgência inválida.' });
  } finally {
    await new Promise((resolve, reject) => servidor.close((erro) => erro ? reject(erro) : resolve()));
    db.close();
  }
});
