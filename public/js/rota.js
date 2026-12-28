import { mapa } from './mapa.js';
import { registrarModoMapa } from './modos-mapa.js';

const btnModoRota = document.querySelector('#btn-modo-rota');
const statusRota = document.querySelector('#status-rota');
const tipoLocalSelect = document.querySelector('#tipo-local');

const camadaRota = L.layerGroup().addTo(mapa);
let cidadeAtualId = null;
let modoRota = false;
let pontoOrigem = null;
let sequenciaBusca = 0;

function mostrarStatus(mensagem) {
  if (statusRota) statusRota.textContent = mensagem;
}

function formatarTempo(segundos) {
  const total = Math.round(segundos);
  const min = Math.floor(total / 60);
  const seg = total % 60;
  return min > 0 ? `${min} min ${seg} s` : `${seg} s`;
}

function limparRota() {
  camadaRota.clearLayers();
  pontoOrigem = null;
}

function atualizarModoRota(ativo) {
  modoRota = ativo;
  if (btnModoRota) {
    btnModoRota.textContent = ativo ? 'Modo Rota: ligado' : 'Modo Rota: desligado';
    btnModoRota.setAttribute('aria-pressed', String(ativo));
  }
  limparRota();
  if (ativo) {
    if (tipoLocalSelect && tipoLocalSelect.value) {
      tipoLocalSelect.value = '';
      tipoLocalSelect.dispatchEvent(new Event('change'));
    }
    mostrarStatus('Clique no mapa para escolher a origem.');
  } else {
    mostrarStatus('');
  }
}

const controlarModoRota = registrarModoMapa('rota', atualizarModoRota);
const definirModoRota = (ativo) => controlarModoRota(ativo);

document.addEventListener('cidadeSelecionada', (evento) => {
  cidadeAtualId = evento.detail?.id ?? null;
  if (evento.detail?.mudou !== false) {
    sequenciaBusca += 1;
    definirModoRota(false);
    limparRota();
    mostrarStatus('');
  }
});

if (tipoLocalSelect) {
  tipoLocalSelect.addEventListener('change', () => {
    if (tipoLocalSelect.value && modoRota) definirModoRota(false);
  });
}

if (btnModoRota) {
  btnModoRota.addEventListener('click', () => {
    if (!modoRota && !cidadeAtualId) {
      mostrarStatus('Selecione uma cidade salva primeiro.');
      return;
    }
    definirModoRota(!modoRota);
  });
}

mapa.on('click', async (evento) => {
  if (!modoRota) return;
  if (!cidadeAtualId) {
    mostrarStatus('Selecione uma cidade salva primeiro.');
    return;
  }

  const ponto = { lat: evento.latlng.lat, lon: evento.latlng.lng };
  if (!pontoOrigem) {
    limparRota();
    pontoOrigem = ponto;
    L.circleMarker([ponto.lat, ponto.lon], { radius: 6, color: '#15803d', fillOpacity: 1 }).addTo(camadaRota);
    mostrarStatus('Origem definida. Clique no destino.');
    return;
  }

  const de = pontoOrigem;
  const para = ponto;
  const cidadeId = cidadeAtualId;
  const sequencia = ++sequenciaBusca;
  pontoOrigem = null;
  L.circleMarker([para.lat, para.lon], { radius: 6, color: '#b91c1c', fillOpacity: 1 }).addTo(camadaRota);
  mostrarStatus('Calculando rota...');

  try {
    const resposta = await fetch(`/api/cidades/${cidadeAtualId}/rota`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ de, para }),
    });
    const dados = await resposta.json().catch(() => null);
    if (cidadeId !== cidadeAtualId || sequencia !== sequenciaBusca) return;
    if (!resposta.ok) {
      mostrarStatus(dados?.erro || 'Não foi possível calcular a rota.');
      return;
    }
    const coords = dados.pontos.map((p) => [p.lat, p.lon]);
    L.polyline(coords, { color: '#1d4ed8', weight: 5 }).addTo(camadaRota);
    const km = (dados.metros / 1000).toFixed(2);
    mostrarStatus(`Tempo estimado: ${formatarTempo(dados.segundos)} (${km} km).`);
  } catch {
    mostrarStatus('Não foi possível conectar ao servidor.');
  }
});
