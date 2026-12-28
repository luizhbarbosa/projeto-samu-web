import { Fila } from './fila.js';

/** Busca os tempos dos nós até as origens, percorrendo as arestas invertidas. */
export function cobertura(grafo, origens, limite) {
  if (!Number.isFinite(limite) || limite < 0) throw new TypeError('Limite deve ser um número não negativo.');

  const entradas = new Map([...grafo.nos.keys()].map((id) => [id, []]));
  for (const [de, saidas] of grafo.saidas) {
    for (const trecho of saidas) entradas.get(trecho.para)?.push({ de, segundos: trecho.segundos });
  }

  const distancias = new Map();
  const fila = new Fila();
  for (const id of new Set(origens)) {
    if (!grafo.nos.has(id)) continue;
    distancias.set(id, 0);
    fila.inserir({ id, segundos: 0 }, 0);
  }

  while (fila.tamanho) {
    const atual = fila.retirar();
    if (atual.segundos > distancias.get(atual.id)) continue;
    for (const entrada of entradas.get(atual.id)) {
      const segundos = atual.segundos + entrada.segundos;
      if (segundos >= (distancias.get(entrada.de) ?? Infinity)) continue;
      distancias.set(entrada.de, segundos);
      fila.inserir({ id: entrada.de, segundos }, segundos);
    }
  }

  const semAcesso = [];
  const acimaDoLimite = [];
  for (const id of grafo.nos.keys()) {
    const segundos = distancias.get(id);
    if (segundos === undefined) semAcesso.push(id);
    else if (segundos > limite) acimaDoLimite.push(id);
  }
  return { semAcesso, acimaDoLimite, total: grafo.nos.size };
}
