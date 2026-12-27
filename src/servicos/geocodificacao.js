const URL_NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const USER_AGENT = 'SAMU-Rotas/0.1 (simulacao academica)';

function erroHttp(status, mensagem) {
  const erro = new Error(mensagem);
  erro.status = status;
  return erro;
}

function normalizarResultado(item) {
  const [sul, norte, oeste, leste] = (item.boundingbox ?? []).map(Number);
  return {
    nome: item.display_name,
    lat: Number(item.lat),
    lon: Number(item.lon),
    sul,
    oeste,
    norte,
    leste,
  };
}

export function criarGeocodificador({
  fetchImpl = fetch,
  intervaloMs = 1000,
  esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  agora = () => Date.now(),
} = {}) {
  const cache = new Map();
  let ultimaRequisicao = -Infinity;
  let fila = Promise.resolve();

  async function buscar(consulta) {
    const termo = String(consulta ?? '').trim();
    if (!termo) throw erroHttp(400, 'Informe o nome da cidade.');

    const chave = termo.toLowerCase();
    if (cache.has(chave)) return cache.get(chave);

    const executar = async () => {
      if (cache.has(chave)) return cache.get(chave);

      const falta = intervaloMs - (agora() - ultimaRequisicao);
      if (falta > 0) await esperar(falta);
      ultimaRequisicao = agora();

      const params = new URLSearchParams({
        q: termo,
        format: 'jsonv2',
        countrycodes: 'br',
        limit: '5',
      });

      let resposta;
      try {
        resposta = await fetchImpl(`${URL_NOMINATIM}?${params}`, {
          headers: { 'User-Agent': USER_AGENT },
        });
      } catch {
        throw erroHttp(502, 'Falha ao consultar o serviço de geocodificação.');
      }

      if (!resposta.ok) {
        throw erroHttp(502, 'Falha ao consultar o serviço de geocodificação.');
      }

      let dados;
      try {
        dados = await resposta.json();
      } catch {
        throw erroHttp(502, 'Resposta inválida do serviço de geocodificação.');
      }

      if (!Array.isArray(dados)) {
        throw erroHttp(502, 'Resposta inválida do serviço de geocodificação.');
      }

      const resultado = dados.map(normalizarResultado);
      cache.set(chave, resultado);
      return resultado;
    };

    const promessa = fila.then(executar);
    fila = promessa.catch(() => {});
    return promessa;
  }

  return { buscar };
}

const geocodificadorPadrao = criarGeocodificador();
export const buscarCidades = (consulta) => geocodificadorPadrao.buscar(consulta);
