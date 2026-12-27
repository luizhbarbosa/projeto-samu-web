const URL_OVERPASS = 'https://overpass-api.de/api/interpreter';
const USER_AGENT = 'SAMU-Rotas/0.1 (simulacao academica)';
const MEIO_LADO_KM = 7.5;
const KM_POR_GRAU_LAT = 111.32;

function erro502(mensagem) {
  const erro = new Error(mensagem);
  erro.status = 502;
  return erro;
}

/** Limita a bounding box da cidade a no máximo 15x15 km em torno do centro. */
export function limitarBbox(cidade) {
  const lat = Number(cidade.lat);
  const lon = Number(cidade.lon);
  const dLat = MEIO_LADO_KM / KM_POR_GRAU_LAT;
  const cosLat = Math.max(Math.abs(Math.cos((lat * Math.PI) / 180)), 0.01);
  const dLon = MEIO_LADO_KM / (KM_POR_GRAU_LAT * cosLat);

  const temBbox = [cidade.sul, cidade.oeste, cidade.norte, cidade.leste].every(
    (v) => v !== null && v !== undefined && Number.isFinite(Number(v)),
  );

  if (!temBbox) {
    return {
      sul: lat - dLat,
      oeste: lon - dLon,
      norte: lat + dLat,
      leste: lon + dLon,
    };
  }

  return {
    sul: Math.max(Number(cidade.sul), lat - dLat),
    oeste: Math.max(Number(cidade.oeste), lon - dLon),
    norte: Math.min(Number(cidade.norte), lat + dLat),
    leste: Math.min(Number(cidade.leste), lon + dLon),
  };
}

export function montarConsultaOverpass(bbox) {
  const caixa = `${bbox.sul},${bbox.oeste},${bbox.norte},${bbox.leste}`;
  return [
    '[out:json][timeout:60];',
    `way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service)(_link)?$"](${caixa})->.vias;`,
    '.vias out body;',
    '.vias >; out skel qt;',
    `node["amenity"="hospital"](${caixa});`,
    `way["amenity"="hospital"](${caixa});`,
    'out center;',
  ].join('\n');
}

export function criarClienteOverpass({ fetchImpl = fetch, url = URL_OVERPASS } = {}) {
  return async function consultarOverpass(cidade) {
    const bbox = limitarBbox(cidade);
    const query = montarConsultaOverpass(bbox);

    let resposta;
    try {
      resposta = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': USER_AGENT,
        },
        body: new URLSearchParams({ data: query }).toString(),
      });
    } catch {
      throw erro502('Falha ao consultar a Overpass API.');
    }

    if (!resposta.ok) {
      throw erro502('Falha ao consultar a Overpass API.');
    }

    let dados;
    try {
      dados = await resposta.json();
    } catch {
      throw erro502('Resposta inválida da Overpass API.');
    }

    if (!dados || !Array.isArray(dados.elements)) {
      throw erro502('Resposta inválida da Overpass API.');
    }

    return dados;
  };
}

export const consultarOverpass = criarClienteOverpass();
