import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/db.js';
import { criarApp } from '../src/server.js';

test('ambulâncias nascem na base e base/cidade inexistentes retornam 404', async () => {
  const db = abrirBanco(':memory:');
  const { lastInsertRowid: cidadeId } = db.prepare(
    'INSERT INTO cidade (nome, lat, lon) VALUES (?, ?, ?)',
  ).run('Campinas', -22.9056, -47.0608);
  const { lastInsertRowid: baseId } = db.prepare(
    'INSERT INTO base (cidade_id, nome, lat, lon) VALUES (?, ?, ?, ?)',
  ).run(cidadeId, 'Base Norte', -22.89, -47.05);

  const servidor = criarApp(db).listen(0);
  const baseUrl = `http://localhost:${servidor.address().port}`;

  try {
    const base404 = await fetch(`${baseUrl}/api/bases/999/ambulancias`, { method: 'POST' });
    assert.equal(base404.status, 404);
    assert.ok((await base404.json()).erro);

    const cidade404 = await fetch(`${baseUrl}/api/cidades/999/ambulancias`);
    assert.equal(cidade404.status, 404);
    assert.ok((await cidade404.json()).erro);

    const criada = await fetch(`${baseUrl}/api/bases/${baseId}/ambulancias`, { method: 'POST' });
    assert.equal(criada.status, 201);
    const amb = await criada.json();
    assert.equal(amb.base_id, Number(baseId));
    assert.equal(amb.estado, 'disponivel');
    assert.equal(amb.lat, -22.89);
    assert.equal(amb.lon, -47.05);
    assert.equal(amb.base_nome, 'Base Norte');

    const lista = await fetch(`${baseUrl}/api/cidades/${cidadeId}/ambulancias`);
    assert.equal(lista.status, 200);
    const ambulancias = await lista.json();
    assert.equal(ambulancias.length, 1);
    assert.equal(ambulancias[0].id, amb.id);
  } finally {
    servidor.close();
  }
});
