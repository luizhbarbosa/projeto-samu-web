import { performance } from 'node:perf_hooks';
import { abrirBanco } from '../src/db.js';
import { maiorComponente } from '../src/grafo/componentes.js';
import { criarGrafo } from '../src/grafo/grafo.js';
import { obterGrafo } from '../src/servicos/roteamento.js';
import { despacharOcorrencia } from '../src/servicos/despacho.js';

const amostras = 10;
const origemDb = abrirBanco();
let testeDb;
try {
  const cidade = origemDb.prepare(
    `SELECT c.id, c.nome, c.lat, c.lon, COUNT(n.id) AS total_nos
     FROM cidade c JOIN no n ON n.cidade_id = c.id
     WHERE c.importada_em IS NOT NULL
     GROUP BY c.id ORDER BY total_nos DESC, c.id LIMIT 1`,
  ).get();
  let grafo;
  let trechosCidade;
  let tempoGrafo;
  let nomeCidade;
  let latitudeCidade;
  let longitudeCidade;
  if (!cidade) {
    const nos = [1, 2, 3, 4, 5].map((id) => ({ id, lat: 0, lon: (id - 1) * 0.001 }));
    trechosCidade = [
      { de: 1, para: 2, metros: 100, segundos: 10, estado: 'livre' },
      { de: 2, para: 1, metros: 100, segundos: 10, estado: 'livre' },
      { de: 2, para: 3, metros: 100, segundos: 10, estado: 'livre' },
      { de: 3, para: 2, metros: 100, segundos: 10, estado: 'livre' },
      { de: 3, para: 4, metros: 100, segundos: 10, estado: 'livre' },
      { de: 4, para: 3, metros: 100, segundos: 10, estado: 'livre' },
      { de: 4, para: 5, metros: 100, segundos: 10, estado: 'livre' },
      { de: 5, para: 4, metros: 100, segundos: 10, estado: 'livre' },
    ];
    const inicioGrafo = performance.now();
    grafo = criarGrafo(nos, trechosCidade);
    tempoGrafo = performance.now() - inicioGrafo;
    nomeCidade = 'grafo sintético';
    latitudeCidade = 0;
    longitudeCidade = 0;
  } else {
    const inicioGrafo = performance.now();
    grafo = obterGrafo(origemDb, cidade.id).grafo;
    tempoGrafo = performance.now() - inicioGrafo;
    trechosCidade = origemDb.prepare(
      'SELECT de, para, metros, segundos, estado FROM trecho WHERE cidade_id = ?',
    ).all(cidade.id);
    nomeCidade = cidade.nome;
    latitudeCidade = cidade.lat;
    longitudeCidade = cidade.lon;
  }

  const componente = maiorComponente(grafo);
  if (componente.size === 0) throw new Error('A cidade escolhida não tem componentes roteáveis.');
  const ids = [...componente];
  const origem = grafo.nos.get(ids[0]);
  const pontoOcorrencia = grafo.nos.get(ids[Math.floor((ids.length - 1) / 2)]);
  const hospital = grafo.nos.get(ids.at(-1));

  testeDb = abrirBanco(':memory:');
  const testeCidadeId = Number(testeDb.prepare(
    'INSERT INTO cidade (nome, lat, lon) VALUES (?, ?, ?)',
  ).run('Benchmark', latitudeCidade, longitudeCidade).lastInsertRowid);
  const inserirNo = testeDb.prepare('INSERT INTO no (id, cidade_id, lat, lon) VALUES (?, ?, ?, ?)');
  for (const no of grafo.nos.values()) inserirNo.run(no.id, testeCidadeId, no.lat, no.lon);
  const inserirTrecho = testeDb.prepare(
    'INSERT INTO trecho (cidade_id, de, para, metros, segundos, estado) VALUES (?, ?, ?, ?, ?, ?)',
  );
  for (const trecho of trechosCidade) {
    inserirTrecho.run(testeCidadeId, trecho.de, trecho.para, trecho.metros, trecho.segundos, trecho.estado);
  }
  const baseId = Number(testeDb.prepare(
    'INSERT INTO base (cidade_id, nome, lat, lon) VALUES (?, ?, ?, ?)',
  ).run(testeCidadeId, 'Base de medição', origem.lat, origem.lon).lastInsertRowid);
  const ambulanciaId = Number(testeDb.prepare(
    "INSERT INTO ambulancia (base_id, estado, lat, lon) VALUES (?, 'disponivel', ?, ?)",
  ).run(baseId, origem.lat, origem.lon).lastInsertRowid);
  testeDb.prepare(
    'INSERT INTO hospital (cidade_id, nome, lat, lon, capacidade, ocupacao) VALUES (?, ?, ?, ?, ?, 0)',
  ).run(testeCidadeId, 'Hospital de medição', hospital.lat, hospital.lon, amostras);

  const tempos = [];
  for (let i = 0; i < amostras; i += 1) {
    const ocorrenciaId = Number(testeDb.prepare(
      "INSERT INTO ocorrencia (cidade_id, lat, lon, urgencia, estado) VALUES (?, ?, ?, 'alta', 'registrada')",
    ).run(testeCidadeId, pontoOcorrencia.lat, pontoOcorrencia.lon).lastInsertRowid);
    if (i > 0) testeDb.prepare("UPDATE ambulancia SET estado = 'disponivel' WHERE id = ?").run(ambulanciaId);
    const inicioDespacho = performance.now();
    const despacho = despacharOcorrencia(testeDb, ocorrenciaId);
    tempos.push(performance.now() - inicioDespacho);
    if (despacho.estado !== 'despachada') throw new Error('A amostra não gerou um despacho.');
  }
  const media = tempos.reduce((soma, tempo) => soma + tempo, 0) / tempos.length;
  const maximo = Math.max(...tempos);
  console.log(`Cidade: ${nomeCidade} (${grafo.nos.size} nós)${cidade ? '' : ' — sem cidade importada; teste sintético'}`);
  console.log(`Obter grafo: ${tempoGrafo.toFixed(2)} ms`);
  console.log(`Despacho: média ${media.toFixed(2)} ms; máximo ${maximo.toFixed(2)} ms; ${amostras} amostras`);
  if (maximo > 2000) console.log('O despacho passou de 2 s; otimização necessária.');
} finally {
  testeDb?.close();
  origemDb.close();
}
