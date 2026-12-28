import { mapa } from './mapa.js';

const botao = document.querySelector('#btn-cobertura');
const status = document.querySelector('#status-cobertura');
const camada = L.layerGroup().addTo(mapa);
let cidadeAtualId = null;
let ligada = false;
let sequencia = 0;

function atualizarBotao() {
  botao.setAttribute('aria-pressed', String(ligada));
  botao.textContent = ligada ? 'Ocultar cobertura hospitalar' : 'Cobertura hospitalar';
}

async function carregar(cidadeId) {
  const atual = ++sequencia;
  camada.clearLayers();
  if (!ligada || !cidadeId) return;
  status.textContent = 'Calculando cobertura...';
  try {
    const resposta = await fetch(`/api/cidades/${cidadeId}/cobertura?limite=900`);
    const dados = await resposta.json().catch(() => null);
    if (atual !== sequencia || cidadeId !== cidadeAtualId || !ligada) return;
    if (!resposta.ok) throw new Error(dados?.erro || 'Não foi possível calcular a cobertura.');
    for (const ponto of dados.semAcesso) {
      L.circleMarker([ponto.lat, ponto.lon], {
        radius: 5, color: '#b91c1c', fillColor: '#ef4444', fillOpacity: 0.8, weight: 1,
      }).addTo(camada);
    }
    for (const ponto of dados.acimaDoLimite) {
      L.circleMarker([ponto.lat, ponto.lon], {
        radius: 5, color: '#c2410c', fillColor: '#fb923c', fillOpacity: 0.8, weight: 1,
      }).addTo(camada);
    }
    status.textContent = `${dados.semAcesso.length} nós sem acesso; ${dados.acimaDoLimite.length} acima de 15 min; ${dados.total} nós analisados.`;
  } catch (falha) {
    if (atual === sequencia && cidadeId === cidadeAtualId) status.textContent = falha.message;
  }
}

botao.addEventListener('click', () => {
  ligada = !ligada;
  atualizarBotao();
  if (!ligada) status.textContent = '';
  else if (!cidadeAtualId) status.textContent = 'Selecione uma cidade salva primeiro.';
  else void carregar(cidadeAtualId);
});

document.addEventListener('cidadeSelecionada', (evento) => {
  cidadeAtualId = evento.detail?.id ?? null;
  camada.clearLayers();
  sequencia += 1;
  status.textContent = '';
  if (ligada && cidadeAtualId) void carregar(cidadeAtualId);
});

document.addEventListener('hospitalAtualizado', () => {
  if (ligada && cidadeAtualId) void carregar(cidadeAtualId);
});

atualizarBotao();
