import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/db.js';
import { criarApp } from '../src/server.js';
import { calcularRota } from '../src/servicos/roteamento.js';

function preparar(db) {
  const cidadeId = Number(db.prepare(
    'INSERT INTO cidade (nome, lat, lon) VALUES (?, ?, ?)',
  ).run('Cidade vias', 0, 0).lastInsertRowid);
  const inserirNo = db.prepare('INSERT INTO no (id, cidade_id, lat, lon) VALUES (?, ?, ?, ?)');
  inserirNo.run(1, cidadeId, 0, 0);
  inserirNo.run(2, cidadeId, 0, 0.001);
  inserirNo.run(3, cidadeId, 0.001, 0.001);
  const inserirTrecho = db.prepare(
    'INSERT INTO trecho (cidade_id, de, para, metros, segundos, nome) VALUES (?, ?, ?, ?, ?, ?)',
  );
  inserirTrecho.run(cidadeId, 1, 2, 100, 10, 'Direta');
  inserirTrecho.run(cidadeId, 2, 1, 100, 10, 'Direta');
  inserirTrecho.run(cidadeId, 1, 3, 150, 10, 'Alternativa');
  inserirTrecho.run(cidadeId, 3, 2, 150, 10, 'Alternativa');
  inserirTrecho.run(cidadeId, 2, 3, 150, 10, 'Alternativa');
  inserirTrecho.run(cidadeId, 3, 1, 150, 10, 'Alternativa');
  return cidadeId;
}

test('encontra trecho perto do ponto, altera os dois sentidos e invalida a rota em cache', async () => {
  const db = abrirBanco(':memory:');
  const cidadeId = preparar(db);
  const servidor = criarApp(db).listen(0);
  const base = `http://localhost:${servidor.address().port}/api`;
  try {
    const rotaInicial = calcularRota(db, cidadeId, { lat: 0, lon: 0 }, { lat: 0, lon: 0.001 });
    assert.equal(rotaInicial.segundos, 10);

    const busca = await fetch(`${base}/cidades/${cidadeId}/trechos?lat=0.00005&lon=0.0005`);
    assert.equal(busca.status, 200);
    const trecho = await busca.json();
    assert.equal(trecho.nome, 'Direta');
    assert.equal(trecho.estado, 'livre');

    const patch = await fetch(`${base}/trechos/${trecho.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado: 'bloqueado' }),
    });
    assert.equal(patch.status, 200);
    assert.deepEqual(await patch.json(), { id: trecho.id, estado: 'bloqueado' });
    assert.equal(db.prepare(
      'SELECT count(*) n FROM trecho WHERE cidade_id = ? AND estado = \'bloqueado\'',
    ).get(cidadeId).n, 2);

    const rotaAtualizada = calcularRota(db, cidadeId, { lat: 0, lon: 0 }, { lat: 0, lon: 0.001 });
    assert.equal(rotaAtualizada.segundos, 20);
    assert.equal(rotaAtualizada.pontos.length, 3);

    const alterados = await fetch(`${base}/cidades/${cidadeId}/trechos?estado=alterados`);
    assert.equal(alterados.status, 200);
    const lista = await alterados.json();
    assert.equal(lista.length, 1);
    assert.equal(lista[0].estado, 'bloqueado');
  } finally {
    await new Promise((resolve) => servidor.close(resolve));
    db.close();
  }
});

test('valida filtros, coordenadas e estados de trecho', async () => {
  const db = abrirBanco(':memory:');
  const cidadeId = preparar(db);
  const servidor = criarApp(db).listen(0);
  const base = `http://localhost:${servidor.address().port}/api`;
  try {
    const longe = await fetch(`${base}/cidades/${cidadeId}/trechos?lat=0.01&lon=0.01`);
    assert.equal(longe.status, 404);
    const coordenadaInvalida = await fetch(`${base}/cidades/${cidadeId}/trechos?lat=&lon=0`);
    assert.equal(coordenadaInvalida.status, 400);
    const filtroInvalido = await fetch(`${base}/cidades/${cidadeId}/trechos?estado=livre`);
    assert.equal(filtroInvalido.status, 400);
    const estadoInvalido = await fetch(`${base}/trechos/1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado: 'fechada' }),
    });
    assert.equal(estadoInvalido.status, 400);
    const inexistente = await fetch(`${base}/trechos/999`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado: 'livre' }),
    });
    assert.equal(inexistente.status, 404);
  } finally {
    await new Promise((resolve) => servidor.close(resolve));
    db.close();
  }
});
