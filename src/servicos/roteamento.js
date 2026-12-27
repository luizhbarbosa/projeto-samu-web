import { criarGrafo } from '../grafo/grafo.js';
import { aEstrela } from '../grafo/aestrela.js';
import { maiorComponente } from '../grafo/componentes.js';
import { noMaisProximo } from '../grafo/proximo.js';

const cachesPorDb = new WeakMap();

function obterCacheDb(db) {
  let cache = cachesPorDb.get(db);
  if (!cache) {
    cache = new Map();
    cachesPorDb.set(db, cache);
  }
  return cache;
}

export function invalidarGrafo(db, cidadeId) {
  const cache = cachesPorDb.get(db);
  if (!cache) return;
  if (cidadeId === undefined) cache.clear();
  else cache.delete(Number(cidadeId));
}

export function obterGrafo(db, cidadeId) {
  const id = Number(cidadeId);
  const cache = obterCacheDb(db);
  const emCache = cache.get(id);
  if (emCache) return emCache;

  const nos = db.prepare('SELECT id, lat, lon FROM no WHERE cidade_id = ?').all(id);
  const trechos = db.prepare(
    'SELECT de, para, metros, segundos, estado FROM trecho WHERE cidade_id = ?',
  ).all(id);
  const grafo = criarGrafo(nos, trechos);
  const permitidos = maiorComponente(grafo);
  const entrada = { grafo, permitidos };
  cache.set(id, entrada);
  return entrada;
}

function erro422(mensagem) {
  const erro = new Error(mensagem);
  erro.status = 422;
  return erro;
}

export function calcularRota(db, cidadeId, de, para) {
  const { grafo, permitidos } = obterGrafo(db, cidadeId);
  if (permitidos.size === 0) {
    throw erro422('Cidade sem malha viária importada.');
  }

  const noDe = noMaisProximo(grafo, de, permitidos);
  const noPara = noMaisProximo(grafo, para, permitidos);
  if (noDe === null || noPara === null) {
    throw erro422('Ponto fora da malha viária da cidade.');
  }

  const resultado = aEstrela(grafo, noDe, noPara);
  if (!resultado) {
    throw erro422('Não há rota disponível entre os pontos informados.');
  }

  const pontos = resultado.nos.map((id) => {
    const no = grafo.nos.get(id);
    return { lat: no.lat, lon: no.lon };
  });

  return {
    nos: resultado.nos,
    pontos,
    segundos: resultado.segundos,
    metros: resultado.metros,
  };
}

export function calcularRotaEntreNos(db, cidadeId, de, para) {
  const { grafo, permitidos } = obterGrafo(db, cidadeId);
  if (!permitidos.has(Number(de)) || !permitidos.has(Number(para))) return null;
  const resultado = aEstrela(grafo, Number(de), Number(para));
  if (!resultado) return null;
  return {
    nos: resultado.nos,
    pontos: resultado.nos.map((id) => {
      const no = grafo.nos.get(id);
      return { id, lat: no.lat, lon: no.lon };
    }),
    segundos: resultado.segundos,
    metros: resultado.metros,
  };
}
