# SAMU Rotas

Simulação acadêmica de despacho de ambulâncias sobre mapa real. Português do Brasil.

## Antes (leia só isto)
1. `docs/tarefas/TNN.md` da tarefa pedida e `docs/MEMORIA.md`.
2. Os arquivos citados na tarefa. `docs/ARQUITETURA.md` só se criar módulo ou tabela.
Não leia outras tarefas, node_modules, data/ nem package-lock.json.

## Ao terminar
1. `npm run check` sem erros; tela conferida em 400 px, se mudou a interface.
2. Marque em `docs/TAREFAS.md`; se houver decisão nova, 1 linha em `docs/MEMORIA.md`.
3. Responda em até 5 linhas, dizendo o que não foi testado.

## Stack
Node 22.13+, ES modules, Express 5, `node:sqlite` (DatabaseSync), `node:test`. Front sem build: HTML, JS, Leaflet 1.9.4.
Comandos: `npm start`, `npm run check`.

## Regras invioláveis
- `src/grafo` só tem funções puras. Já está pronto e testado: não reescreva.
- Só ambulância `disponivel` é despachada. Hospital só é destino com capacidade definida e vaga.
- Via `bloqueado` nunca entra em rota; `congestionado` custa 1,5x.
- Mudanças de estado que envolvem mais de uma tabela usam BEGIN, COMMIT e ROLLBACK.
- SQL com parâmetros; texto do usuário entra na página com textContent.
- Testes sem rede (simule fetch) e com banco `:memory:`.
- Sem dados reais de pacientes. O aviso de simulação fica sempre visível.
- Nominatim: no máximo 1 req/s, com User-Agent, sem autocompletar.

## Forma de trabalhar
Uma tarefa por sessão, diff pequeno, teste junto. Pergunte antes de adicionar dependência ou sair do escopo (`docs/ESCOPO.md`).

## Convenções
Nomes e API em português. Coordenadas {lat, lon}; segundos e metros. Erros: 400, 404, 409, 422 ou 502 com {erro:"mensagem"}.
