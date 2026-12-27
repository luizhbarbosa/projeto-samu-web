import { mapa } from './mapa.js';

const camadaRotas = L.layerGroup().addTo(mapa);
const camadaAmbulancias = L.layerGroup().addTo(mapa);
const marcadores = new Map();
const icone = L.divIcon({
  className: 'icone-mapa icone-ambulancia icone-amb-atendendo',
  html: 'A',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

function marcador(id, ponto) {
  let item = marcadores.get(id);
  if (!item) {
    item = L.marker([ponto.lat, ponto.lon], { icon: icone }).addTo(camadaAmbulancias);
    marcadores.set(id, item);
  }
  item.setLatLng([ponto.lat, ponto.lon]);
  return item;
}

export function animarRota(ambulanciaId, pontos, segundos) {
  if (!Array.isArray(pontos) || pontos.length === 0) return Promise.resolve();
  const primeiro = pontos[0];
  marcador(ambulanciaId, primeiro);
  L.polyline(pontos.map((ponto) => [ponto.lat, ponto.lon]), {
    color: '#7c3aed',
    weight: 4,
    opacity: 0.75,
  }).addTo(camadaRotas);
  const duracao = Math.max(0, Number(segundos) || 0) * 1000 / 30;
  if (duracao === 0 || pontos.length === 1) {
    marcador(ambulanciaId, pontos.at(-1));
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const inicio = performance.now();
    function quadro(agora) {
      const progresso = Math.min(1, (agora - inicio) / duracao);
      const trecho = progresso * (pontos.length - 1);
      const indice = Math.min(pontos.length - 2, Math.floor(trecho));
      const fracao = progresso === 1 ? 1 : trecho - indice;
      const de = pontos[indice];
      const para = pontos[Math.min(indice + 1, pontos.length - 1)];
      marcador(ambulanciaId, {
        lat: de.lat + (para.lat - de.lat) * fracao,
        lon: de.lon + (para.lon - de.lon) * fracao,
      });
      if (progresso < 1) requestAnimationFrame(quadro);
      else resolve();
    }
    requestAnimationFrame(quadro);
  });
}

async function avancar(atendimentoId) {
  const resposta = await fetch(`/api/atendimentos/${atendimentoId}/avancar`, { method: 'POST' });
  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok) throw new Error(dados?.erro || 'Não foi possível avançar o atendimento.');
  return dados;
}

async function finalizarRetorno(dados) {
  await animarRota(dados.ambulancia_id, dados.rota_retorno, dados.seg_retorno);
  const resposta = await fetch(`/api/ambulancias/${dados.ambulancia_id}/chegou`, { method: 'POST' });
  const corpo = await resposta.json().catch(() => null);
  if (!resposta.ok) throw new Error(corpo?.erro || 'Não foi possível liberar a ambulância.');
  marcador(dados.ambulancia_id, { lat: corpo.lat, lon: corpo.lon });
  document.dispatchEvent(new CustomEvent('ambulanciasAtualizadas'));
  return corpo;
}

export async function continuarAtendimento(atendimentoId, aoAtualizar = () => {}) {
  const transporte = await avancar(atendimentoId);
  aoAtualizar(transporte.estado);
  if (transporte.estado !== 'em_transporte') throw new Error('Estado inesperado ao iniciar o transporte.');
  await animarRota(transporte.ambulancia_id, transporte.rota, transporte.segundos);
  const concluido = await avancar(atendimentoId);
  aoAtualizar(concluido.estado);
  if (concluido.estado !== 'concluida') throw new Error('Estado inesperado ao concluir o transporte.');
  await finalizarRetorno(concluido);
  aoAtualizar('disponivel');
}

export async function iniciarAnimacaoAtendimento(despacho, aoAtualizar = () => {}) {
  await animarRota(despacho.ambulancia_id, despacho.rota_ida, despacho.seg_ida);
  const chegada = await avancar(despacho.atendimento_id);
  aoAtualizar(chegada.estado);
  if (chegada.estado !== 'no_local') throw new Error('Estado inesperado ao chegar à ocorrência.');
  await continuarAtendimento(despacho.atendimento_id, aoAtualizar);
}

document.addEventListener('cidadeSelecionada', () => {
  camadaRotas.clearLayers();
  camadaAmbulancias.clearLayers();
  marcadores.clear();
});
