import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/db.js';
import { criarApp } from '../src/server.js';

test('histórico pagina 20 itens recentes, inclui canceladas e tempos de atendimento', async () => {
  const db = abrirBanco(':memory:');
  const cidadeId = Number(db.prepare('INSERT INTO cidade (nome, lat, lon) VALUES (?, 0, 0)')
    .run('Cidade histórico').lastInsertRowid);
  const outraCidadeId = Number(db.prepare('INSERT INTO cidade (nome, lat, lon) VALUES (?, 1, 1)')
    .run('Outra cidade histórico').lastInsertRowid);
  const baseId = Number(db.prepare('INSERT INTO base (cidade_id, nome, lat, lon) VALUES (?, ?, 0, 0)')
    .run(cidadeId, 'Base histórica').lastInsertRowid);
  const ambulanciaId = Number(db.prepare('INSERT INTO ambulancia (base_id) VALUES (?)').run(baseId).lastInsertRowid);
  const hospitalId = Number(db.prepare(
    'INSERT INTO hospital (cidade_id, nome, lat, lon, capacidade, ocupacao) VALUES (?, ?, 0, 0, 2, 1)',
  ).run(cidadeId, 'Hospital histórico').lastInsertRowid);
  const inserirOcorrencia = db.prepare(
    `INSERT INTO ocorrencia (cidade_id, lat, lon, urgencia, descricao, estado, criada_em)
     VALUES (?, 0, 0, 'alta', ?, ?, ?)`);
  let ultimaId;
  for (let i = 0; i < 21; i += 1) {
    const criada = new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString().slice(0, 19).replace('T', ' ');
    const estado = i === 20 ? 'cancelada' : 'concluida';
    ultimaId = Number(inserirOcorrencia.run(cidadeId, `Descrição ${i}`, estado, criada).lastInsertRowid);
  }
  db.prepare(
    'INSERT INTO atendimento (ocorrencia_id, ambulancia_id, hospital_id, seg_ida, seg_hospital) VALUES (?, ?, ?, ?, ?)',
  ).run(ultimaId, ambulanciaId, hospitalId, 900, 600);
  db.prepare(
    "INSERT INTO ocorrencia (cidade_id, lat, lon, urgencia, estado) VALUES (?, 0, 0, 'media', 'em_transporte')",
  ).run(cidadeId);
  db.prepare(
    "INSERT INTO ocorrencia (cidade_id, lat, lon, urgencia, estado) VALUES (?, 1, 1, 'baixa', 'concluida')",
  ).run(outraCidadeId);

  const servidor = criarApp(db).listen(0);
  try {
    const base = `http://localhost:${servidor.address().port}/api`;
    const primeira = await fetch(`${base}/cidades/${cidadeId}/historico`);
    assert.equal(primeira.status, 200);
    const pagina1 = await primeira.json();
    assert.equal(pagina1.total, 21);
    assert.equal(pagina1.itens.length, 20);
    assert.equal(pagina1.itens[0].id, ultimaId);
    assert.equal(pagina1.itens[0].estado, 'cancelada');
    assert.equal(pagina1.itens[0].hospital, 'Hospital histórico');
    assert.equal(pagina1.itens[0].ambulancia_id, ambulanciaId);
    assert.equal(pagina1.itens[0].seg_ida, 900);
    assert.equal(pagina1.itens[0].seg_hospital, 600);

    const pagina2 = await (await fetch(`${base}/cidades/${cidadeId}/historico?pagina=2`)).json();
    assert.equal(pagina2.total, 21);
    assert.equal(pagina2.itens.length, 1);
    assert.notEqual(pagina2.itens[0].id, ultimaId);

    const invalida = await fetch(`${base}/cidades/${cidadeId}/historico?pagina=0`);
    assert.equal(invalida.status, 400);
    const ausente = await fetch(`${base}/cidades/999/historico`);
    assert.equal(ausente.status, 404);
  } finally {
    await new Promise((resolve) => servidor.close(resolve));
    db.close();
  }
});
