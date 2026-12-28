import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/db.js';
import { criarApp } from '../src/server.js';

async function requisitar(base, caminho, opcoes) {
  const resposta = await fetch(`${base}${caminho}`, opcoes);
  const dados = resposta.status === 204 ? null : await resposta.json();
  assert.ok(resposta.ok, `${opcoes?.method || 'GET'} ${caminho}: ${dados?.erro || resposta.status}`);
  return dados;
}

function prepararGrafo(db, cidadeId, deslocamento) {
  const inserirNo = db.prepare('INSERT INTO no (id, cidade_id, lat, lon) VALUES (?, ?, ?, ?)');
  inserirNo.run(1, cidadeId, 0 + deslocamento, 0);
  inserirNo.run(2, cidadeId, 0 + deslocamento, 0.01);
  inserirNo.run(3, cidadeId, 0 + deslocamento, 0.02);
  const inserirTrecho = db.prepare(
    'INSERT INTO trecho (cidade_id, de, para, metros, segundos) VALUES (?, ?, ?, ?, ?)',
  );
  for (const [de, para] of [[1, 2], [2, 1], [2, 3], [3, 2]]) {
    inserirTrecho.run(cidadeId, de, para, 1000, 60);
  }
}

async function executarFluxo(base, nome, indice) {
  const deslocamento = indice;
  const cidade = await requisitar(base, '/cidades', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nome, lat: deslocamento, lon: 0 }),
  });
  return { cidade, deslocamento };
}

test('fluxo completo em duas cidades mantém todas as listagens isoladas', async () => {
  const db = abrirBanco(':memory:');
  const servidor = criarApp(db).listen(0);
  const base = `http://localhost:${servidor.address().port}/api`;
  try {
    const primeira = await executarFluxo(base, 'Cidade Alfa', 0);
    const segunda = await executarFluxo(base, 'Cidade Beta', 1);
    prepararGrafo(db, primeira.cidade.id, primeira.deslocamento);
    prepararGrafo(db, segunda.cidade.id, segunda.deslocamento);

    const resultados = [];
    for (const { cidade, deslocamento } of [primeira, segunda]) {
      const cidadeId = cidade.id;
      const baseCriada = await requisitar(base, `/cidades/${cidadeId}/bases`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: `Base ${cidade.nome}`, lat: deslocamento, lon: 0 }),
      });
      const ambulancia = await requisitar(base, `/bases/${baseCriada.id}/ambulancias`, { method: 'POST' });
      const hospital = await requisitar(base, `/cidades/${cidadeId}/hospitais`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: `Hospital ${cidade.nome}`, lat: deslocamento, lon: 0.02, capacidade: 2 }),
      });
      const ocorrencia = await requisitar(base, `/cidades/${cidadeId}/ocorrencias`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat: deslocamento, lon: 0.01, urgencia: 'alta', descricao: `Caso ${cidade.nome}` }),
      });
      const despacho = await requisitar(base, `/ocorrencias/${ocorrencia.id}/despachar`, { method: 'POST' });
      assert.equal(despacho.estado, 'despachada');
      assert.equal(despacho.ambulancia_id, ambulancia.id);
      assert.equal(despacho.hospital_id, hospital.id);
      const ativos = await requisitar(base, `/cidades/${cidadeId}/atendimentos?ativos=1`);
      assert.equal(ativos.length, 1);
      assert.equal(ativos[0].cidade_id, cidadeId);
      assert.equal(ativos[0].atendimento_id, despacho.atendimento_id);
      for (const estado of ['no_local', 'em_transporte', 'concluida']) {
        const avancado = await requisitar(base, `/atendimentos/${despacho.atendimento_id}/avancar`, { method: 'POST' });
        assert.equal(avancado.estado, estado);
      }
      const chegada = await requisitar(base, `/ambulancias/${ambulancia.id}/chegou`, { method: 'POST' });
      assert.equal(chegada.estado, 'disponivel');
      resultados.push({ cidadeId, baseId: baseCriada.id, hospitalId: hospital.id,
        ambulanciaId: ambulancia.id, ocorrenciaId: ocorrencia.id });
    }

    for (const atual of resultados) {
      const outro = resultados.find((item) => item.cidadeId !== atual.cidadeId);
      const bases = await requisitar(base, `/cidades/${atual.cidadeId}/bases`);
      const hospitais = await requisitar(base, `/cidades/${atual.cidadeId}/hospitais`);
      const ambulancias = await requisitar(base, `/cidades/${atual.cidadeId}/ambulancias`);
      const ocorrencias = await requisitar(base, `/cidades/${atual.cidadeId}/ocorrencias`);
      assert.deepEqual(bases.map((item) => item.id), [atual.baseId]);
      assert.deepEqual(hospitais.map((item) => item.id), [atual.hospitalId]);
      assert.deepEqual(ambulancias.map((item) => item.id), [atual.ambulanciaId]);
      assert.deepEqual(ocorrencias.map((item) => item.id), [atual.ocorrenciaId]);
      assert.ok(!bases.some((item) => item.id === outro.baseId));
      assert.ok(!hospitais.some((item) => item.id === outro.hospitalId));
      assert.ok(!ambulancias.some((item) => item.id === outro.ambulanciaId));
      assert.ok(!ocorrencias.some((item) => item.id === outro.ocorrenciaId));
    }
  } finally {
    await new Promise((resolve) => servidor.close(resolve));
    db.close();
  }
});
