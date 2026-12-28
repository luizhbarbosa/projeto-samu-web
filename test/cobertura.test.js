import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/db.js';
import { cobertura } from '../src/grafo/cobertura.js';
import { criarGrafo } from '../src/grafo/grafo.js';
import { criarApp } from '../src/server.js';

function montarGrafo() {
  const nos = [1, 2, 3, 4, 5].map((id) => ({ id, lat: 0, lon: id / 1000 }));
  const trechos = [
    { de: 1, para: 2, metros: 100, segundos: 20 },
    { de: 2, para: 3, metros: 100, segundos: 70 },
    { de: 4, para: 3, metros: 100, segundos: 400 },
  ];
  return { nos, trechos, grafo: criarGrafo(nos, trechos) };
}

test('Dijkstra invertido mede tempo até o hospital, respeita sentido e separa ilha e nós distantes', () => {
  const { grafo } = montarGrafo();
  assert.deepEqual(cobertura(grafo, [3], 60), {
    semAcesso: [5],
    acimaDoLimite: [1, 2, 4],
    total: 5,
  });
  assert.deepEqual(cobertura(grafo, [], 900), {
    semAcesso: [1, 2, 3, 4, 5],
    acimaDoLimite: [],
    total: 5,
  });
});

test('GET cobertura usa hospitais com vaga e devolve os pontos e total', async () => {
  const db = abrirBanco(':memory:');
  const cidadeId = Number(db.prepare('INSERT INTO cidade (nome, lat, lon) VALUES (?, 0, 0)')
    .run('Cidade cobertura').lastInsertRowid);
  const { nos, trechos } = montarGrafo();
  const inserirNo = db.prepare('INSERT INTO no (id, cidade_id, lat, lon) VALUES (?, ?, ?, ?)');
  for (const no of nos) inserirNo.run(no.id, cidadeId, no.lat, no.lon);
  const inserirTrecho = db.prepare('INSERT INTO trecho (cidade_id, de, para, metros, segundos) VALUES (?, ?, ?, ?, ?)');
  for (const trecho of trechos) inserirTrecho.run(cidadeId, trecho.de, trecho.para, trecho.metros, trecho.segundos);
  const hospitalId = Number(db.prepare(
    'INSERT INTO hospital (cidade_id, nome, lat, lon, capacidade, ocupacao) VALUES (?, ?, 0, 0.003, 1, 0)',
  ).run(cidadeId, 'Hospital acessível').lastInsertRowid);
  db.prepare('INSERT INTO hospital (cidade_id, nome, lat, lon, capacidade, ocupacao) VALUES (?, ?, 0, 0.003, 1, 1)')
    .run(cidadeId, 'Hospital lotado');
  const servidor = criarApp(db).listen(0);
  try {
    const base = `http://localhost:${servidor.address().port}/api`;
    const resposta = await fetch(`${base}/cidades/${cidadeId}/cobertura?limite=60`);
    assert.equal(resposta.status, 200);
    const dados = await resposta.json();
    assert.equal(dados.total, 5);
    assert.deepEqual(dados.semAcesso, [{ lat: 0, lon: 0.005 }]);
    assert.deepEqual(dados.acimaDoLimite.map((ponto) => ponto.lon), [0.001, 0.002, 0.004]);

    db.prepare('UPDATE hospital SET ocupacao = capacidade WHERE id = ?').run(hospitalId);
    const semHospital = await (await fetch(`${base}/cidades/${cidadeId}/cobertura`)).json();
    assert.equal(semHospital.semAcesso.length, 5);
    assert.equal(semHospital.total, 5);

    const invalido = await fetch(`${base}/cidades/${cidadeId}/cobertura?limite=-1`);
    assert.equal(invalido.status, 400);
  } finally {
    await new Promise((resolve) => servidor.close(resolve));
    db.close();
  }
});
