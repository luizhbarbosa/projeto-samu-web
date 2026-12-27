import { haversine } from './geo.js';

/** Nó permitido mais próximo do ponto, ou null se passar do limite (metros). */
export function noMaisProximo(grafo, ponto, permitidos, limite = 500) {
  let melhor = null;
  let menor = limite;
  for (const id of permitidos) {
    const d = haversine(ponto, grafo.nos.get(id));
    if (d <= menor) { menor = d; melhor = id; }
  }
  return melhor;
}
