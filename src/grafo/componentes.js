/** Maior componente fortemente conexa (Kosaraju iterativo). Retorna um Set de ids. */
export function maiorComponente(grafo) {
  const vistos = new Set();
  const ordem = [];
  for (const inicio of grafo.nos.keys()) {
    const pilha = [[inicio, false]];
    while (pilha.length) {
      const [id, fechar] = pilha.pop();
      if (fechar) { ordem.push(id); continue; }
      if (vistos.has(id)) continue;
      vistos.add(id);
      pilha.push([id, true]);
      for (const s of grafo.saidas.get(id)) if (!vistos.has(s.para)) pilha.push([s.para, false]);
    }
  }
  const entradas = new Map([...grafo.nos.keys()].map((id) => [id, []]));
  for (const [de, saidas] of grafo.saidas) for (const s of saidas) entradas.get(s.para).push(de);

  let maior = new Set();
  const atribuidos = new Set();
  for (let i = ordem.length - 1; i >= 0; i--) {
    if (atribuidos.has(ordem[i])) continue;
    const comp = new Set();
    const pilha = [ordem[i]];
    atribuidos.add(ordem[i]);
    while (pilha.length) {
      const id = pilha.pop();
      comp.add(id);
      for (const v of entradas.get(id)) if (!atribuidos.has(v)) { atribuidos.add(v); pilha.push(v); }
    }
    if (comp.size > maior.size) maior = comp;
  }
  return maior;
}
