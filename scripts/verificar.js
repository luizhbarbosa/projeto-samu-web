// Falha se houver erro de sintaxe ou se src/grafo depender de HTTP ou banco.
import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const listar = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? listar(join(dir, e.name)) : [join(dir, e.name)]);

for (const arquivo of ['src', 'public/js', 'test', 'scripts'].flatMap(listar).filter((f) => f.endsWith('.js'))) {
  execFileSync(process.execPath, ['--check', arquivo], { stdio: 'inherit' });
  if (arquivo.startsWith(join('src', 'grafo')) && /from ['"](express|node:sqlite|\.\.\/)/.test(readFileSync(arquivo, 'utf8'))) {
    console.error(`${arquivo}: src/grafo deve conter apenas funções puras`);
    process.exit(1);
  }
}
