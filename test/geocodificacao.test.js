import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { criarGeocodificador } from '../src/servicos/geocodificacao.js';
import { criarRotasGeocodificacao } from '../src/rotas/geocodificacao.js';

function criarRespostaJson(dados, ok = true, status = 200) {
  return { ok, status, json: async () => dados };
}

test('geocodificação consulta Nominatim com parâmetros, User-Agent e mapeia boundingbox', async () => {
  const chamadas = [];
  const geo = criarGeocodificador({
    fetchImpl: async (url, opcoes) => {
      chamadas.push({ url: new URL(url), headers: opcoes.headers });
      return criarRespostaJson([
        {
          display_name: 'Santa Rita, Paraíba, Brasil',
          lat: '-7.1139',
          lon: '-34.9781',
          boundingbox: ['-7.20', '-7.00', '-35.10', '-34.85'],
        },
        {
          display_name: 'Santa Rita, Maranhão, Brasil',
          lat: '-3.1436',
          lon: '-44.3247',
          boundingbox: ['-3.30', '-3.00', '-44.50', '-44.20'],
        },
      ]);
    },
    esperar: async () => {},
  });

  const resultado = await geo.buscar('Santa Rita');
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0].url.searchParams.get('q'), 'Santa Rita');
  assert.equal(chamadas[0].url.searchParams.get('format'), 'jsonv2');
  assert.equal(chamadas[0].url.searchParams.get('countrycodes'), 'br');
  assert.equal(chamadas[0].url.searchParams.get('limit'), '5');
  assert.ok(chamadas[0].headers['User-Agent']);

  assert.deepEqual(resultado, [
    { nome: 'Santa Rita, Paraíba, Brasil', lat: -7.1139, lon: -34.9781, sul: -7.2, oeste: -35.1, norte: -7.0, leste: -34.85 },
    { nome: 'Santa Rita, Maranhão, Brasil', lat: -3.1436, lon: -44.3247, sul: -3.3, oeste: -44.5, norte: -3.0, leste: -44.2 },
  ]);
});

test('geocodificação usa cache em memória e respeita limite de 1 req/s', async () => {
  let tempo = 0;
  let totalFetch = 0;
  const esperas = [];

  const geo = criarGeocodificador({
    agora: () => tempo,
    esperar: async (ms) => {
      esperas.push(ms);
      tempo += ms;
    },
    fetchImpl: async () => {
      totalFetch += 1;
      return criarRespostaJson([]);
    },
  });

  assert.deepEqual(await geo.buscar('Campinas'), []);
  assert.deepEqual(await geo.buscar('  campinas  '), []);
  assert.equal(totalFetch, 1);
  assert.deepEqual(esperas, []);

  tempo += 400;
  await geo.buscar('Curitiba');
  assert.equal(totalFetch, 2);
  assert.deepEqual(esperas, [600]);
});

test('geocodificação retorna 502 em falha externa', async () => {
  const geoErroHttp = criarGeocodificador({
    fetchImpl: async () => criarRespostaJson({}, false, 503),
    esperar: async () => {},
  });
  await assert.rejects(() => geoErroHttp.buscar('Recife'), (e) => e.status === 502);

  const geoErroRede = criarGeocodificador({
    fetchImpl: async () => { throw new Error('sem rede'); },
    esperar: async () => {},
  });
  await assert.rejects(() => geoErroRede.buscar('Recife'), (e) => e.status === 502);
});

test('rota GET /api/geocodificar valida q, devolve resultados e converte falha em 502', async () => {
  const geo = criarGeocodificador({
    fetchImpl: async (url) => {
      const q = new URL(url).searchParams.get('q');
      if (q === 'falha') return criarRespostaJson({}, false, 500);
      return criarRespostaJson([
        {
          display_name: 'Natal, Rio Grande do Norte, Brasil',
          lat: '-5.7945',
          lon: '-35.2110',
          boundingbox: ['-5.90', '-5.70', '-35.30', '-35.10'],
        },
      ]);
    },
    esperar: async () => {},
  });

  const app = express();
  app.use('/api', criarRotasGeocodificacao((q) => geo.buscar(q)));
  const servidor = app.listen(0);
  const base = `http://localhost:${servidor.address().port}`;

  try {
    const semQ = await fetch(`${base}/api/geocodificar`);
    assert.equal(semQ.status, 400);
    assert.ok((await semQ.json()).erro);

    const ok = await fetch(`${base}/api/geocodificar?q=Natal`);
    assert.equal(ok.status, 200);
    const lista = await ok.json();
    assert.equal(lista.length, 1);
    assert.equal(lista[0].nome, 'Natal, Rio Grande do Norte, Brasil');

    const falha = await fetch(`${base}/api/geocodificar?q=falha`);
    assert.equal(falha.status, 502);
    assert.ok((await falha.json()).erro);
  } finally {
    servidor.close();
  }
});
