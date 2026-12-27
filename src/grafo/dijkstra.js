import { Fila } from './fila.js';

/** Retorna {nos, segundos, metros} ou null. A heurística (opcional) é usada pelo A*. */
export function menorCaminho(grafo, de, para, heuristica = () => 0) {
  if (!grafo.nos.has(de) || !grafo.nos.has(para)) return null;
  const custo = new Map([[de, 0]]);
  const anterior = new Map();
  const fila = new Fila();
  fila.inserir({ id: de, g: 0 }, heuristica(de));
  while (fila.tamanho) {
    const { id, g } = fila.retirar();
    if (g > custo.get(id)) continue; // entrada antiga
    if (id === para) return montar(anterior, de, para, g);
    for (const s of grafo.saidas.get(id)) {
      const novo = g + s.segundos;
      if (novo < (custo.get(s.para) ?? Infinity)) {
        custo.set(s.para, novo);
        anterior.set(s.para, { id, metros: s.metros });
        fila.inserir({ id: s.para, g: novo }, novo + heuristica(s.para));
      }
    }
  }
  return null;
}

function montar(anterior, de, para, segundos) {
  const nos = [para];
  let metros = 0;
  for (let id = para; id !== de;) {
    const passo = anterior.get(id);
    metros += passo.metros;
    id = passo.id;
    nos.push(id);
  }
  return { nos: nos.reverse(), segundos, metros };
}
