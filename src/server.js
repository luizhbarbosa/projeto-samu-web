import express from 'express';
import { fileURLToPath } from 'node:url';
import { criarRotasGeocodificacao } from './rotas/geocodificacao.js';

export const app = express();
app.use(express.json());
app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));
app.get('/api/saude', (req, res) => res.json({ ok: true }));
app.use('/api', criarRotasGeocodificacao());

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const porta = process.env.PORT ?? 3000;
  app.listen(porta, () => console.log(`http://localhost:${porta}`));
}
