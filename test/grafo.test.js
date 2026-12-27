import test from 'node:test';
import assert from 'node:assert/strict';
import { criarGrafo } from '../src/grafo/grafo.js';
import { menorCaminho } from '../src/grafo/dijkstra.js';
import { aEstrela } from '../src/grafo/aestrela.js';
import { maiorComponente } from '../src/grafo/componentes.js';
import { noMaisProximo } from '../src/grafo/proximo.js';
import { haversine } from '../src/grafo/geo.js';

const nos = [{ id: 1, lat: 0, lon: 0 }, { id: 2, lat: 0, lon: 0.01 }, { id: 3, lat: 0, lon: 0.02 }, { id: 4, lat: 0.001, lon: 0.01 }];
const t = (de, para, segundos, estado) => ({ de, para, segundos, metros: segundos * 10, estado });

test('escolhe o menor tempo e respeita a mão única', () => {
  const g = criarGrafo(nos, [t(1, 2, 100), t(2, 3, 100), t(1, 3, 300)]);
  assert.deepEqual(menorCaminho(g, 1, 3), { nos: [1, 2, 3], segundos: 200, metros: 2000 });
  assert.equal(menorCaminho(g, 3, 1), null);
  assert.equal(menorCaminho(g, 2, 2).segundos, 0);
});

test('bloqueio desvia e congestionamento multiplica por 1,5', () => {
  const g = criarGrafo(nos, [t(1, 2, 100, 'bloqueado'), t(2, 3, 100), t(1, 3, 300, 'congestionado')]);
  assert.equal(menorCaminho(g, 1, 3).segundos, 450);
});

test('A* tem o mesmo custo do Dijkstra em grafos aleatórios', () => {
  let s = 42;
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const pontos = Array.from({ length: 40 }, (_, id) => ({ id, lat: rnd() * 0.05, lon: rnd() * 0.05 }));
  const trechos = Array.from({ length: 160 }, () => {
    const de = Math.floor(rnd() * 40);
    const para = (de + 1 + Math.floor(rnd() * 39)) % 40;
    const metros = haversine(pontos[de], pontos[para]);
    return { de, para, metros, segundos: metros / (5 + rnd() * 20) };
  });
  const g = criarGrafo(pontos, trechos);
  for (let i = 0; i < 200; i++) {
    const a = Math.floor(rnd() * 40);
    const b = Math.floor(rnd() * 40);
    const d = menorCaminho(g, a, b);
    const e = aEstrela(g, a, b);
    if (!d) assert.equal(e, null);
    else assert.ok(Math.abs(d.segundos - e.segundos) < 1e-6);
  }
});

test('ignora ilha isolada e clique distante', () => {
  const g = criarGrafo(nos, [t(1, 2, 100), t(2, 1, 100), t(2, 3, 100), t(3, 2, 100)]);
  const c = maiorComponente(g);
  assert.deepEqual([...c].sort(), [1, 2, 3]);
  assert.equal(noMaisProximo(g, nos[3], c), 2);
  assert.equal(noMaisProximo(g, { lat: 1, lon: 1 }, c), null);
});
