import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/db.js';
import { criarApp } from '../src/server.js';
import { obterGrafo, invalidarGrafo } from '../src/servicos/roteamento.js';

function popularCidadeComMaoUnica(db) {
  const { lastInsertRowid: cidadeId } = db.prepare(
    'INSERT INTO cidade (nome, lat, lon) VALUES (?, ?, ?)',
  ).run('Teste', -22.9, -47.06);

  // Triângulo orientado: 1 -> 2 -> 3 -> 1 (fortemente conexo, respeita mão única)
  const insNo = db.prepare('INSERT INTO no (id, cidade_id, lat, lon) VALUES (?, ?, ?, ?)');
  insNo.run(1, cidadeId, -22.900, -47.060);
  insNo.run(2, cidadeId, -22.900, -47.058);
  insNo.run(3, cidadeId, -22.902, -47.059);

  const insTrecho = db.prepare(
    'INSERT INTO trecho (cidade_id, de, para, metros, segundos) VALUES (?, ?, ?, ?, ?)',
  );
  insTrecho.run(cidadeId, 1, 2, 200, 20);
  insTrecho.run(cidadeId, 2, 3, 250, 25);
  insTrecho.run(cidadeId, 3, 1, 250, 25);

  return cidadeId;
}

test('roteamento mantém grafo em cache e invalida sob demanda', () => {
  const db = abrirBanco(':memory:');
  const cidadeId = popularCidadeComMaoUnica(db);

  const g1 = obterGrafo(db, cidadeId);
  const g2 = obterGrafo(db, cidadeId);
  assert.equal(g1, g2);

  invalidarGrafo(db, cidadeId);
  const g3 = obterGrafo(db, cidadeId);
  assert.notEqual(g1, g3);
});

test('POST /api/cidades/:id/rota respeita mão única e retorna 422 para ponto fora da malha', async () => {
  const db = abrirBanco(':memory:');
  const cidadeId = popularCidadeComMaoUnica(db);
  const servidor = criarApp(db).listen(0);
  const url = `http://localhost:${servidor.address().port}/api/cidades/${cidadeId}/rota`;

  try {
    // 2 -> 1 só pode ir via 2 -> 3 -> 1 (não existe aresta direta 2 -> 1)
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        de: { lat: -22.900, lon: -47.058 },
        para: { lat: -22.900, lon: -47.060 },
      }),
    });
    assert.equal(r.status, 200);
    const rota = await r.json();
    assert.equal(rota.pontos.length, 3);
    assert.equal(rota.segundos, 50);
    assert.equal(rota.metros, 500);
    assert.deepEqual(rota.pontos[1], { lat: -22.902, lon: -47.059 });

    // Ponto bem distante (> 500 m) da malha
    const fora = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        de: { lat: -22.900, lon: -47.060 },
        para: { lat: -23.100, lon: -47.060 },
      }),
    });
    assert.equal(fora.status, 422);
    assert.ok((await fora.json()).erro);
  } finally {
    servidor.close();
  }
});
