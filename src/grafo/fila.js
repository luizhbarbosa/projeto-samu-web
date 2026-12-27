/** Fila de prioridade mínima (heap binário). */
export class Fila {
  #itens = [];
  get tamanho() { return this.#itens.length; }
  inserir(valor, prioridade) {
    const a = this.#itens;
    let i = a.push({ valor, prioridade }) - 1;
    while (i > 0) {
      const pai = (i - 1) >> 1;
      if (a[pai].prioridade <= a[i].prioridade) break;
      [a[i], a[pai]] = [a[pai], a[i]];
      i = pai;
    }
  }
  retirar() {
    const a = this.#itens;
    const topo = a[0];
    const ultimo = a.pop();
    if (a.length) {
      a[0] = ultimo;
      for (let i = 0; ;) {
        const e = 2 * i + 1;
        let m = i;
        if (e < a.length && a[e].prioridade < a[m].prioridade) m = e;
        if (e + 1 < a.length && a[e + 1].prioridade < a[m].prioridade) m = e + 1;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return topo?.valor;
  }
}
