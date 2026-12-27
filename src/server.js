import express from 'express';
import { fileURLToPath } from 'node:url';

export const app = express();
app.use(express.json());
app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));
app.get('/api/saude', (req, res) => res.json({ ok: true }));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const porta = process.env.PORT ?? 3000;
  app.listen(porta, () => console.log(`http://localhost:${porta}`));
}
