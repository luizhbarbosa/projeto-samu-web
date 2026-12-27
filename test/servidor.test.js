import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/server.js';
import { abrirBanco } from '../src/db.js';

test('saúde da API e schema do banco', async () => {
  const servidor = app.listen(0);
  try {
    const r = await fetch(`http://localhost:${servidor.address().port}/api/saude`);
    assert.deepEqual(await r.json(), { ok: true });
  } finally {
    servidor.close();
  }
  const db = abrirBanco(':memory:');
  assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table'").get().n, 8);
});
