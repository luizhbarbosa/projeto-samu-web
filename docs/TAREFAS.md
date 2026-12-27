# Tarefas (em ordem; detalhes em docs/tarefas/)

- [x] T01 Projeto base
- [x] T02 Mapa
- [x] T03 Buscar cidade
- [x] T04 Salvar cidades
- [x] T05 Bases e hospitais
- [x] T06 Importar ruas e hospitais
- [x] T07 Grafo
- [x] T08 Dijkstra
- [x] T09 A*
- [x] T10 Ponto na malha
- [x] T11 Rota no mapa
- [x] T12 Ambulâncias
- [x] T13 Ocorrência
- [x] T14 Escolher ambulância
- [x] T15 Escolher hospital
- [x] T16 Estados e animação
- [ ] T17 Vagas
- [ ] T18 Estado das vias
- [ ] T19 Recalcular rota
- [ ] T20 Fila de ocorrências
- [ ] T21 Editar e remover
- [ ] T22 Troca de cidade
- [ ] T23 Teste com duas cidades
- [ ] T24 Cobertura
- [ ] T25 Histórico
- [ ] T26 Desempenho e aviso
- [ ] T27 Revisão e README
# SAMU Rotas: tarefas detalhadas

# T03: Buscar cidade
Depende: nada
Arquivos: src/servicos/geocodificacao.js, src/rotas/geocodificacao.js, src/server.js, public/js/cidades.js, public/js/principal.js, test/geocodificacao.test.js

## Passos
1. Em geocodificacao.js, exporte `criarGeocodificador(buscar)` que devolve `async (q) => lista`.
2. URL: `https://nominatim.openstreetmap.org/search` com q, format=jsonv2, countrycodes=br, limit=5. Cabeçalho `User-Agent: samu-rotas-academico/0.1`.
3. Converta cada item para `{nome: display_name, lat, lon, sul, oeste, norte, leste}` em Number. boundingbox vem como [sul, norte, oeste, leste].
4. Guarde o resultado num Map por q em minúsculas. Garanta 1 s entre chamadas externas, mesmo concorrentes (encadeie promessas). Falha de rede ou status não ok: `ErroHttp(502, 'Serviço de busca indisponível')`, sem guardar no cache.
5. Rota `GET /geocodificar?q=`: q sem espaços nas pontas com menos de 3 caracteres dá 400. Monte em server.js.
6. cidades.js: crie no #painel um campo 'Cidade, UF', botão Buscar (Enter também busca) e lista. Sem autocompletar. Clicar num resultado faz `mapa.fitBounds([[sul,oeste],[norte,leste]])`.

## Testes
Com fetch simulado: conversão da boundingbox, segunda busca igual não chama fetch, q curto dá 400, falha dá 502.

## Conferir na tela
Buscar 'Feira de Santana, BA' lista o resultado e o clique aproxima o mapa. Texto sem resultado mostra 'Nenhuma cidade encontrada'.

---

# T04: Salvar cidades
Depende: T03
Arquivos: src/rotas/cidades.js, src/server.js, public/js/cidades.js, test/cidades.test.js

## Passos
1. `GET /cidades` devolve as linhas da tabela cidade, por nome.
2. `POST /cidades` recebe {nome,lat,lon,sul,oeste,norte,leste}. Nome vazio ou número inválido dá 400; nome repetido dá 409. Responde 201 com a cidade e id.
3. Em cada resultado da busca, botão Adicionar. No topo do painel, `<select>` das cidades salvas.
4. Ao selecionar (ou adicionar), chame `trocarCidade(cidade)` de estado.js e ajuste o mapa à área. Guarde o id escolhido em localStorage e restaure ao abrir.

## Testes
criar, listar, 400 e 409 com banco :memory:.

## Conferir na tela
Adicionar uma cidade, reiniciar o servidor e recarregar: ela continua selecionada.

---

# T05: Bases e hospitais
Depende: T04
Arquivos: src/rotas/locais.js, src/server.js, public/js/locais.js, public/js/principal.js, test/locais.test.js

## Passos
1. `GET` e `POST /cidades/:id/bases` com {nome,lat,lon}. `GET` e `POST /cidades/:id/hospitais` com {nome,lat,lon,capacidade}; capacidade é inteiro >= 0 ou null. Cidade inexistente dá 404; POST responde 201 com o objeto.
2. `PATCH /hospitais/:id` com {capacidade?, ocupacao?}. Negativo, não inteiro ou ocupacao > capacidade dá 400.
3. No painel, botões 'Nova base' e 'Novo hospital': o próximo clique no mapa abre um formulário no painel com nome (e capacidade). Esc cancela.
4. Marcadores com L.divIcon: B para base, H para hospital. Popup do hospital mostra ocupacao/capacidade e permite editar. Use uma camada (L.layerGroup), limpa a cada aoTrocarCidade.

## Testes
criação, listagem, 404, 400 do PATCH.

## Conferir na tela
Cadastrar uma base e um hospital; recarregar e ver os dois no lugar.

---

# T06: Importar ruas e hospitais
Depende: T05
Arquivos: src/servicos/overpass.js, src/grafo/importar.js, src/rotas/cidades.js, public/js/cidades.js, test/fixtures/osm.json, test/importar.test.js

## Passos
1. overpass.js: `consultar(buscar, {sul,oeste,norte,leste})` faz POST em `https://overpass-api.de/api/interpreter`, corpo `data=` + consulta, com o mesmo User-Agent da T03. Consulta: `[out:json][timeout:90];(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link|unclassified|residential|living_street|service)$"](bbox);nwr["amenity"="hospital"](bbox););out body center;>;out skel qt;` trocando (bbox) por (sul,oeste,norte,leste). Falha dá 502.
2. Limite a área: interseção da bbox da cidade com um quadrado de 15 km centrado em lat/lon.
3. importar.js (função pura): `converter(json)` -> {nos:[{id,lat,lon}], trechos:[{de,para,metros,segundos,nome}], hospitais:[{osm_id,nome,lat,lon}]}. Um trecho por par de nós consecutivos. Só retorne nós usados em trechos.
4. metros com haversine; segundos = metros / (km/h / 3.6). km/h: motorway 90, trunk 70, primary 50, secondary 45, tertiary 40, unclassified e residential 30, living_street 15, service 20; _link igual ao principal; maxspeed só numérico prevalece.
5. Sentido: oneway yes|1|true ou junction=roundabout: só na ordem dos nós; oneway=-1: só o inverso; senão, os dois.
6. Hospitais: osm_id = 'tipo/id'; lat/lon do nó ou de center; sem name: 'Hospital sem nome'. Um elemento pode se repetir na resposta: deduplique.
7. `POST /cidades/:id/importar`, numa transação: preserve o estado dos trechos por (de,para), apague nos e trechos da cidade e insira os novos. Hospital: insira se osm_id novo (capacidade null); se existir, mantenha capacidade e ocupacao. Grave importada_em. Responda {nos,trechos,hospitais} com as contagens.
8. Botão 'Importar ruas' desabilitado durante a chamada; ao terminar, mostre as contagens e recarregue os hospitais.

## Testes
Fixture pequeno com via de mão dupla, mão única, oneway=-1, rotatória e hospital. Confira sentidos, reimportação sem duplicar e 502 sem gravar.

## Conferir na tela
Importar uma cidade pequena: aparecem as contagens e os hospitais do mapa.

---

# T11: Rota no mapa
Depende: T06
Arquivos: src/servicos/roteamento.js, src/rotas/rota.js, src/server.js, public/js/rota.js, public/js/principal.js, test/roteamento.test.js

## Passos
1. roteamento.js: `obterGrafo(db,cidadeId)` -> {grafo, componente}, usando criarGrafo e maiorComponente, em cache `WeakMap<db, Map<cidadeId, ...>>`. `invalidar(db,cidadeId)` limpa.
2. `noDe(db,cidadeId,{lat,lon})` usa noMaisProximo na componente; null lança ErroHttp(422,'Ponto fora da malha viária'). Cidade sem ruas: 422 'Importe as ruas primeiro'.
3. `rota(db,cidadeId,de,para)` usa aEstrela e devolve {nos, pontos:[{lat,lon}], segundos, metros} ou null.
4. Rota `POST /cidades/:id/rota` com {de,para}; sem caminho dá 422.
5. Chame invalidar ao fim da importação (T06).
6. rota.js: botão 'Testar rota'; dois cliques desenham L.polyline e mostram 'X min, Y km'.

## Testes
Grafo gravado no banco: rota correta, ponto distante 422, cache atualizado após invalidar.

## Conferir na tela
A linha segue as ruas e respeita a mão única.

---

# T12: Ambulâncias
Depende: T05
Arquivos: src/rotas/ambulancias.js, src/server.js, public/js/ambulancias.js, public/js/principal.js, test/ambulancias.test.js

## Passos
1. `GET /cidades/:id/ambulancias` (join com base), devolvendo {id,base_id,estado,lat,lon}.
2. `POST /bases/:id/ambulancias` sem corpo: cria na posição da base, 'disponivel', responde 201. Base inexistente dá 404.
3. No popup da base, botão 'Adicionar ambulância'.
4. Marcadores em camada própria, cor por estado (verde disponivel, vermelho atendendo, amarelo retornando). Exporte `recarregarAmbulancias()`.

## Testes
criação, listagem só da cidade, 404.

## Conferir na tela
Criar duas ambulâncias numa base e ver ambas no painel com o estado.

---

# T13: Ocorrência
Depende: T05
Arquivos: src/rotas/ocorrencias.js, src/server.js, public/js/ocorrencias.js, public/js/principal.js, test/ocorrencias.test.js

## Passos
1. `POST /cidades/:id/ocorrencias` com {lat,lon,urgencia,descricao}; urgencia alta|media|baixa; descricao até 200 caracteres. Responde 201.
2. `GET /cidades/:id/ocorrencias` mais recentes primeiro.
3. Botão 'Nova ocorrência': clique no mapa abre formulário com urgência e descrição. Não peça nome nem documento.
4. Lista no painel com urgência, estado e descrição (textContent); marcador só das não concluídas e não canceladas. Exporte `recarregarOcorrencias()`.

## Testes
criação, 400 para urgência e descrição inválidas, ordem.

## Conferir na tela
Registrar uma ocorrência e vê-la na lista e no mapa.

---

# T14: Escolher ambulância
Depende: T11, T12, T13
Arquivos: src/servicos/despacho.js, src/rotas/ocorrencias.js, public/js/ocorrencias.js, test/despacho.test.js

## Passos
1. `sugerir(db,ocorrenciaId)`: para cada ambulância disponivel da cidade, calcule rota(db, cidade, ambulancia, ocorrencia); devolva a de menor segundos como {ambulancia, rota} ou null. Ignore as sem caminho.
2. `despachar(db,ocorrenciaId)` numa transação: só de 'registrada' ou 'pendente' (senão 409). Sem ambulância disponível: estado 'pendente' e devolva {pendente:true}. Há disponíveis mas nenhuma com caminho: 422, sem mudar nada.
3. Ao despachar: insira atendimento (rota_ida = JSON da rota, seg_ida), ambulância 'atendendo', ocorrência 'despachada'. Devolva {atendimento_id, ambulancia_id, rota_ida}.
4. `POST /ocorrencias/:id/sugerir` e `/despachar`.
5. Na lista, botão 'Despachar' mostra a sugestão (rota e tempo) e pede confirmação no painel.

## Testes
Vence o menor tempo mesmo mais longe em linha reta; ocupada não é escolhida; despachar duas vezes dá 409; sem livre vira pendente.

## Conferir na tela
Despachar e ver a rota e a ambulância ficar vermelha.

---

# T15: Escolher hospital
Depende: T14
Arquivos: src/servicos/despacho.js, public/js/ocorrencias.js, test/despacho.test.js

## Passos
1. `escolherHospital(db,ocorrencia)`: elegíveis = capacidade não nula e ocupacao < capacidade. Menor segundos a partir da ocorrência; devolva {hospital, rota} ou null.
2. Em despachar, grave hospital_id, rota_hospital e seg_hospital na mesma transação.
3. Sem hospital: despache assim mesmo, hospital_id null, e devolva aviso 'Nenhum hospital com vaga'.
4. No painel, mostre hospital, tempo e o aviso.

## Testes
Lotado e sem capacidade ignorados; hospital criado depois da primeira consulta é escolhido; sem hospital devolve aviso.

## Conferir na tela
A segunda rota aparece em outra cor até o hospital.

---

# T16: Estados e animação
Depende: T15
Arquivos: src/servicos/despacho.js, src/rotas/atendimentos.js, src/server.js, public/js/animacao.js, public/js/principal.js, test/estados.test.js

## Passos
1. `avancar(db,atendimentoId)` em transação: despachada->no_local (ambulância vai para o ponto da ocorrência); no_local->em_transporte (se hospital_id null, tente escolher; sem vaga, 409); em_transporte->concluida (ambulância na posição do hospital, 'retornando'). Outro estado: 409.
2. Ao concluir, calcule a rota do hospital até a base e devolva como rota_retorno (null se não houver).
3. `POST /atendimentos/:id/avancar` e `POST /ambulancias/:id/chegou` (retornando -> disponivel, posição da base; outro estado 409).
4. `GET /cidades/:id/atendimentos?ativos=1` com estado e rotas, para retomar após recarregar.
5. animacao.js: `animar(marcador, rota, fator=30)` move por interpolação com requestAnimationFrame e devolve {promessa, cancelar, noAtual()}. Sequência: rota_ida, avancar, avancar, rota_hospital, avancar, rota_retorno, chegou. Sem rota_retorno, chame chegou direto.

## Testes
Fluxo completo pela API; transições inválidas dão 409.

## Conferir na tela
Uma ocorrência vai até concluída e a ambulância volta verde à base.

---

# T17: Vagas
Depende: T16
Arquivos: src/servicos/despacho.js, src/rotas/ocorrencias.js, src/rotas/locais.js, public/js/locais.js, public/js/ocorrencias.js, test/vagas.test.js

## Passos
1. Ao gravar hospital_id (despacho ou avancar), faça `UPDATE hospital SET ocupacao=ocupacao+1 WHERE id=? AND ocupacao<capacidade` e confira changes=1; senão escolha outro.
2. `POST /ocorrencias/:id/cancelar`: de registrada, pendente, despachada ou no_local. Devolve a vaga reservada e põe a ambulância 'retornando' com rota_retorno; outro estado 409.
3. `POST /hospitais/:id/liberar`: ocupacao-1; em zero dá 409.
4. Botões Cancelar (ocorrência) e Liberar vaga (popup do hospital). Cancelar também para a animação.

## Testes
Última vaga não é reservada duas vezes; cancelar devolve a vaga; liberar em zero dá 409.

## Conferir na tela
A contagem do hospital muda no despacho, no cancelamento e ao liberar.

---

# T18: Estado das vias
Depende: T11
Arquivos: src/rotas/trechos.js, src/server.js, public/js/vias.js, public/js/principal.js, test/trechos.test.js

## Passos
1. `GET /cidades/:id/trechos?lat=&lon=`: trecho cujo segmento está mais perto do ponto (projeção em plano local), até 50 m; senão 404. Devolva {id,nome,estado,de:{lat,lon},para:{lat,lon}}.
2. `GET /cidades/:id/trechos?estado=alterados`: lista dos não livres.
3. `PATCH /trechos/:id` {estado}: atualize o par (de,para) e (para,de) da mesma cidade e chame invalidar. Estado inválido 400.
4. Botão 'Editar via': clique mostra o trecho e as três opções. Desenhe congestionado em laranja e bloqueado em vermelho.

## Testes
PATCH altera os dois sentidos; rota seguinte desvia; 400 e 404.

## Conferir na tela
Bloquear um trecho da rota de teste faz a nova rota desviar.

---

# T19: Recalcular rota
Depende: T16, T18
Arquivos: src/servicos/despacho.js, src/rotas/atendimentos.js, public/js/animacao.js, public/js/vias.js, test/recalculo.test.js

## Passos
1. `recalcular(db,atendimentoId,noAtual)`: destino é o último nó de rota_ida (se despachada) ou de rota_hospital (se em_transporte). Calcule aEstrela de noAtual ao destino.
2. Grave e devolva a nova rota. Sem caminho: 422 'Sem rota alternativa', mantendo a antiga. Na fase de ida, recalcule também rota_hospital.
3. `POST /atendimentos/:id/recalcular` {noAtual}; nó inexistente 400.
4. Após PATCH de via, o front recalcula cada animação ativa com noAtual(), cancela e anima a nova rota a partir desse nó.
5. Com 422, pare a animação e avise; tente de novo na próxima mudança de via. O retorno à base também é recalculado, usando POST /cidades/:id/rota.

## Testes
Bloqueio à frente gera rota que parte de noAtual e não usa o trecho; sem alternativa dá 422.

## Conferir na tela
Bloquear a via à frente da ambulância: ela desvia sem voltar ao início.

---

# T20: Fila de ocorrências
Depende: T16
Arquivos: src/servicos/fila-ocorrencias.js, src/rotas/atendimentos.js, public/js/animacao.js, test/fila.test.js

## Passos
1. `proximaPendente(db,cidadeId)`: ordem alta, media, baixa; empate por criada_em e id.
2. `atenderFila(db,cidadeId)`: despache a primeira; se der 422, tente a seguinte.
3. Em /ambulancias/:id/chegou, após liberar, chame atenderFila e devolva {despacho} (ou null).
4. O front anima o despacho recebido e atualiza a lista.

## Testes
Alta passa à frente de média mais antiga; duas altas por chegada; fila vazia devolve null.

## Conferir na tela
Com uma só ambulância e duas ocorrências, a segunda é atendida quando ela volta.

---

# T21: Editar e remover
Depende: T17
Arquivos: src/rotas/cidades.js, src/rotas/locais.js, src/rotas/ambulancias.js, public/js/cidades.js, public/js/locais.js, public/js/ambulancias.js, test/remocao.test.js

## Passos
1. `PATCH` de nome em /cidades/:id, /bases/:id e /hospitais/:id.
2. `DELETE` em cidades, bases, hospitais e ambulancias: 204. Ambulância fora de 'disponivel' ou hospital ligado a atendimento: 409. Base com ambulância que tem atendimento: 409.
3. Remover cidade: se houver ocorrência despachada, no_local ou em_transporte, 409. Senão, numa transação, apague antes os atendimentos, depois a cidade (o resto cai em cascata) e chame invalidar.
4. Botões de editar e remover nos popups, com confirmação dentro do painel.

## Testes
Cada 409; remoção de cidade com histórico não deixa órfãos (PRAGMA foreign_key_check vazio).

## Conferir na tela
Remover uma base de teste e uma cidade de teste; somem do mapa.

---

# T22: Troca de cidade
Depende: T20, T21
Arquivos: public/js/*.js

## Passos
1. Cada módulo registra aoTrocarCidade: limpa sua camada, lista e modo de clique.
2. Cancele animações ao trocar; ao voltar, retome pelos atendimentos ativos.
3. Descarte respostas que chegam depois da troca (compare o id da cidade).
4. Só um modo de clique ativo por vez (base, hospital, ocorrência, rota, via).

## Testes
npm run check.

## Conferir na tela
Alternar entre duas cidades cinco vezes: nada duplica nem se mistura.

---

# T23: Teste com duas cidades
Depende: T22
Arquivos: test/fluxo.test.js

## Passos
1. Crie duas cidades com grafos fixos distintos direto no banco.
2. Pela API, em cada uma: base, ambulância, hospital, ocorrência, despacho, três avanços e chegou.
3. Verifique que nenhuma listagem de uma cidade traz dados da outra.
4. Corrija só o que o teste revelar.

## Testes
O próprio fluxo.test.js.

## Conferir na tela
Não se aplica.

---

# T24: Cobertura
Depende: T11, T17
Arquivos: src/grafo/cobertura.js, src/rotas/cobertura.js, src/server.js, public/js/cobertura.js, public/js/principal.js, test/cobertura.test.js

## Passos
1. `cobertura(grafo, origens, limite)` (pura): Dijkstra com várias origens no grafo invertido (tempo do nó até o hospital). Devolva {semAcesso:[ids], acimaDoLimite:[ids], total}.
2. `GET /cidades/:id/cobertura?limite=900` em segundos; origens = nós dos hospitais elegíveis; devolva pontos {lat,lon} e total.
3. Botão 'Cobertura' liga e desliga círculos: vermelho sem acesso, laranja acima do limite. Use `preferCanvas`.

## Testes
Grafo com ilha, mão única e nó distante; sem hospital, todos sem acesso.

## Conferir na tela
Os pontos mudam ao bloquear a ligação de um bairro.

---

# T25: Histórico
Depende: T17
Arquivos: src/rotas/historico.js, src/server.js, public/js/historico.js, public/js/principal.js, test/historico.test.js

## Passos
1. `GET /cidades/:id/historico?pagina=1`: concluidas e canceladas com urgencia, descricao, estado, criada_em, ambulancia_id, hospital, seg_ida, seg_hospital; 20 por página, recentes primeiro; devolva {itens,total}.
2. Seção recolhível no painel, com tempos em minutos e botões anterior e próxima.

## Testes
Paginação, ordem e exclusão das ativas.

## Conferir na tela
Uma ocorrência concluída aparece com os tempos.

---

# T26: Desempenho e aviso
Depende: T23
Arquivos: scripts/medir.js, public/index.html, public/estilo.css

## Passos
1. medir.js: abra o banco, pegue a cidade com mais nós, sorteie 20 pares na maior componente e imprima média e máximo de aEstrela em ms, além do tempo de obterGrafo.
2. Se um despacho passar de 2 s, otimize o ponto medido e meça de novo.
3. Confira que o aviso 'Simulação acadêmica. Emergência real: ligue 192.' fica visível em 400 px.

## Testes
npm run check.

## Conferir na tela
Aviso visível no celular e no computador.

---

# T27: Revisão e README
Depende: T24, T25, T26
Arquivos: README.md, docs/ESCOPO.md, test/

## Passos
1. Para cada item de 'Pronto quando' em docs/ESCOPO.md, aponte o teste que o cobre; crie o que faltar e marque.
2. README: instalar, rodar, fluxo de uso, limites do Nominatim, Overpass e tiles, até 60 linhas.
3. Faça `rm -rf node_modules && npm ci && npm run check`.

## Testes
Todos verdes.

## Conferir na tela
Seguir o README do zero funciona.
