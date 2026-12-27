import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrirBanco } from '../src/db.js';
import { criarApp } from '../src/server.js';

test('GET e POST /api/cidades salvam, validam e rejeitam duplicada com 409', async () => {
  const db = abrirBanco(':memory:');
  const servidor = criarApp(db).listen(0);
  const base = `http://localhost:${servidor.address().port}`;

  try {
    const inicial = await fetch(`${base}/api/cidades`);
    assert.equal(inicial.status, 200);
    assert.deepEqual(await inicial.json(), []);

    const invalida = await fetch(`${base}/api/cidades`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: '', lat: -22.9, lon: -47.06 }),
    });
    assert.equal(invalida.status, 400);
    assert.ok((await invalida.json()).erro);

    const payload = {
      nome: 'Campinas, São Paulo, Brasil',
      lat: -22.9056,
      lon: -47.0608,
      sul: -23.05,
      oeste: -47.2,
      norte: -22.75,
      leste: -46.9,
    };
    const criada = await fetch(`${base}/api/cidades`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(criada.status, 201);
    const cidade = await criada.json();
    assert.ok(cidade.id);
    assert.equal(cidade.nome, payload.nome);

    const duplicada = await fetch(`${base}/api/cidades`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(duplicada.status, 409);
    assert.ok((await duplicada.json()).erro);

    const listagem = await fetch(`${base}/api/cidades`);
    const cidades = await listagem.json();
    assert.equal(cidades.length, 1);
    assert.equal(cidades[0].id, cidade.id);
  } finally {
    servidor.close();
  }
});

test('cidade persiste ao reabrir o banco definido por SAMU_DB', () => {
  const dir = mkdtempSync(join(tmpdir(), 'samu-t04-'));
  const caminho = join(dir, 'teste.db');
  const anterior = process.env.SAMU_DB;
  process.env.SAMU_DB = caminho;

  try {
    const db1 = abrirBanco();
    db1.prepare(
      'INSERT INTO cidade (nome, lat, lon, sul, oeste, norte, leste) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run('Curitiba, Paraná, Brasil', -25.4284, -49.2733, -25.6, -49.4, -25.3, -49.1);
    db1.close();

    const db2 = abrirBanco();
    const linhas = db2.prepare('SELECT nome FROM cidade').all();
    db2.close();
    assert.deepEqual(linhas.map((l) => l.nome), ['Curitiba, Paraná, Brasil']);
  } finally {
    if (anterior === undefined) delete process.env.SAMU_DB;
    else process.env.SAMU_DB = anterior;
    rmSync(dir, { recursive: true, force: true });
  }
});
