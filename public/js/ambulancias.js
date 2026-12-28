import { mapa } from './mapa.js';

const camadaAmbulancias = L.layerGroup().addTo(mapa);
let cidadeAtualId = null;
let sequenciaCarga = 0;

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
  const remover = document.createElement('button');
  remover.type = 'button';
  remover.textContent = 'Remover ambulância';
  const confirmar = document.createElement('button');
  confirmar.type = 'button';
  confirmar.textContent = 'Confirmar remoção';
  confirmar.hidden = true;
  const manter = document.createElement('button');
  manter.type = 'button';
  manter.textContent = 'Manter';
  manter.hidden = true;
  const mensagem = document.createElement('p');
  mensagem.className = 'msg-popup';
  remover.addEventListener('click', () => {
    mensagem.textContent = 'Remover esta ambulância?';
    remover.hidden = true;
    confirmar.hidden = false;
    manter.hidden = false;
  });
  manter.addEventListener('click', () => {
    mensagem.textContent = '';
    remover.hidden = false;
    confirmar.hidden = true;
    manter.hidden = true;
  });
  confirmar.addEventListener('click', async () => {
    confirmar.disabled = true;
    try {
      const resposta = await fetch(`/api/ambulancias/${amb.id}`, { method: 'DELETE' });
      const dados = await resposta.json().catch(() => null);
      if (!resposta.ok) {
        mensagem.textContent = dados?.erro || 'Não foi possível remover a ambulância.';
        return;
      }
      document.dispatchEvent(new CustomEvent('ambulanciasAtualizadas'));
    } catch {
      mensagem.textContent = 'Não foi possível conectar ao servidor.';
    } finally {
      confirmar.disabled = false;
    }
  });
  el.append(titulo, estado, base, remover, confirmar, manter, mensagem);
  return el;
}

async function carregarAmbulancias(cidadeId) {
  const sequencia = ++sequenciaCarga;
  camadaAmbulancias.clearLayers();
  if (!cidadeId) return;

  try {
    const resposta = await fetch(`/api/cidades/${cidadeId}/ambulancias`);
    if (!resposta.ok) return;
    const ambulancias = await resposta.json();
    if (sequencia !== sequenciaCarga || cidadeId !== cidadeAtualId || !Array.isArray(ambulancias)) return;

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
