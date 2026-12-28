# SAMU Rotas

Simulação acadêmica de despacho de ambulâncias sobre ruas do OpenStreetMap.
Não use em emergências reais. Ligue 192.

## Instalação e execução

Requer Node.js 22.13 ou superior.

```bash
npm ci
npm start
```

Abra `http://localhost:3000`. O banco SQLite é criado em `data/samu.db`;
para usar outro caminho, defina `SAMU_DB` antes de iniciar.

## Fluxo de uso

1. Busque uma cidade, adicione o resultado e selecione a cidade salva.
2. Clique em **Importar** para carregar ruas e hospitais próximos.
3. Cadastre uma base e um hospital com capacidade; no popup da base, crie ambulâncias.
4. Registre uma ocorrência e clique em **Despachar**. A simulação percorre a rota,
   leva o atendimento ao hospital elegível e retorna a ambulância à base.
5. Use **Editar via** para bloquear ou congestionar ruas; rotas ativas são recalculadas.
   Ocorrências sem ambulância ficam na fila por urgência.
6. **Cobertura hospitalar** destaca nós sem acesso ou acima de 15 minutos.
   O **Histórico de atendimentos** mostra ocorrências concluídas e canceladas.

## Limites dos serviços OpenStreetMap

- **Nominatim:** busca acionada pelo usuário, sem autocompletar; este app limita a
  uma requisição por segundo, identifica o User-Agent e guarda respostas em cache.
  O serviço público não oferece disponibilidade garantida. [Política de uso](https://operations.osmfoundation.org/policies/nominatim/).
- **Overpass:** instância pública compartilhada e sujeita a carga, espera e recusas
  (por exemplo, HTTP 429/504). A documentação dá como referência ampla até 10 mil
  consultas e 1 GB por dia para uso pontual; para uso recorrente, a recomendação
  da página de instâncias reduz essa referência cem vezes (cerca de 100 consultas
  e 10 MB/dia por app, somados entre usuários). O app consulta área limitada.
  [Orientações de uso](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html)
  e [instâncias públicas](https://wiki.openstreetmap.org/wiki/Overpass_API).
- **Tiles:** o mapa usa os tiles padrão de `tile.openstreetmap.org`, sem garantia
  de serviço. Mantenha a atribuição visível, respeite o cache do navegador e não
  faça download em massa, pré-carregamento ou uso offline. [Política de tiles](https://operations.osmfoundation.org/policies/tiles/).

## Verificação

```bash
npm run check
npm test
```
