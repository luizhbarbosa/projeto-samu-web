import { menorCaminho } from './dijkstra.js';
import { haversine } from './geo.js';

export function aEstrela(grafo, de, para) {
  const destino = grafo.nos.get(para);
  if (!destino) return null;
  const v = grafo.velocidadeMax || Infinity;
  return menorCaminho(grafo, de, para, (id) => haversine(grafo.nos.get(id), destino) / v);
}
