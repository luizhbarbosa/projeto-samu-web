# Escopo (versão 1)

## Dentro
Cidades adicionadas pelo nome; importação de ruas e hospitais; bases e ambulâncias; ocorrências; despacho e rotas;
bloqueio e congestionamento com recálculo; fila por urgência; cobertura; histórico.

## Fora
Atendimento real; trânsito ou GPS em tempo real; app nativo; login e perfis; dados reais de pacientes.

## Pronto quando
- [x] Uma cidade nova vai do nome à chegada ao hospital sem editar código (`test/importar.test.js`, `test/fluxo.test.js`).
- [x] Hospital recém-cadastrado, com vaga, pode ser escolhido (`test/despacho.test.js`).
- [x] Via bloqueada nunca aparece na rota (`test/grafo.test.js`, `test/recalculo.test.js`).
- [x] `npm run check` passa em uma instalação limpa (`npm ci`, `npm run check`).
