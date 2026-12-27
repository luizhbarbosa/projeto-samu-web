import { calcularRota, calcularRotaEntreNos } from './roteamento.js';

function erro(status, mensagem) {
  const falha = new Error(mensagem);
  falha.status = status;
  return falha;
}

function pontosComIds(rota) {
  return rota.pontos.map((ponto, indice) => ({ id: rota.nos[indice], ...ponto }));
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

function escolherHospital(db, ocorrencia, reservar = false) {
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
  if (!reservar) return candidatos[0] ?? null;
  const reservarVaga = db.prepare(
    'UPDATE hospital SET ocupacao = ocupacao + 1 WHERE id = ? AND capacidade IS NOT NULL AND ocupacao < capacidade',
  );
  for (const candidato of candidatos) {
    if (reservarVaga.run(candidato.hospital.id).changes === 1) return candidato;
  }
  return null;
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
    rota_ida: pontosComIds(candidato.rota),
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
    const destino = escolherHospital(db, ocorrencia, true);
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
      JSON.stringify(pontosComIds(candidato.rota)),
      destino ? JSON.stringify(pontosComIds(destino.rota)) : null,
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
      rota_ida: pontosComIds(candidato.rota),
      seg_ida: candidato.rota.segundos,
      rota_hospital: destino ? pontosComIds(destino.rota) : null,
      seg_hospital: destino?.rota.segundos ?? null,
      metros: candidato.rota.metros,
      aviso: destino ? null : 'Nenhum hospital elegível com vaga e rota disponível.',
    };
  } catch (falha) {
    db.exec('ROLLBACK');
    throw falha;
  }
}

function obterAtendimento(db, atendimentoId) {
  const id = Number(atendimentoId);
  if (!Number.isInteger(id) || id <= 0) throw erro(400, 'ID de atendimento inválido.');
  const atendimento = db.prepare(
    `SELECT at.id, at.ocorrencia_id, at.ambulancia_id, at.hospital_id,
            o.cidade_id, o.lat AS ocorrencia_lat, o.lon AS ocorrencia_lon, o.estado AS ocorrencia_estado,
            a.estado AS ambulancia_estado, a.lat AS ambulancia_lat, a.lon AS ambulancia_lon,
            b.lat AS base_lat, b.lon AS base_lon,
            h.lat AS hospital_lat, h.lon AS hospital_lon
     FROM atendimento at
     JOIN ocorrencia o ON o.id = at.ocorrencia_id
     JOIN ambulancia a ON a.id = at.ambulancia_id
     JOIN base b ON b.id = a.base_id
     LEFT JOIN hospital h ON h.id = at.hospital_id
     WHERE at.id = ?`,
  ).get(id);
  if (!atendimento) throw erro(404, 'Atendimento não encontrado.');
  return atendimento;
}

export function avancarAtendimento(db, atendimentoId) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const atendimento = obterAtendimento(db, atendimentoId);
    if (atendimento.ocorrencia_estado === 'despachada') {
      db.prepare("UPDATE ocorrencia SET estado = 'no_local' WHERE id = ?").run(atendimento.ocorrencia_id);
      db.prepare('UPDATE ambulancia SET lat = ?, lon = ? WHERE id = ?').run(
        atendimento.ocorrencia_lat, atendimento.ocorrencia_lon, atendimento.ambulancia_id,
      );
      db.exec('COMMIT');
      return { atendimento_id: atendimento.id, ocorrencia_id: atendimento.ocorrencia_id, ambulancia_id: atendimento.ambulancia_id, estado: 'no_local' };
    }

    if (atendimento.ocorrencia_estado === 'no_local') {
      let hospital = atendimento.hospital_id
        ? { hospital: db.prepare('SELECT id, nome, lat, lon FROM hospital WHERE id = ?').get(atendimento.hospital_id) }
        : escolherHospital(db, {
          cidade_id: atendimento.cidade_id,
          lat: atendimento.ocorrencia_lat,
          lon: atendimento.ocorrencia_lon,
        }, true);
      if (!hospital?.hospital) throw erro(409, 'Não há hospital elegível com vaga e rota disponível.');
      let rotaHospital;
      try {
        rotaHospital = calcularRota(
          db,
          atendimento.cidade_id,
          { lat: atendimento.ocorrencia_lat, lon: atendimento.ocorrencia_lon },
          { lat: hospital.hospital.lat, lon: hospital.hospital.lon },
        );
      } catch (falha) {
        if (falha?.status === 422) throw erro(409, 'Não há hospital elegível com vaga e rota disponível.');
        throw falha;
      }
      db.prepare(
        `UPDATE atendimento SET hospital_id = ?, rota_hospital = ?, seg_hospital = ? WHERE id = ?`,
      ).run(hospital.hospital.id, JSON.stringify(pontosComIds(rotaHospital)), rotaHospital.segundos, atendimento.id);
      db.prepare("UPDATE ocorrencia SET estado = 'em_transporte' WHERE id = ?").run(atendimento.ocorrencia_id);
      db.prepare('UPDATE ambulancia SET lat = ?, lon = ? WHERE id = ?').run(
        hospital.hospital.lat, hospital.hospital.lon, atendimento.ambulancia_id,
      );
      db.exec('COMMIT');
      return {
        atendimento_id: atendimento.id,
        ocorrencia_id: atendimento.ocorrencia_id,
        ambulancia_id: atendimento.ambulancia_id,
        estado: 'em_transporte',
        hospital_id: hospital.hospital.id,
        rota: pontosComIds(rotaHospital),
        segundos: rotaHospital.segundos,
      };
    }

    if (atendimento.ocorrencia_estado === 'em_transporte') {
      if (atendimento.ambulancia_estado !== 'atendendo') throw erro(409, 'Ambulância não está atendendo.');
      const origem = atendimento.hospital_lat === null
        ? { lat: atendimento.ambulancia_lat, lon: atendimento.ambulancia_lon }
        : { lat: atendimento.hospital_lat, lon: atendimento.hospital_lon };
      const retorno = calcularRota(
        db,
        atendimento.cidade_id,
        origem,
        { lat: atendimento.base_lat, lon: atendimento.base_lon },
      );
      db.prepare("UPDATE ocorrencia SET estado = 'concluida' WHERE id = ?").run(atendimento.ocorrencia_id);
      db.prepare("UPDATE ambulancia SET estado = 'retornando' WHERE id = ? AND estado = 'atendendo'").run(atendimento.ambulancia_id);
      db.exec('COMMIT');
      return {
        atendimento_id: atendimento.id,
        ocorrencia_id: atendimento.ocorrencia_id,
        ambulancia_id: atendimento.ambulancia_id,
        estado: 'concluida',
        cidade_id: atendimento.cidade_id,
        base: { lat: atendimento.base_lat, lon: atendimento.base_lon },
        rota_retorno: pontosComIds(retorno),
        seg_retorno: retorno.segundos,
      };
    }

    throw erro(409, 'Transição de estado inválida.');
  } catch (falha) {
    db.exec('ROLLBACK');
    throw falha;
  }
}

export function recalcularAtendimento(db, atendimentoId, noAtual) {
  const id = Number(atendimentoId);
  const origem = Number(noAtual);
  if (!Number.isInteger(id) || id <= 0) throw erro(400, 'ID de atendimento inválido.');
  if (!Number.isInteger(origem) || origem <= 0) throw erro(400, 'Nó atual inválido.');
  const atendimento = obterAtendimento(db, id);
  if (!['despachada', 'em_transporte'].includes(atendimento.ocorrencia_estado)) {
    throw erro(409, 'Atendimento não está em uma rota ativa.');
  }
  if (!db.prepare('SELECT 1 AS existe FROM no WHERE cidade_id = ? AND id = ?').get(atendimento.cidade_id, origem)) {
    throw erro(400, 'Nó atual inválido.');
  }
  const ida = atendimento.ocorrencia_estado === 'despachada';
  const anterior = db.prepare('SELECT rota_ida, rota_hospital FROM atendimento WHERE id = ?').get(id);
  const rotaAntiga = JSON.parse(ida ? anterior.rota_ida : anterior.rota_hospital || '[]');
  const destino = rotaAntiga.at(-1)?.id;
  if (!Number.isInteger(destino)) throw erro(422, 'Sem rota alternativa.');
  const rota = calcularRotaEntreNos(db, atendimento.cidade_id, origem, destino);
  if (!rota) throw erro(422, 'Sem rota alternativa.');
  let rotaHospital = null;
  if (ida && atendimento.hospital_id !== null) {
    try {
      rotaHospital = calcularRota(
        db,
        atendimento.cidade_id,
        { lat: atendimento.ocorrencia_lat, lon: atendimento.ocorrencia_lon },
        { lat: atendimento.hospital_lat, lon: atendimento.hospital_lon },
      );
    } catch (falha) {
      if (falha?.status === 422) throw erro(422, 'Sem rota alternativa.');
      throw falha;
    }
  }
  if (ida) {
    db.prepare('UPDATE atendimento SET rota_ida = ?, seg_ida = ?, rota_hospital = ?, seg_hospital = ? WHERE id = ?')
      .run(JSON.stringify(pontosComIds(rota)), rota.segundos, rotaHospital ? JSON.stringify(pontosComIds(rotaHospital)) : null,
        rotaHospital?.segundos ?? null, id);
  } else {
    db.prepare('UPDATE atendimento SET rota_hospital = ?, seg_hospital = ? WHERE id = ?')
      .run(JSON.stringify(pontosComIds(rota)), rota.segundos, id);
  }
  return { atendimento_id: id, fase: ida ? 'ida' : 'transporte', rota: pontosComIds(rota), segundos: rota.segundos,
    rota_hospital: rotaHospital ? pontosComIds(rotaHospital) : null, seg_hospital: rotaHospital?.segundos ?? null };
}

export function ambulanciaChegou(db, ambulanciaId) {
  const id = Number(ambulanciaId);
  if (!Number.isInteger(id) || id <= 0) throw erro(400, 'ID de ambulância inválido.');
  const alteracao = db.prepare(
    `UPDATE ambulancia
     SET estado = 'disponivel',
         lat = (SELECT lat FROM base WHERE id = ambulancia.base_id),
         lon = (SELECT lon FROM base WHERE id = ambulancia.base_id)
     WHERE id = ? AND estado = 'retornando'`,
  ).run(id);
  if (alteracao.changes !== 1) throw erro(409, 'Ambulância não está retornando.');
  return db.prepare('SELECT id, base_id, estado, lat, lon FROM ambulancia WHERE id = ?').get(id);
}

export function cancelarOcorrencia(db, ocorrenciaId, pontoAtual = null) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const ocorrencia = obterOcorrencia(db, ocorrenciaId);
    if (!['registrada', 'pendente', 'despachada', 'no_local'].includes(ocorrencia.estado)) {
      throw erro(409, 'Ocorrência não pode ser cancelada neste estado.');
    }
    let retorno = null;
    if (['despachada', 'no_local'].includes(ocorrencia.estado)) {
      const atendimento = db.prepare(
        `SELECT at.id, at.ambulancia_id, at.hospital_id, a.estado AS ambulancia_estado,
                COALESCE(a.lat, b.lat) AS lat, COALESCE(a.lon, b.lon) AS lon,
                b.cidade_id, b.lat AS base_lat, b.lon AS base_lon
         FROM atendimento at
         JOIN ambulancia a ON a.id = at.ambulancia_id
         JOIN base b ON b.id = a.base_id
         WHERE at.ocorrencia_id = ? ORDER BY at.id DESC LIMIT 1`,
      ).get(ocorrencia.id);
      if (!atendimento || atendimento.ambulancia_estado !== 'atendendo') {
        throw erro(409, 'Não há ambulância atendendo esta ocorrência.');
      }
      let origem = { lat: atendimento.lat, lon: atendimento.lon };
      if (pontoAtual !== null) {
        const lat = Number(pontoAtual?.lat);
        const lon = Number(pontoAtual?.lon);
        if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
          throw erro(400, 'Posição atual da ambulância inválida.');
        }
        origem = { lat, lon };
      }
      retorno = calcularRota(
        db,
        atendimento.cidade_id,
        origem,
        { lat: atendimento.base_lat, lon: atendimento.base_lon },
      );
      if (atendimento.hospital_id !== null) {
        db.prepare('UPDATE hospital SET ocupacao = ocupacao - 1 WHERE id = ? AND ocupacao > 0')
          .run(atendimento.hospital_id);
      }
      const mudouAmbulancia = db.prepare(
        "UPDATE ambulancia SET estado = 'retornando', lat = ?, lon = ? WHERE id = ? AND estado = 'atendendo'",
      ).run(origem.lat, origem.lon, atendimento.ambulancia_id);
      if (mudouAmbulancia.changes !== 1) throw erro(409, 'Ambulância não está atendendo.');
    }
    db.prepare("UPDATE ocorrencia SET estado = 'cancelada' WHERE id = ?").run(ocorrencia.id);
    db.exec('COMMIT');
    return {
      ocorrencia_id: ocorrencia.id,
      estado: 'cancelada',
      ambulancia_id: retorno ? db.prepare('SELECT ambulancia_id FROM atendimento WHERE ocorrencia_id = ? ORDER BY id DESC LIMIT 1').get(ocorrencia.id).ambulancia_id : null,
      rota_retorno: retorno ? pontosComIds(retorno) : null,
      seg_retorno: retorno?.segundos ?? null,
    };
  } catch (falha) {
    db.exec('ROLLBACK');
    throw falha;
  }
}
