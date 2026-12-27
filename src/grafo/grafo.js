import { haversine } from './geo.js';

const FATOR = { livre: 1, congestionado: 1.5, bloqueado: Infinity };

/** nos: [{id,lat,lon}]; trechos dirigidos: [{de,para,metros,segundos,estado?}] */
export function criarGrafo(nos, trechos) {
  const grafo = { nos: new Map(nos.map((n) => [n.id, n])), saidas: new Map(nos.map((n) => [n.id, []])), velocidadeMax: 0 };
  for (const t of trechos) {
    const de = grafo.nos.get(t.de);
    const para = grafo.nos.get(t.para);
    if (!de || !para) continue;
    // A velocidade máxima considera a linha reta, para a heurística do A* nunca superestimar.
    grafo.velocidadeMax = Math.max(grafo.velocidadeMax, haversine(de, para) / t.segundos);
    const segundos = t.segundos * FATOR[t.estado ?? 'livre'];
    if (segundos !== Infinity) grafo.saidas.get(t.de).push({ para: t.para, segundos, metros: t.metros });
  }
  return grafo;
}
