import { mapa } from './mapa.js';

const camadaRotas = L.layerGroup().addTo(mapa);
const camadaAmbulancias = L.layerGroup().addTo(mapa);
const marcadores = new Map();
const atendimentosCancelados = new Set();
const animacoesAtivas = new Map();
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

export function obterPosicaoAmbulancia(id) {
  const item = marcadores.get(Number(id));
  if (!item) return null;
  const posicao = item.getLatLng();
  return { lat: posicao.lat, lon: posicao.lng };
}

export function animarRota(ambulanciaId, pontos, segundos, atendimentoId = null, contexto = null) {
  if (!Array.isArray(pontos) || pontos.length === 0) return Promise.resolve(true);
  return new Promise((resolve) => {
    const estado = { pontos, segundos, inicio: performance.now(), cancelada: false, pausada: false, quadros: 0, resolver: resolve };
    const id = atendimentoId === null ? null : Number(atendimentoId);
    if (id !== null) animacoesAtivas.set(id, estado);
    marcador(ambulanciaId, pontos[0]);
    function desenharRota() {
      L.polyline(estado.pontos.map((ponto) => [ponto.lat, ponto.lon]), {
        color: '#7c3aed', weight: 4, opacity: 0.75,
      }).addTo(camadaRotas);
    }
    desenharRota();
    function quadro(agora) {
      estado.quadros = requestAnimationFrame(quadro);
      if (estado.cancelada || (id !== null && atendimentosCancelados.has(id))) {
        cancelAnimationFrame(estado.quadros);
        if (id !== null && animacoesAtivas.get(id) === estado) animacoesAtivas.delete(id);
        resolve(false);
        return;
      }
      if (estado.pausada) return;
      const duracao = Math.max(0, Number(estado.segundos) || 0) * 1000 / 30;
      const pontosAtuais = estado.pontos;
      const progresso = duracao === 0 ? 1 : Math.min(1, (agora - estado.inicio) / duracao);
      if (pontosAtuais.length === 1) {
        marcador(ambulanciaId, pontosAtuais[0]);
        cancelAnimationFrame(estado.quadros);
        if (id !== null && animacoesAtivas.get(id) === estado) animacoesAtivas.delete(id);
        resolve(true);
        return;
      }
      const trecho = progresso * (pontosAtuais.length - 1);
      const indice = Math.min(pontosAtuais.length - 2, Math.floor(trecho));
      const fracao = progresso === 1 ? 1 : trecho - indice;
      const de = pontosAtuais[indice];
      const para = pontosAtuais[Math.min(indice + 1, pontosAtuais.length - 1)];
      const posicao = pontosAtuais.length === 1 ? de : {
        lat: de.lat + (para.lat - de.lat) * fracao,
        lon: de.lon + (para.lon - de.lon) * fracao,
      };
      marcador(ambulanciaId, posicao);
      if (progresso >= 1) {
        cancelAnimationFrame(estado.quadros);
        if (id !== null && animacoesAtivas.get(id) === estado) animacoesAtivas.delete(id);
        resolve(true);
      }
    }
    estado.quadros = requestAnimationFrame(quadro);
    estado.noAtual = () => {
      const atual = obterPosicaoAmbulancia(ambulanciaId);
      return estado.pontos.reduce((melhor, ponto) => {
        const distancia = (ponto.lat - atual.lat) ** 2 + (ponto.lon - atual.lon) ** 2;
        return !melhor || distancia < melhor.distancia ? { id: ponto.id, distancia } : melhor;
      }, null)?.id ?? null;
    };
    estado.trocarRota = (novaRota, novosSegundos) => {
      if (!Array.isArray(novaRota) || !novaRota.length) return;
      estado.pontos = novaRota;
      estado.segundos = novosSegundos;
      estado.inicio = performance.now();
      marcador(ambulanciaId, novaRota[0]);
      desenharRota();
      if (estado.pausada) {
        estado.pausada = false;
        estado.quadros = requestAnimationFrame(quadro);
      }
    };
    estado.contexto = contexto;
  });
}

export async function recalcularAnimacoesAtivas() {
  for (const [id, estado] of [...animacoesAtivas]) {
    if (!estado.contexto || estado.cancelada) continue;
    try {
      let resposta;
      if (estado.contexto.retorno) {
        const noId = estado.noAtual();
        const de = estado.pontos.find((ponto) => ponto.id === noId);
        resposta = await fetch(`/api/cidades/${estado.contexto.cidadeId}/rota`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ de, para: estado.contexto.destino }),
        });
      } else {
        resposta = await fetch(`/api/atendimentos/${id}/recalcular`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ noAtual: estado.noAtual() }),
        });
      }
      const dados = await resposta.json().catch(() => null);
      if (!resposta.ok) {
        estado.pausada = true;
        cancelAnimationFrame(estado.quadros);
        if (estado.contexto.aoFalhar) estado.contexto.aoFalhar(dados?.erro || 'Sem rota alternativa.');
        continue;
      }
      const novaRota = dados.rota || (dados.pontos || []).map((ponto, indice) => ({ id: dados.nos?.[indice], ...ponto }));
      estado.trocarRota(novaRota, dados.segundos);
    } catch {
      estado.pausada = true;
      cancelAnimationFrame(estado.quadros);
      estado.contexto.aoFalhar?.('Não foi possível recalcular a rota.');
    }
  }
}

export function cancelarAnimacaoAtendimento(atendimentoId) {
  if (atendimentoId !== null && atendimentoId !== undefined) {
    const id = Number(atendimentoId);
    atendimentosCancelados.add(id);
    const estado = animacoesAtivas.get(id);
    if (estado) {
      estado.cancelada = true;
      cancelAnimationFrame(estado.quadros);
      animacoesAtivas.delete(id);
      estado.resolver(false);
    }
  }
}

async function avancar(atendimentoId) {
  const resposta = await fetch(`/api/atendimentos/${atendimentoId}/avancar`, { method: 'POST' });
  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok) throw new Error(dados?.erro || 'Não foi possível avançar o atendimento.');
  return dados;
}

async function finalizarRetorno(dados, atendimentoId, aoAtualizar) {
  const terminou = await animarRota(dados.ambulancia_id, dados.rota_retorno, dados.seg_retorno, atendimentoId, {
    retorno: true,
    cidadeId: dados.cidade_id,
    destino: dados.base,
    aoFalhar: (mensagem) => aoAtualizar('erro', mensagem),
  });
  if (!terminou) return;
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
  const terminouTransporte = await animarRota(transporte.ambulancia_id, transporte.rota, transporte.segundos, atendimentoId, {
    aoFalhar: (mensagem) => aoAtualizar('erro', mensagem),
  });
  if (!terminouTransporte) return;
  const concluido = await avancar(atendimentoId);
  aoAtualizar(concluido.estado);
  if (concluido.estado !== 'concluida') throw new Error('Estado inesperado ao concluir o transporte.');
  await finalizarRetorno(concluido, atendimentoId, aoAtualizar);
  aoAtualizar('disponivel');
}

export async function iniciarAnimacaoAtendimento(despacho, aoAtualizar = () => {}) {
  atendimentosCancelados.delete(Number(despacho.atendimento_id));
  const terminouIda = await animarRota(despacho.ambulancia_id, despacho.rota_ida, despacho.seg_ida, despacho.atendimento_id, {
    aoFalhar: (mensagem) => aoAtualizar('erro', mensagem),
  });
  if (!terminouIda) return;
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
