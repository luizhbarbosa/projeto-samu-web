import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/db.js';
import { criarApp } from '../src/server.js';

test('bases e hospitais: cadastro, listagem e validação de capacidade/ocupação', async () => {
  const db = abrirBanco(':memory:');
  const { lastInsertRowid: cidadeId } = db.prepare(
    'INSERT INTO cidade (nome, lat, lon) VALUES (?, ?, ?)',
  ).run('Campinas', -22.9056, -47.0608);

  const servidor = criarApp(db).listen(0);
  const base = `http://localhost:${servidor.address().port}`;

  try {
    const semCidade = await fetch(`${base}/api/cidades/999/bases`);
    assert.equal(semCidade.status, 404);

    const postBase = await fetch(`${base}/api/cidades/${cidadeId}/bases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: 'Base Central', lat: -22.9, lon: -47.06 }),
    });
    assert.equal(postBase.status, 201);
    const baseCriada = await postBase.json();
    assert.equal(baseCriada.nome, 'Base Central');

    const getBases = await fetch(`${base}/api/cidades/${cidadeId}/bases`);
    assert.equal((await getBases.json()).length, 1);

    const negCap = await fetch(`${base}/api/cidades/${cidadeId}/hospitais`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: 'H1', lat: -22.91, lon: -47.05, capacidade: -1, ocupacao: 0 }),
    });
    assert.equal(negCap.status, 400);

    const negOcup = await fetch(`${base}/api/cidades/${cidadeId}/hospitais`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: 'H1', lat: -22.91, lon: -47.05, capacidade: 10, ocupacao: -2 }),
    });
    assert.equal(negOcup.status, 400);

    const acimaCap = await fetch(`${base}/api/cidades/${cidadeId}/hospitais`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: 'H1', lat: -22.91, lon: -47.05, capacidade: 5, ocupacao: 6 }),
    });
    assert.equal(acimaCap.status, 400);

    const postHosp = await fetch(`${base}/api/cidades/${cidadeId}/hospitais`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: 'Hospital Geral', lat: -22.91, lon: -47.05, capacidade: 10, ocupacao: 4 }),
    });
    assert.equal(postHosp.status, 201);
    const hosp = await postHosp.json();
    assert.equal(hosp.capacidade, 10);
    assert.equal(hosp.ocupacao, 4);

    const patchInvalido = await fetch(`${base}/api/hospitais/${hosp.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ocupacao: 11 }),
    });
    assert.equal(patchInvalido.status, 400);

    const patchNegativo = await fetch(`${base}/api/hospitais/${hosp.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ capacidade: -3 }),
    });
    assert.equal(patchNegativo.status, 400);

    const patchOk = await fetch(`${base}/api/hospitais/${hosp.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ capacidade: 12, ocupacao: 7 }),
    });
    assert.equal(patchOk.status, 200);
    const atualizado = await patchOk.json();
    assert.equal(atualizado.capacidade, 12);
    assert.equal(atualizado.ocupacao, 7);

    const getHosp = await fetch(`${base}/api/cidades/${cidadeId}/hospitais`);
    const lista = await getHosp.json();
    assert.equal(lista.length, 1);
    assert.equal(lista[0].ocupacao, 7);

    const liberar = await fetch(`${base}/api/hospitais/${hosp.id}/liberar`, { method: 'POST' });
    assert.equal(liberar.status, 200);
    assert.equal((await liberar.json()).ocupacao, 6);

    await fetch(`${base}/api/hospitais/${hosp.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ocupacao: 0 }),
    });
    const liberarZero = await fetch(`${base}/api/hospitais/${hosp.id}/liberar`, { method: 'POST' });
    assert.equal(liberarZero.status, 409);
    assert.ok((await liberarZero.json()).erro);

    const patch404 = await fetch(`${base}/api/hospitais/999`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ocupacao: 0 }),
    });
    assert.equal(patch404.status, 404);
  } finally {
    servidor.close();
  }
});
