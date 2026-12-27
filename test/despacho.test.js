import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/db.js';
import {
  avancarAtendimento,
  ambulanciaChegou,
  cancelarOcorrencia,
  despacharOcorrencia,
  sugerirAmbulancia,
} from '../src/servicos/despacho.js';

function preparar(db, { alvoLong = 0.02 } = {}) {
  const cidadeId = Number(db.prepare(
    'INSERT INTO cidade (nome, lat, lon) VALUES (?, ?, ?)',
  ).run('Cidade teste despacho', 0, 0).lastInsertRowid);
  const inserirNo = db.prepare('INSERT INTO no (id, cidade_id, lat, lon) VALUES (?, ?, ?, ?)');
  inserirNo.run(1, cidadeId, 0, 0);
  inserirNo.run(2, cidadeId, 0, 0.01);
  inserirNo.run(3, cidadeId, 0, 0.02);
  const inserirTrecho = db.prepare(
    'INSERT INTO trecho (cidade_id, de, para, metros, segundos) VALUES (?, ?, ?, ?, ?)',
  );
  inserirTrecho.run(cidadeId, 1, 3, 2000, 10);
  inserirTrecho.run(cidadeId, 2, 3, 1000, 100);
  inserirTrecho.run(cidadeId, 3, 1, 2000, 10);
  inserirTrecho.run(cidadeId, 1, 2, 1000, 10);
  inserirTrecho.run(cidadeId, 3, 2, 1000, 5);

  const inserirBase = db.prepare('INSERT INTO base (cidade_id, nome, lat, lon) VALUES (?, ?, ?, ?)');
  const perto = Number(inserirBase.run(cidadeId, 'Perto, lenta', 0, 0.01).lastInsertRowid);
  const longe = Number(inserirBase.run(cidadeId, 'Longe, rápida', 0, 0).lastInsertRowid);
  const inserirAmb = db.prepare('INSERT INTO ambulancia (base_id, lat, lon) VALUES (?, ?, ?)');
  inserirAmb.run(perto, 0, 0.01);
  inserirAmb.run(longe, 0, 0);
  const ocorrenciaId = Number(db.prepare(
    "INSERT INTO ocorrencia (cidade_id, lat, lon, urgencia, estado) VALUES (?, 0, ?, 'alta', 'registrada')",
  ).run(cidadeId, alvoLong).lastInsertRowid);
  return { cidadeId, ocorrenciaId };
}

test('sugere e despacha pela menor duração da rota, sem despachar duas vezes', () => {
  const db = abrirBanco(':memory:');
  try {
    const { ocorrenciaId } = preparar(db);
    const sugestao = sugerirAmbulancia(db, ocorrenciaId);
    assert.equal(sugestao.ambulancia_id, 2);
    assert.equal(sugestao.seg_ida, 10);

    const despacho = despacharOcorrencia(db, ocorrenciaId);
    assert.equal(despacho.estado, 'despachada');
    assert.equal(despacho.ambulancia_id, 2);
    assert.equal(db.prepare('SELECT estado FROM ocorrencia WHERE id = ?').get(ocorrenciaId).estado, 'despachada');
    assert.equal(db.prepare('SELECT estado FROM ambulancia WHERE id = 2').get().estado, 'atendendo');
    assert.equal(db.prepare('SELECT count(*) n FROM atendimento WHERE ocorrencia_id = ?').get(ocorrenciaId).n, 1);
    assert.throws(() => despacharOcorrencia(db, ocorrenciaId), { status: 409 });
    assert.equal(db.prepare('SELECT count(*) n FROM atendimento WHERE ocorrencia_id = ?').get(ocorrenciaId).n, 1);
  } finally {
    db.close();
  }
});

test('sem ambulância disponível, ocorrência fica pendente', () => {
  const db = abrirBanco(':memory:');
  try {
    const { ocorrenciaId } = preparar(db);
    db.prepare("UPDATE ambulancia SET estado = 'atendendo'").run();
    assert.deepEqual(despacharOcorrencia(db, ocorrenciaId), { estado: 'pendente' });
    assert.equal(db.prepare('SELECT estado FROM ocorrencia WHERE id = ?').get(ocorrenciaId).estado, 'pendente');
    assert.equal(db.prepare('SELECT count(*) n FROM atendimento').get().n, 0);
  } finally {
    db.close();
  }
});

test('sem rota, despacho retorna 422 e preserva registro e ambulâncias', () => {
  const db = abrirBanco(':memory:');
  try {
    const { ocorrenciaId } = preparar(db, { alvoLong: 1 });
    assert.throws(() => despacharOcorrencia(db, ocorrenciaId), { status: 422 });
    assert.equal(db.prepare('SELECT estado FROM ocorrencia WHERE id = ?').get(ocorrenciaId).estado, 'registrada');
    assert.equal(db.prepare("SELECT count(*) n FROM ambulancia WHERE estado = 'disponivel'").get().n, 2);
    assert.equal(db.prepare('SELECT count(*) n FROM atendimento').get().n, 0);
  } finally {
    db.close();
  }
});

test('despacho escolhe o hospital com vaga de menor rota e ignora lotado ou sem capacidade', () => {
  const db = abrirBanco(':memory:');
  try {
    const { cidadeId, ocorrenciaId } = preparar(db);
    const inserirHospital = db.prepare(
      'INSERT INTO hospital (cidade_id, nome, lat, lon, capacidade, ocupacao) VALUES (?, ?, ?, ?, ?, ?)',
    );
    inserirHospital.run(cidadeId, 'Mais perto, lotado', 0, 0.02, 1, 1);
    inserirHospital.run(cidadeId, 'Sem capacidade', 0, 0.02, null, 0);
    const elegivel = Number(inserirHospital.run(cidadeId, 'Novo com vaga', 0, 0.01, 1, 0).lastInsertRowid);
    inserirHospital.run(cidadeId, 'Elegível mais distante', 0, 0, 2, 0);

    const resultado = despacharOcorrencia(db, ocorrenciaId);
    assert.equal(resultado.hospital_id, elegivel);
    assert.equal(resultado.seg_hospital, 5);
    assert.equal(resultado.aviso, null);
    const atendimento = db.prepare('SELECT hospital_id, rota_hospital, seg_hospital FROM atendimento').get();
    assert.equal(atendimento.hospital_id, elegivel);
    assert.equal(JSON.parse(atendimento.rota_hospital).length, 2);
    assert.equal(atendimento.seg_hospital, 5);
    assert.equal(db.prepare('SELECT ocupacao FROM hospital WHERE id = ?').get(elegivel).ocupacao, 1);
  } finally {
    db.close();
  }
});

test('sem hospital elegível, despacho segue sem destino e inclui aviso', () => {
  const db = abrirBanco(':memory:');
  try {
    const { ocorrenciaId } = preparar(db);
    const resultado = despacharOcorrencia(db, ocorrenciaId);
    assert.equal(resultado.estado, 'despachada');
    assert.equal(resultado.hospital_id, null);
    assert.equal(resultado.rota_hospital, null);
    assert.match(resultado.aviso, /Nenhum hospital elegível/);
    const atendimento = db.prepare('SELECT hospital_id, rota_hospital FROM atendimento').get();
    assert.equal(atendimento.hospital_id, null);
    assert.equal(atendimento.rota_hospital, null);
  } finally {
    db.close();
  }
});

test('avança o atendimento até concluir e liberar a ambulância na base', () => {
  const db = abrirBanco(':memory:');
  try {
    const { cidadeId, ocorrenciaId } = preparar(db);
    db.prepare(
      'INSERT INTO hospital (cidade_id, nome, lat, lon, capacidade, ocupacao) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(cidadeId, 'Hospital de teste', 0, 0.02, 1, 0);
    const despacho = despacharOcorrencia(db, ocorrenciaId);

    const chegada = avancarAtendimento(db, despacho.atendimento_id);
    assert.equal(chegada.estado, 'no_local');
    assert.equal(db.prepare('SELECT lat, lon FROM ambulancia WHERE id = ?').get(despacho.ambulancia_id).lon, 0.02);

    const transporte = avancarAtendimento(db, despacho.atendimento_id);
    assert.equal(transporte.estado, 'em_transporte');
    assert.equal(transporte.hospital_id, despacho.hospital_id);
    assert.ok(transporte.rota.length);

    const concluido = avancarAtendimento(db, despacho.atendimento_id);
    assert.equal(concluido.estado, 'concluida');
    assert.ok(concluido.rota_retorno.length);
    assert.equal(db.prepare('SELECT estado FROM ambulancia WHERE id = ?').get(despacho.ambulancia_id).estado, 'retornando');
    assert.equal(ambulanciaChegou(db, despacho.ambulancia_id).estado, 'disponivel');
    assert.equal(db.prepare('SELECT lat, lon FROM ambulancia WHERE id = ?').get(despacho.ambulancia_id).lon, 0);
    assert.throws(() => avancarAtendimento(db, despacho.atendimento_id), { status: 409 });
  } finally {
    db.close();
  }
});

test('avanço para transporte sem hospital elegível retorna 409 e mantém no_local', () => {
  const db = abrirBanco(':memory:');
  try {
    const { ocorrenciaId } = preparar(db);
    const despacho = despacharOcorrencia(db, ocorrenciaId);
    avancarAtendimento(db, despacho.atendimento_id);
    assert.throws(() => avancarAtendimento(db, despacho.atendimento_id), { status: 409 });
    assert.equal(db.prepare('SELECT estado FROM ocorrencia WHERE id = ?').get(ocorrenciaId).estado, 'no_local');
  } finally {
    db.close();
  }
});

test('reserva a última vaga uma vez; segundo despacho continua sem hospital', () => {
  const db = abrirBanco(':memory:');
  try {
    const { cidadeId, ocorrenciaId } = preparar(db);
    const hospitalId = Number(db.prepare(
      'INSERT INTO hospital (cidade_id, nome, lat, lon, capacidade, ocupacao) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(cidadeId, 'Uma vaga', 0, 0.02, 1, 0).lastInsertRowid);
    const segundaOcorrencia = Number(db.prepare(
      "INSERT INTO ocorrencia (cidade_id, lat, lon, urgencia, estado) VALUES (?, 0, 0.02, 'media', 'registrada')",
    ).run(cidadeId).lastInsertRowid);

    const primeiro = despacharOcorrencia(db, ocorrenciaId);
    const segundo = despacharOcorrencia(db, segundaOcorrencia);
    assert.equal(primeiro.hospital_id, hospitalId);
    assert.equal(segundo.hospital_id, null);
    assert.equal(db.prepare('SELECT ocupacao FROM hospital WHERE id = ?').get(hospitalId).ocupacao, 1);
  } finally {
    db.close();
  }
});

test('ao avançar sem hospital atribuído, tenta reservar uma vaga nova', () => {
  const db = abrirBanco(':memory:');
  try {
    const { cidadeId, ocorrenciaId } = preparar(db);
    const despacho = despacharOcorrencia(db, ocorrenciaId);
    assert.equal(despacho.hospital_id, null);
    avancarAtendimento(db, despacho.atendimento_id);
    const hospitalId = Number(db.prepare(
      'INSERT INTO hospital (cidade_id, nome, lat, lon, capacidade, ocupacao) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(cidadeId, 'Vaga liberada depois', 0, 0.02, 2, 1).lastInsertRowid);

    const transporte = avancarAtendimento(db, despacho.atendimento_id);
    assert.equal(transporte.estado, 'em_transporte');
    assert.equal(transporte.hospital_id, hospitalId);
    assert.equal(db.prepare('SELECT ocupacao FROM hospital WHERE id = ?').get(hospitalId).ocupacao, 2);
  } finally {
    db.close();
  }
});

test('cancelamento devolve a vaga e faz ambulância retornar à base', () => {
  const db = abrirBanco(':memory:');
  try {
    const { cidadeId, ocorrenciaId } = preparar(db);
    const hospitalId = Number(db.prepare(
      'INSERT INTO hospital (cidade_id, nome, lat, lon, capacidade, ocupacao) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(cidadeId, 'Hospital para cancelar', 0, 0.02, 1, 0).lastInsertRowid);
    const despacho = despacharOcorrencia(db, ocorrenciaId);
    assert.equal(despacho.hospital_id, hospitalId);

    const cancelada = cancelarOcorrencia(db, ocorrenciaId);
    assert.equal(cancelada.estado, 'cancelada');
    assert.ok(cancelada.rota_retorno.length);
    assert.equal(db.prepare('SELECT ocupacao FROM hospital WHERE id = ?').get(hospitalId).ocupacao, 0);
    assert.equal(db.prepare('SELECT estado FROM ambulancia WHERE id = ?').get(despacho.ambulancia_id).estado, 'retornando');
    assert.equal(ambulanciaChegou(db, despacho.ambulancia_id).estado, 'disponivel');
    assert.throws(() => cancelarOcorrencia(db, ocorrenciaId), { status: 409 });
    assert.equal(db.prepare('SELECT ocupacao FROM hospital WHERE id = ?').get(hospitalId).ocupacao, 0);
  } finally {
    db.close();
  }
});
