import { Router } from 'express';

function inteiroPositivo(valor) {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function validarCoordenadas(lat, lon) {
  const latNum = Number(lat);
  const lonNum = Number(lon);
  if (!Number.isFinite(latNum) || latNum < -90 || latNum > 90) return null;
  if (!Number.isFinite(lonNum) || lonNum < -180 || lonNum > 180) return null;
  return { lat: latNum, lon: lonNum };
}

function lerInteiroNaoNegativoOpcional(valor, { permitirNulo = true } = {}) {
  if (valor === undefined || valor === null || valor === '') {
    return permitirNulo ? { ok: true, valor: null } : { ok: false };
  }
  const n = Number(valor);
  if (!Number.isInteger(n) || n < 0) return { ok: false };
  return { ok: true, valor: n };
}

export function criarRotasLocais(dbOuGetter) {
  const obterDb = typeof dbOuGetter === 'function' ? dbOuGetter : () => dbOuGetter;
  const router = Router();

  function buscarCidade(db, idParam, res) {
    const id = inteiroPositivo(idParam);
    if (!id) {
      res.status(400).json({ erro: 'ID de cidade inválido.' });
      return null;
    }
    const cidade = db.prepare('SELECT id FROM cidade WHERE id = ?').get(id);
    if (!cidade) {
      res.status(404).json({ erro: 'Cidade não encontrada.' });
      return null;
    }
    return cidade;
  }

  router.get('/cidades/:id/bases', (req, res) => {
    const db = obterDb();
    const cidade = buscarCidade(db, req.params.id, res);
    if (!cidade) return;
    const bases = db.prepare(
      'SELECT id, cidade_id, nome, lat, lon FROM base WHERE cidade_id = ? ORDER BY nome',
    ).all(cidade.id);
    res.json(bases);
  });

  router.post('/cidades/:id/bases', (req, res) => {
    const db = obterDb();
    const cidade = buscarCidade(db, req.params.id, res);
    if (!cidade) return;

    const corpo = req.body ?? {};
    const nome = typeof corpo.nome === 'string' ? corpo.nome.trim() : '';
    const coords = validarCoordenadas(corpo.lat, corpo.lon);
    if (!nome) return res.status(400).json({ erro: 'Informe o nome da base.' });
    if (!coords) return res.status(400).json({ erro: 'Coordenadas inválidas.' });

    const info = db.prepare(
      'INSERT INTO base (cidade_id, nome, lat, lon) VALUES (?, ?, ?, ?)',
    ).run(cidade.id, nome, coords.lat, coords.lon);
    const base = db.prepare(
      'SELECT id, cidade_id, nome, lat, lon FROM base WHERE id = ?',
    ).get(info.lastInsertRowid);
    return res.status(201).json(base);
  });

  router.patch('/bases/:id', (req, res) => {
    const id = inteiroPositivo(req.params.id);
    if (!id) return res.status(400).json({ erro: 'ID de base inválido.' });
    const nome = typeof req.body?.nome === 'string' ? req.body.nome.trim() : '';
    if (!nome) return res.status(400).json({ erro: 'Informe o nome da base.' });
    const db = obterDb();
    const alteracao = db.prepare('UPDATE base SET nome = ? WHERE id = ?').run(nome, id);
    if (alteracao.changes !== 1) return res.status(404).json({ erro: 'Base não encontrada.' });
    return res.json(db.prepare('SELECT id, cidade_id, nome, lat, lon FROM base WHERE id = ?').get(id));
  });

  router.delete('/bases/:id', (req, res) => {
    const id = inteiroPositivo(req.params.id);
    if (!id) return res.status(400).json({ erro: 'ID de base inválido.' });
    const db = obterDb();
    if (!db.prepare('SELECT id FROM base WHERE id = ?').get(id)) {
      return res.status(404).json({ erro: 'Base não encontrada.' });
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      const vinculada = db.prepare(
        `SELECT 1 AS existe FROM ambulancia a LEFT JOIN atendimento at ON at.ambulancia_id = a.id
         WHERE a.base_id = ? AND (at.id IS NOT NULL OR a.estado <> 'disponivel') LIMIT 1`,
      ).get(id);
      if (vinculada) throw Object.assign(new Error('Base tem ambulância em atendimento ou com histórico.'), { status: 409 });
      db.prepare('DELETE FROM base WHERE id = ?').run(id);
      db.exec('COMMIT');
    } catch (falha) {
      db.exec('ROLLBACK');
      if (falha?.status) return res.status(falha.status).json({ erro: falha.message });
      throw falha;
    }
    return res.status(204).end();
  });

  router.get('/cidades/:id/hospitais', (req, res) => {
    const db = obterDb();
    const cidade = buscarCidade(db, req.params.id, res);
    if (!cidade) return;
    const hospitais = db.prepare(
      'SELECT id, cidade_id, nome, lat, lon, capacidade, ocupacao, osm_id FROM hospital WHERE cidade_id = ? ORDER BY nome',
    ).all(cidade.id);
    res.json(hospitais);
  });

  router.post('/cidades/:id/hospitais', (req, res) => {
    const db = obterDb();
    const cidade = buscarCidade(db, req.params.id, res);
    if (!cidade) return;

    const corpo = req.body ?? {};
    const nome = typeof corpo.nome === 'string' ? corpo.nome.trim() : '';
    const coords = validarCoordenadas(corpo.lat, corpo.lon);
    if (!nome) return res.status(400).json({ erro: 'Informe o nome do hospital.' });
    if (!coords) return res.status(400).json({ erro: 'Coordenadas inválidas.' });

    const cap = lerInteiroNaoNegativoOpcional(corpo.capacidade, { permitirNulo: true });
    if (!cap.ok) return res.status(400).json({ erro: 'Capacidade deve ser um inteiro maior ou igual a zero.' });

    const ocupRaw = corpo.ocupacao === undefined || corpo.ocupacao === null || corpo.ocupacao === '' ? 0 : corpo.ocupacao;
    const ocup = lerInteiroNaoNegativoOpcional(ocupRaw, { permitirNulo: false });
    if (!ocup.ok) return res.status(400).json({ erro: 'Ocupação deve ser um inteiro maior ou igual a zero.' });

    if (cap.valor !== null && ocup.valor > cap.valor) {
      return res.status(400).json({ erro: 'Ocupação não pode ser maior que a capacidade.' });
    }

    const osmId = typeof corpo.osm_id === 'string' && corpo.osm_id.trim() ? corpo.osm_id.trim() : null;
    const info = db.prepare(
      'INSERT INTO hospital (cidade_id, nome, lat, lon, capacidade, ocupacao, osm_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(cidade.id, nome, coords.lat, coords.lon, cap.valor, ocup.valor, osmId);
    const hospital = db.prepare(
      'SELECT id, cidade_id, nome, lat, lon, capacidade, ocupacao, osm_id FROM hospital WHERE id = ?',
    ).get(info.lastInsertRowid);
    return res.status(201).json(hospital);
  });

  router.patch('/hospitais/:id', (req, res) => {
    const id = inteiroPositivo(req.params.id);
    if (!id) return res.status(400).json({ erro: 'ID de hospital inválido.' });

    const db = obterDb();
    const atual = db.prepare(
      'SELECT id, cidade_id, nome, lat, lon, capacidade, ocupacao, osm_id FROM hospital WHERE id = ?',
    ).get(id);
    if (!atual) return res.status(404).json({ erro: 'Hospital não encontrado.' });

    const corpo = req.body ?? {};
    let nome = atual.nome;
    if (Object.hasOwn(corpo, 'nome')) {
      nome = typeof corpo.nome === 'string' ? corpo.nome.trim() : '';
      if (!nome) return res.status(400).json({ erro: 'Informe o nome do hospital.' });
    }
    let capacidade = atual.capacidade;
    let ocupacao = atual.ocupacao;

    if (Object.hasOwn(corpo, 'capacidade')) {
      const cap = lerInteiroNaoNegativoOpcional(corpo.capacidade, { permitirNulo: true });
      if (!cap.ok) return res.status(400).json({ erro: 'Capacidade deve ser um inteiro maior ou igual a zero.' });
      capacidade = cap.valor;
    }

    if (Object.hasOwn(corpo, 'ocupacao')) {
      const ocup = lerInteiroNaoNegativoOpcional(corpo.ocupacao, { permitirNulo: false });
      if (!ocup.ok) return res.status(400).json({ erro: 'Ocupação deve ser um inteiro maior ou igual a zero.' });
      ocupacao = ocup.valor;
    }

    if (capacidade !== null && ocupacao > capacidade) {
      return res.status(400).json({ erro: 'Ocupação não pode ser maior que a capacidade.' });
    }

    db.prepare('UPDATE hospital SET nome = ?, capacidade = ?, ocupacao = ? WHERE id = ?')
      .run(nome, capacidade, ocupacao, id);
    const atualizado = db.prepare(
      'SELECT id, cidade_id, nome, lat, lon, capacidade, ocupacao, osm_id FROM hospital WHERE id = ?',
    ).get(id);
    return res.json(atualizado);
  });

  router.delete('/hospitais/:id', (req, res) => {
    const id = inteiroPositivo(req.params.id);
    if (!id) return res.status(400).json({ erro: 'ID de hospital inválido.' });
    const db = obterDb();
    if (!db.prepare('SELECT id FROM hospital WHERE id = ?').get(id)) {
      return res.status(404).json({ erro: 'Hospital não encontrado.' });
    }
    const vinculado = db.prepare('SELECT 1 AS existe FROM atendimento WHERE hospital_id = ? LIMIT 1').get(id);
    if (vinculado) return res.status(409).json({ erro: 'Hospital está ligado a um atendimento.' });
    db.prepare('DELETE FROM hospital WHERE id = ?').run(id);
    return res.status(204).end();
  });

  router.post('/hospitais/:id/liberar', (req, res) => {
    const id = inteiroPositivo(req.params.id);
    if (!id) return res.status(400).json({ erro: 'ID de hospital inválido.' });
    const db = obterDb();
    const hospital = db.prepare(
      'SELECT id FROM hospital WHERE id = ?',
    ).get(id);
    if (!hospital) return res.status(404).json({ erro: 'Hospital não encontrado.' });
    const alteracao = db.prepare(
      'UPDATE hospital SET ocupacao = ocupacao - 1 WHERE id = ? AND ocupacao > 0',
    ).run(id);
    if (alteracao.changes !== 1) {
      return res.status(409).json({ erro: 'Hospital não tem vaga ocupada para liberar.' });
    }
    const atualizado = db.prepare(
      'SELECT id, cidade_id, nome, lat, lon, capacidade, ocupacao, osm_id FROM hospital WHERE id = ?',
    ).get(id);
    return res.json(atualizado);
  });

  return router;
}
