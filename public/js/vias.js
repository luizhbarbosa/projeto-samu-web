import { mapa } from './mapa.js';
import { recalcularAnimacoesAtivas } from './animacao.js';
import { registrarModoMapa } from './modos-mapa.js';

const botaoModo = document.querySelector('#btn-modo-vias');
const status = document.querySelector('#status-vias');
const editor = document.querySelector('#editor-via');
const descricaoTrecho = document.querySelector('#trecho-selecionado');
const tipoLocal = document.querySelector('#tipo-local');
const camada = L.layerGroup().addTo(mapa);
let cidadeAtualId = null;
let modoAtivo = false;
let trechoSelecionado = null;
let sequenciaCarga = 0;
let sequenciaClique = 0;

const rotulosEstado = { livre: 'livre', congestionado: 'congestionado', bloqueado: 'bloqueado' };

function mostrarStatus(texto) {
  status.textContent = texto;
}

function corDoEstado(estado) {
  return estado === 'bloqueado' ? '#dc2626' : '#f97316';
}

async function carregarAlterados(cidadeId) {
  const sequencia = ++sequenciaCarga;
  camada.clearLayers();
  if (!cidadeId) return;
  try {
    const resposta = await fetch(`/api/cidades/${cidadeId}/trechos?estado=alterados`);
    if (!resposta.ok) throw new Error();
    const trechos = await resposta.json();
    if (cidadeId !== cidadeAtualId || sequencia !== sequenciaCarga) return;
    for (const trecho of trechos) {
      L.polyline(
        [[trecho.de.lat, trecho.de.lon], [trecho.para.lat, trecho.para.lon]],
        { color: corDoEstado(trecho.estado), weight: trecho.estado === 'bloqueado' ? 6 : 5, opacity: 0.9 },
      ).bindTooltip(`${trecho.nome || 'Via'}: ${rotulosEstado[trecho.estado]}`).addTo(camada);
    }
  } catch {
    mostrarStatus('Não foi possível carregar as vias alteradas.');
  }
}

function atualizarModo(ativo) {
  modoAtivo = ativo;
  trechoSelecionado = null;
  editor.hidden = true;
  botaoModo.setAttribute('aria-pressed', String(ativo));
  botaoModo.textContent = `Editar via: ${ativo ? 'ligado' : 'desligado'}`;
  if (ativo) mostrarStatus('Clique em uma via para editar o estado.');
  else mostrarStatus('');
}

const controlarModo = registrarModoMapa('vias', atualizarModo);
const definirModo = (ativo) => controlarModo(ativo);

botaoModo.addEventListener('click', () => {
  if (!modoAtivo && !cidadeAtualId) {
    mostrarStatus('Selecione uma cidade salva primeiro.');
    return;
  }
  const ativar = !modoAtivo;
  if (ativar) {
    if (tipoLocal?.value) {
      tipoLocal.value = '';
      tipoLocal.dispatchEvent(new Event('change'));
    }
    const botaoRota = document.querySelector('#btn-modo-rota');
    if (botaoRota?.getAttribute('aria-pressed') === 'true') botaoRota.click();
    const botaoOcorrencia = document.querySelector('#btn-modo-ocorrencia');
    if (botaoOcorrencia?.getAttribute('aria-pressed') === 'true') botaoOcorrencia.click();
  }
  definirModo(ativar);
});

mapa.on('click', async (evento) => {
  if (!modoAtivo || !cidadeAtualId) return;
  const parametros = new URLSearchParams({ lat: String(evento.latlng.lat), lon: String(evento.latlng.lng) });
  mostrarStatus('Buscando a via mais próxima...');
  editor.hidden = true;
  trechoSelecionado = null;
  const cidadeId = cidadeAtualId;
  const sequencia = ++sequenciaClique;
  try {
    const resposta = await fetch(`/api/cidades/${cidadeId}/trechos?${parametros}`);
    const dados = await resposta.json().catch(() => null);
    if (cidadeId !== cidadeAtualId || sequencia !== sequenciaClique) return;
    if (!resposta.ok) {
      mostrarStatus(dados?.erro || 'Não foi possível encontrar uma via perto do ponto.');
      return;
    }
    trechoSelecionado = dados;
    const nome = dados.nome || 'Via sem nome';
    descricaoTrecho.textContent = `${nome} · estado atual: ${rotulosEstado[dados.estado]}`;
    editor.hidden = false;
    mostrarStatus('Escolha o novo estado da via.');
  } catch {
    mostrarStatus('Não foi possível conectar ao servidor.');
  }
});

editor.addEventListener('click', async (evento) => {
  const botao = evento.target.closest('button[data-estado-via]');
  if (!botao || !trechoSelecionado) return;
  const estado = botao.dataset.estadoVia;
  const cidadeId = cidadeAtualId;
  const sequencia = sequenciaClique;
  const botoes = editor.querySelectorAll('button');
  botoes.forEach((item) => { item.disabled = true; });
  try {
    const resposta = await fetch(`/api/trechos/${trechoSelecionado.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado }),
    });
    const dados = await resposta.json().catch(() => null);
    if (cidadeId !== cidadeAtualId || sequencia !== sequenciaClique) return;
    if (!resposta.ok) {
      mostrarStatus(dados?.erro || 'Não foi possível atualizar a via.');
      return;
    }
    mostrarStatus(`Via atualizada: ${rotulosEstado[dados.estado]}.`);
    editor.hidden = true;
    trechoSelecionado = null;
    await carregarAlterados(cidadeAtualId);
    await recalcularAnimacoesAtivas();
  } catch {
    mostrarStatus('Não foi possível conectar ao servidor.');
  } finally {
    botoes.forEach((item) => { item.disabled = false; });
  }
});

document.addEventListener('cidadeSelecionada', (evento) => {
  cidadeAtualId = evento.detail?.id ?? null;
  if (evento.detail?.mudou !== false) {
    sequenciaClique += 1;
    definirModo(false);
  }
  void carregarAlterados(cidadeAtualId);
});
