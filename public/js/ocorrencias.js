import { mapa } from './mapa.js';
import { continuarAtendimento, iniciarAnimacaoAtendimento } from './animacao.js';

const btnModo = document.querySelector('#btn-modo-ocorrencia');
const form = document.querySelector('#form-ocorrencia');
const coordenadas = document.querySelector('#coords-ocorrencia');
const urgencia = document.querySelector('#urgencia-ocorrencia');
const descricao = document.querySelector('#descricao-ocorrencia');
const status = document.querySelector('#status-ocorrencia');
const lista = document.querySelector('#lista-ocorrencias');
const camada = L.layerGroup().addTo(mapa);
let cidadeAtualId = null;
let ponto = null;

const rotulos = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };
const icones = {
  alta: L.divIcon({ className: 'icone-mapa icone-ocorrencia urgencia-alta', html: '!', iconSize: [26, 26], iconAnchor: [13, 13] }),
  media: L.divIcon({ className: 'icone-mapa icone-ocorrencia urgencia-media', html: '!', iconSize: [26, 26], iconAnchor: [13, 13] }),
  baixa: L.divIcon({ className: 'icone-mapa icone-ocorrencia urgencia-baixa', html: '!', iconSize: [26, 26], iconAnchor: [13, 13] }),
};

function exibirStatus(texto) {
  status.textContent = texto;
}

function atualizarPonto() {
  coordenadas.textContent = ponto
    ? `Ponto: ${ponto.lat.toFixed(5)}, ${ponto.lon.toFixed(5)}`
    : 'Clique no mapa para definir a posição.';
}

function renderizar(ocorrencias) {
  camada.clearLayers();
  lista.replaceChildren();
  for (const ocorrencia of ocorrencias) {
    const item = document.createElement('li');
    const resumo = document.createElement('span');
    resumo.textContent = `#${ocorrencia.id} · ${rotulos[ocorrencia.urgencia]} · ${ocorrencia.estado}`;
    item.append(resumo);
    if (ocorrencia.descricao) {
      const detalhe = document.createElement('p');
      detalhe.textContent = ocorrencia.descricao;
      item.append(detalhe);
    }
    if (['registrada', 'pendente'].includes(ocorrencia.estado)) {
      const despachar = document.createElement('button');
      despachar.type = 'button';
      despachar.className = 'acao-ocorrencia';
      despachar.dataset.acao = 'despachar';
      despachar.dataset.id = String(ocorrencia.id);
      despachar.textContent = 'Despachar';
      item.append(despachar);
    } else if (ocorrencia.estado === 'no_local' && ocorrencia.atendimento_id) {
      const tentar = document.createElement('button');
      tentar.type = 'button';
      tentar.className = 'acao-ocorrencia';
      tentar.dataset.acao = 'continuar';
      tentar.dataset.id = String(ocorrencia.atendimento_id);
      tentar.textContent = 'Tentar hospital';
      item.append(tentar);
    }
    lista.append(item);

    const popup = document.createElement('div');
    const titulo = document.createElement('strong');
    titulo.textContent = `Ocorrência #${ocorrencia.id}`;
    const detalhe = document.createElement('p');
    detalhe.textContent = `${rotulos[ocorrencia.urgencia]} · ${ocorrencia.estado}${ocorrencia.descricao ? ` · ${ocorrencia.descricao}` : ''}`;
    popup.append(titulo, detalhe);
    L.marker([ocorrencia.lat, ocorrencia.lon], { icon: icones[ocorrencia.urgencia] })
      .bindPopup(popup).addTo(camada);
  }
}

async function carregar(cidadeId) {
  camada.clearLayers();
  lista.replaceChildren();
  if (!cidadeId) return;
  try {
    const resposta = await fetch(`/api/cidades/${cidadeId}/ocorrencias`);
    if (!resposta.ok) throw new Error();
    renderizar(await resposta.json());
  } catch {
    exibirStatus('Não foi possível carregar as ocorrências.');
  }
}

function atualizarDuranteAtendimento(estado) {
  const rotulo = {
    no_local: 'Ambulância no local.',
    em_transporte: 'Paciente em transporte ao hospital.',
    concluida: 'Atendimento concluído; ambulância retornando à base.',
    disponivel: 'Ambulância disponível na base.',
  };
  exibirStatus(rotulo[estado] || 'Atendimento em andamento.');
}

async function despachar(id, botao) {
  botao.disabled = true;
  try {
    const resposta = await fetch(`/api/ocorrencias/${id}/despachar`, { method: 'POST' });
    const dados = await resposta.json().catch(() => null);
    if (!resposta.ok) throw new Error(dados?.erro || 'Não foi possível despachar.');
    if (dados.estado === 'pendente') {
      exibirStatus('Ocorrência pendente: não há ambulância disponível.');
      await carregar(cidadeAtualId);
      return;
    }
    if (dados.aviso) exibirStatus(dados.aviso);
    document.dispatchEvent(new CustomEvent('ambulanciasAtualizadas'));
    await iniciarAnimacaoAtendimento(dados, atualizarDuranteAtendimento);
    await carregar(cidadeAtualId);
  } catch (falha) {
    exibirStatus(falha.message || 'Falha no atendimento.');
    await carregar(cidadeAtualId);
  } finally {
    botao.disabled = false;
  }
}

async function tentarContinuar(id, botao) {
  botao.disabled = true;
  try {
    await continuarAtendimento(id, atualizarDuranteAtendimento);
    await carregar(cidadeAtualId);
  } catch (falha) {
    exibirStatus(falha.message || 'Não foi possível continuar o atendimento.');
    await carregar(cidadeAtualId);
  } finally {
    botao.disabled = false;
  }
}

lista.addEventListener('click', (evento) => {
  const botao = evento.target.closest('button[data-acao]');
  if (!botao) return;
  if (botao.dataset.acao === 'despachar') void despachar(botao.dataset.id, botao);
  if (botao.dataset.acao === 'continuar') void tentarContinuar(botao.dataset.id, botao);
});

btnModo.addEventListener('click', () => {
  const ligado = btnModo.getAttribute('aria-pressed') !== 'true';
  btnModo.setAttribute('aria-pressed', String(ligado));
  btnModo.textContent = `Registrar ocorrência: ${ligado ? 'ligado' : 'desligado'}`;
  if (ligado) {
    form.hidden = false;
    atualizarPonto();
    exibirStatus('Clique no mapa para marcar a ocorrência.');
  } else {
    ponto = null;
    form.hidden = true;
    atualizarPonto();
  }
});

mapa.on('click', (evento) => {
  if (btnModo.getAttribute('aria-pressed') !== 'true') return;
  ponto = { lat: evento.latlng.lat, lon: evento.latlng.lng };
  atualizarPonto();
});

form.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  if (!cidadeAtualId) return exibirStatus('Selecione uma cidade salva primeiro.');
  if (!ponto) return exibirStatus('Clique no mapa para escolher a posição.');
  const enviar = form.querySelector('button[type="submit"]');
  enviar.disabled = true;
  try {
    const resposta = await fetch(`/api/cidades/${cidadeAtualId}/ocorrencias`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...ponto, urgencia: urgencia.value, descricao: descricao.value.trim() }),
    });
    const dados = await resposta.json().catch(() => null);
    if (!resposta.ok) return exibirStatus(dados?.erro || 'Erro ao registrar ocorrência.');
    ponto = null;
    descricao.value = '';
    atualizarPonto();
    exibirStatus(`Ocorrência #${dados.id} registrada.`);
    await carregar(cidadeAtualId);
  } catch {
    exibirStatus('Não foi possível conectar ao servidor.');
  } finally {
    enviar.disabled = false;
  }
});

document.addEventListener('cidadeSelecionada', (evento) => {
  cidadeAtualId = evento.detail?.id ?? null;
  ponto = null;
  atualizarPonto();
  carregar(cidadeAtualId);
});
