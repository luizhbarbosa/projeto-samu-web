# Arquitetura

Navegador (Leaflet) -> Express -> serviços -> SQLite. Os serviços chamam Nominatim e Overpass.

| Pasta | Responsabilidade | Pode importar |
|---|---|---|
| src/rotas | HTTP e validação | servicos, db |
| src/servicos | regras e APIs externas | grafo, db |
| src/grafo | algoritmos puros | só grafo |
| public | interface | nada de src |

Schema: `src/db.js`. O app abre o banco com `abrirBanco()`.

## API de src/grafo
- `criarGrafo(nos, trechos)` -> grafo (aplica o estado das vias)
- `menorCaminho(grafo, de, para)` e `aEstrela(grafo, de, para)` -> {nos, segundos, metros} ou null
- `maiorComponente(grafo)` -> Set de ids
- `noMaisProximo(grafo, ponto, permitidos, limite=500)` -> id ou null
- `haversine(a, b)` -> metros

## Estados
- Ocorrência: registrada, pendente, despachada, no_local, em_transporte, concluida, cancelada
- Ambulância: disponivel, atendendo, retornando
