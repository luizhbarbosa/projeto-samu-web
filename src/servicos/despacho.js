import { calcularRota } from './roteamento.js';

function erro(status, mensagem) {
  const falha = new Error(mensagem);
  falha.status = status;
  return falha;
}

function obterOcorrencia(db, ocorrenciaId) {
  const id = Number(ocorrenciaId);
  if (!Number.isInteger(id) || id <= 0) throw erro(400, 'ID de ocorrência inválido.');
  const ocorrencia = db.prepare(
    'SELECT id, cidade_id, lat, lon, urgencia, descricao, estado FROM ocorrencia WHERE id = ?',
  ).get(id);
  if (!ocorrencia) throw erro(404, 'Ocorrência não encontrada.');
  return ocorrencia;
}

function ambulanciasDisponiveis(db, cidadeId) {
  return db.prepare(
    `SELECT a.id, a.base_id, COALESCE(a.lat, b.lat) AS lat, COALESCE(a.lon, b.lon) AS lon
     FROM ambulancia a JOIN base b ON b.id = a.base_id
     WHERE b.cidade_id = ? AND a.estado = 'disponivel'
     ORDER BY a.id`,
  ).all(cidadeId);
}

function avaliarCandidatos(db, ocorrencia, ambulancias) {
  const candidatos = [];
  let erroRota = null;
  for (const ambulancia of ambulancias) {
    try {
      const rota = calcularRota(
        db,
        ocorrencia.cidade_id,
        { lat: ambulancia.lat, lon: ambulancia.lon },
        { lat: ocorrencia.lat, lon: ocorrencia.lon },
      );
      candidatos.push({ ambulancia, rota });
    } catch (falha) {
      if (falha?.status !== 422) throw falha;
      erroRota = falha;
    }
  }
  candidatos.sort((a, b) => a.rota.segundos - b.rota.segundos || a.ambulancia.id - b.ambulancia.id);
  if (candidatos.length) return candidatos[0];
  if (ambulancias.length && erroRota) throw erroRota;
  return null;
}

function escolherHospital(db, ocorrencia) {
  const hospitais = db.prepare(
    `SELECT id, nome, lat, lon FROM hospital
     WHERE cidade_id = ? AND capacidade IS NOT NULL AND ocupacao < capacidade
     ORDER BY id`,
  ).all(ocorrencia.cidade_id);
  const candidatos = [];
  for (const hospital of hospitais) {
    try {
      const rota = calcularRota(
        db,
        ocorrencia.cidade_id,
        { lat: ocorrencia.lat, lon: ocorrencia.lon },
        { lat: hospital.lat, lon: hospital.lon },
      );
      candidatos.push({ hospital, rota });
    } catch (falha) {
      if (falha?.status !== 422) throw falha;
    }
  }
  candidatos.sort((a, b) => a.rota.segundos - b.rota.segundos || a.hospital.id - b.hospital.id);
  return candidatos[0] ?? null;
}

export function sugerirAmbulancia(db, ocorrenciaId) {
  const ocorrencia = obterOcorrencia(db, ocorrenciaId);
  const candidato = avaliarCandidatos(
    db,
    ocorrencia,
    ambulanciasDisponiveis(db, ocorrencia.cidade_id),
  );
  if (!candidato) return null;
  return {
    ambulancia_id: candidato.ambulancia.id,
    base_id: candidato.ambulancia.base_id,
    rota_ida: candidato.rota.pontos,
    seg_ida: candidato.rota.segundos,
    metros: candidato.rota.metros,
  };
}

export function despacharOcorrencia(db, ocorrenciaId) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const ocorrencia = obterOcorrencia(db, ocorrenciaId);
    if (!['registrada', 'pendente'].includes(ocorrencia.estado)) {
      throw erro(409, 'Ocorrência não está aguardando despacho.');
    }
    const ambulancias = ambulanciasDisponiveis(db, ocorrencia.cidade_id);
    if (!ambulancias.length) {
      db.prepare("UPDATE ocorrencia SET estado = 'pendente' WHERE id = ?").run(ocorrencia.id);
      db.exec('COMMIT');
      return { estado: 'pendente' };
    }

    const candidato = avaliarCandidatos(db, ocorrencia, ambulancias);
    if (!candidato) throw erro(422, 'Não há rota disponível para uma ambulância.');
    const destino = escolherHospital(db, ocorrencia);
    const alteracao = db.prepare(
      "UPDATE ambulancia SET estado = 'atendendo' WHERE id = ? AND estado = 'disponivel'",
    ).run(candidato.ambulancia.id);
    if (alteracao.changes !== 1) throw erro(409, 'Ambulância não está disponível.');

    const insercao = db.prepare(
      `INSERT INTO atendimento
         (ocorrencia_id, ambulancia_id, hospital_id, rota_ida, rota_hospital, seg_ida, seg_hospital)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      ocorrencia.id,
      candidato.ambulancia.id,
      destino?.hospital.id ?? null,
      JSON.stringify(candidato.rota.pontos),
      destino ? JSON.stringify(destino.rota.pontos) : null,
      candidato.rota.segundos,
      destino?.rota.segundos ?? null,
    );
    db.prepare("UPDATE ocorrencia SET estado = 'despachada' WHERE id = ?").run(ocorrencia.id);
    db.exec('COMMIT');
    return {
      estado: 'despachada',
      atendimento_id: Number(insercao.lastInsertRowid),
      ocorrencia_id: ocorrencia.id,
      ambulancia_id: candidato.ambulancia.id,
      hospital_id: destino?.hospital.id ?? null,
      rota_ida: candidato.rota.pontos,
      seg_ida: candidato.rota.segundos,
      rota_hospital: destino?.rota.pontos ?? null,
      seg_hospital: destino?.rota.segundos ?? null,
      metros: candidato.rota.metros,
      aviso: destino ? null : 'Nenhum hospital elegível com vaga e rota disponível.',
    };
  } catch (falha) {
    db.exec('ROLLBACK');
    throw falha;
  }
}
