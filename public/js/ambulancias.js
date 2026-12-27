import { mapa } from './mapa.js';

const camadaAmbulancias = L.layerGroup().addTo(mapa);
let cidadeAtualId = null;

const ROTULO_ESTADO = {
  disponivel: 'disponível',
  atendendo: 'atendendo',
  retornando: 'retornando',
};

function iconeAmbulancia(estado) {
  return L.divIcon({
    className: `icone-mapa icone-ambulancia icone-amb-${estado}`,
    html: 'A',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

function criarPopupAmbulancia(amb) {
  const el = document.createElement('div');
  const titulo = document.createElement('strong');
  titulo.textContent = `Ambulância #${amb.id}`;
  const estado = document.createElement('p');
  estado.className = 'msg-popup';
  estado.textContent = `Estado: ${ROTULO_ESTADO[amb.estado] ?? amb.estado}`;
  const base = document.createElement('p');
  base.className = 'msg-popup';
  base.textContent = `Base: ${amb.base_nome}`;
  el.append(titulo, estado, base);
  return el;
}

async function carregarAmbulancias(cidadeId) {
  camadaAmbulancias.clearLayers();
  if (!cidadeId) return;

  try {
    const resposta = await fetch(`/api/cidades/${cidadeId}/ambulancias`);
    if (!resposta.ok) return;
    const ambulancias = await resposta.json();
    if (!Array.isArray(ambulancias)) return;

    for (const amb of ambulancias) {
      if (!Number.isFinite(amb.lat) || !Number.isFinite(amb.lon)) continue;
      L.marker([amb.lat, amb.lon], { icon: iconeAmbulancia(amb.estado) })
        .bindPopup(() => criarPopupAmbulancia(amb))
        .addTo(camadaAmbulancias);
    }
  } catch {
    // Falha silenciosa no recarregamento de marcadores
  }
}

document.addEventListener('cidadeSelecionada', (evento) => {
  cidadeAtualId = evento.detail?.id ?? null;
  carregarAmbulancias(cidadeAtualId);
});

document.addEventListener('ambulanciasAtualizadas', () => {
  carregarAmbulancias(cidadeAtualId);
});
