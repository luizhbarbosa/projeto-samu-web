import { haversine } from './geo.js';

const VELOCIDADES_KMH = {
  motorway: 90,
  trunk: 70,
  primary: 50,
  secondary: 45,
  tertiary: 40,
  unclassified: 30,
  residential: 30,
  living_street: 15,
  service: 20,
};

function tipoBaseHighway(highway) {
  if (typeof highway !== 'string') return null;
  const base = highway.endsWith('_link') ? highway.slice(0, -5) : highway;
  return Object.hasOwn(VELOCIDADES_KMH, base) ? base : null;
}

function velocidadeKmh(tags) {
  if (tags?.maxspeed !== undefined && tags?.maxspeed !== null) {
    const match = String(tags.maxspeed).trim().match(/^(\d+(?:\.\d+)?)/);
    if (match) {
      const valor = Number(match[1]);
      if (Number.isFinite(valor) && valor > 0) return valor;
    }
  }
  const base = tipoBaseHighway(tags?.highway);
  return base ? VELOCIDADES_KMH[base] : null;
}

/** Converte resposta JSON da Overpass em {nos, trechos, hospitais}. */
export function converterOsm(dados) {
  const elementos = Array.isArray(dados?.elements) ? dados.elements : [];
  const mapaNos = new Map();
  const nosUsados = new Set();
  const trechos = [];
  const hospitais = [];

  for (const el of elementos) {
    if (el.type === 'node' && Number.isFinite(el.lat) && Number.isFinite(el.lon)) {
      mapaNos.set(el.id, { id: el.id, lat: el.lat, lon: el.lon });
    }
  }

  for (const el of elementos) {
    const tags = el.tags ?? {};

    if (tags.amenity === 'hospital' && (el.type === 'node' || el.type === 'way')) {
      const coord = el.type === 'node' ? el : el.center;
      if (coord && Number.isFinite(coord.lat) && Number.isFinite(coord.lon)) {
        hospitais.push({
          osm_id: `${el.type}/${el.id}`,
          nome: typeof tags.name === 'string' && tags.name.trim() ? tags.name.trim() : 'Hospital sem nome',
          lat: coord.lat,
          lon: coord.lon,
        });
      }
    }

    if (el.type !== 'way' || !tipoBaseHighway(tags.highway) || !Array.isArray(el.nodes) || el.nodes.length < 2) {
      continue;
    }

    const kmh = velocidadeKmh(tags);
    const ms = kmh / 3.6;
    const nome = typeof tags.name === 'string' && tags.name.trim() ? tags.name.trim() : null;
    const oneway = String(tags.oneway ?? '');
    const soIda = oneway === 'yes' || oneway === '1' || oneway === 'true' || tags.junction === 'roundabout';
    const soVolta = oneway === '-1';

    for (let i = 0; i < el.nodes.length - 1; i++) {
      const deId = el.nodes[i];
      const paraId = el.nodes[i + 1];
      if (deId === paraId) continue;
      const a = mapaNos.get(deId);
      const b = mapaNos.get(paraId);
      if (!a || !b) continue;

      nosUsados.add(deId);
      nosUsados.add(paraId);
      const metros = haversine(a, b);
      const segundos = metros / ms;

      if (soIda) {
        trechos.push({ de: deId, para: paraId, metros, segundos, nome });
      } else if (soVolta) {
        trechos.push({ de: paraId, para: deId, metros, segundos, nome });
      } else {
        trechos.push({ de: deId, para: paraId, metros, segundos, nome });
        trechos.push({ de: paraId, para: deId, metros, segundos, nome });
      }
    }
  }

  const nos = [...nosUsados].map((id) => mapaNos.get(id));
  return { nos, trechos, hospitais };
}
