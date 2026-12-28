import express from 'express';
import { fileURLToPath } from 'node:url';
import { abrirBanco } from './db.js';
import { criarRotasGeocodificacao } from './rotas/geocodificacao.js';
import { criarRotasCidades } from './rotas/cidades.js';
import { criarRotasLocais } from './rotas/locais.js';
import { criarRotasRota } from './rotas/rota.js';
import { criarRotasAmbulancias } from './rotas/ambulancias.js';
import { criarRotasOcorrencias } from './rotas/ocorrencias.js';
import { criarRotasTrechos } from './rotas/trechos.js';
import { criarRotasCobertura } from './rotas/cobertura.js';
import { criarRotasHistorico } from './rotas/historico.js';

export function criarApp(dbOuGetter) {
  const app = express();
  app.use(express.json());
  app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));
  app.get('/api/saude', (req, res) => res.json({ ok: true }));
  app.use('/api', criarRotasGeocodificacao());
  app.use('/api', criarRotasCidades(dbOuGetter));
  app.use('/api', criarRotasLocais(dbOuGetter));
  app.use('/api', criarRotasRota(dbOuGetter));
  app.use('/api', criarRotasAmbulancias(dbOuGetter));
  app.use('/api', criarRotasOcorrencias(dbOuGetter));
  app.use('/api', criarRotasTrechos(dbOuGetter));
  app.use('/api', criarRotasCobertura(dbOuGetter));
  app.use('/api', criarRotasHistorico(dbOuGetter));
  return app;
}

let dbPadrao;
const obterDbPadrao = () => (dbPadrao ??= abrirBanco());

export const app = criarApp(obterDbPadrao);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const porta = process.env.PORT ?? 3000;
  app.listen(porta, () => console.log(`http://localhost:${porta}`));
}
