# Memória (máximo de 20 linhas; sem senhas ou dados pessoais)

## Estado
Prontos: servidor, schema, mapa, grafo, cidades, locais, importação OSM, rota, ambulâncias, ocorrências, despacho com hospital, estados, animação e vagas. Próxima: T18.

## Decisões
- Rotas calculadas no próprio sistema, para bloquear e congestionar vias.
- `node:sqlite` em vez de biblioteca nativa: instalação mais simples.
- Heurística do A* usa a maior velocidade em linha reta da malha.
- Vagas de hospital são reservadas no despacho e liberadas no cancelamento.
