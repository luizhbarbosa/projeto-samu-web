import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import express from 'express';
import { abrirBanco } from '../src/db.js';
import { converterOsm } from '../src/grafo/importar.js';
import { haversine } from '../src/grafo/geo.js';
import { limitarBbox, criarClienteOverpass } from '../src/servicos/overpass.js';
import { criarRotasCidades } from '../src/rotas/cidades.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/osm.json', import.meta.url), 'utf8'));

test('converterOsm calcula contagens, sentidos e velocidades corretamente', () => {
  const { nos, trechos, hospitais } = converterOsm(fixture);

  assert.equal(nos.length, 5);
  assert.equal(trechos.length, 5);
  assert.equal(hospitais.length, 2);

  const pares = trechos.map((t) => `${t.de}->${t.para}`).sort();
  assert.deepEqual(pares, ['1->2', '2->1', '2->3', '4->3', '4->5']);

  const avUnica = trechos.find((t) => t.de === 2 && t.para === 3);
  const esperadoSeg = haversine({ lat: -22.901, lon: -47.06 }, { lat: -22.901, lon: -47.059 }) / (60 / 3.6);
  assert.ok(Math.abs(avUnica.segundos - esperadoSeg) < 1e-6);

  const linkInverso = trechos.find((t) => t.de === 4 && t.para === 3);
  const esperadoLink = haversine({ lat: -22.901, lon: -47.059 }, { lat: -22.902, lon: -47.059 }) / (45 / 3.6);
  assert.ok(Math.abs(linkInverso.segundos - esperadoLink) < 1e-6);

  assert.deepEqual(hospitais.map((h) => h.osm_id).sort(), ['node/200', 'way/201']);
});

test('limitarBbox restringe cidades grandes a 15x15 km em torno do centro', () => {
  const bbox = limitarBbox({ lat: -22.9, lon: -47.06, sul: -25, oeste: -49, norte: -20, leste: -45 });
  const altura = haversine({ lat: bbox.sul, lon: -47.06 }, { lat: bbox.norte, lon: -47.06 });
  const largura = haversine({ lat: -22.9, lon: bbox.oeste }, { lat: -22.9, lon: bbox.leste });
  assert.ok(altura <= 15100 && altura >= 14900);
  assert.ok(largura <= 15100 && largura >= 14900);
});

test('POST /api/cidades/:id/importar grava em transação, não duplica nem apaga manuais e retorna 502 em falha', async () => {
  const db = abrirBanco(':memory:');
  const { lastInsertRowid: cidadeId } = db.prepare(
    'INSERT INTO cidade (nome, lat, lon) VALUES (?, ?, ?)',
  ).run('Campinas', -22.901, -47.059);
  db.prepare(
    'INSERT INTO hospital (cidade_id, nome, lat, lon, capacidade, ocupacao) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(cidadeId, 'Hospital Manual', -22.905, -47.055, 20, 5);

  const clienteOk = criarClienteOverpass({
    fetchImpl: async () => ({ ok: true, json: async () => fixture }),
  });
  const clienteErro = criarClienteOverpass({
    fetchImpl: async () => ({ ok: false, status: 504 }),
  });

  const appErro = express();
  appErro.use('/api', criarRotasCidades(db, clienteErro));
  const srvErro = appErro.listen(0);
  try {
    const r = await fetch(`http://localhost:${srvErro.address().port}/api/cidades/${cidadeId}/importar`, { method: 'POST' });
    assert.equal(r.status, 502);
    assert.ok((await r.json()).erro);
    assert.equal(db.prepare('SELECT count(*) n FROM no WHERE cidade_id = ?').get(cidadeId).n, 0);
    assert.equal(db.prepare('SELECT count(*) n FROM trecho WHERE cidade_id = ?').get(cidadeId).n, 0);
    assert.equal(db.prepare('SELECT count(*) n FROM hospital WHERE cidade_id = ?').get(cidadeId).n, 1);
  } finally {
    srvErro.close();
  }

  const appOk = express();
  appOk.use('/api', criarRotasCidades(db, clienteOk));
  const srvOk = appOk.listen(0);
  try {
    const url = `http://localhost:${srvOk.address().port}/api/cidades/${cidadeId}/importar`;
    const r1 = await fetch(url, { method: 'POST' });
    assert.equal(r1.status, 200);
    assert.deepEqual(await r1.json(), { nos: 5, trechos: 5, hospitais: 2 });

    // Reimportar não duplica nem apaga hospital manual
    const r2 = await fetch(url, { method: 'POST' });
    assert.equal(r2.status, 200);
    assert.deepEqual(await r2.json(), { nos: 5, trechos: 5, hospitais: 2 });

    assert.equal(db.prepare('SELECT count(*) n FROM no WHERE cidade_id = ?').get(cidadeId).n, 5);
    assert.equal(db.prepare('SELECT count(*) n FROM trecho WHERE cidade_id = ?').get(cidadeId).n, 5);
    assert.equal(db.prepare('SELECT count(*) n FROM hospital WHERE cidade_id = ?').get(cidadeId).n, 3);

    const importados = db.prepare('SELECT capacidade, osm_id FROM hospital WHERE cidade_id = ? AND osm_id IS NOT NULL').all(cidadeId);
    assert.equal(importados.length, 2);
    assert.ok(importados.every((h) => h.capacidade === null));
  } finally {
    srvOk.close();
  }
});
