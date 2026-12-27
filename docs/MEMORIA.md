# Memória (máximo de 20 linhas; sem senhas ou dados pessoais)

## Estado
Prontos: servidor, schema, mapa, algoritmos de grafo e busca de cidade com testes. Próxima: T04.

## Decisões
- Rotas calculadas no próprio sistema, para bloquear e congestionar vias.
- `node:sqlite` em vez de biblioteca nativa: instalação mais simples.
- Heurística do A* usa a maior velocidade em linha reta da malha.
