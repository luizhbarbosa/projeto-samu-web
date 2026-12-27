import { mapa } from './mapa.js';

const tipoSelect = document.querySelector('#tipo-local');
const form = document.querySelector('#form-local');
const nomeInput = document.querySelector('#nome-local');
const camposHospital = document.querySelector('#campos-hospital');
const capInput = document.querySelector('#capacidade-hospital');
const ocupInput = document.querySelector('#ocupacao-hospital');
const coordsTexto = document.querySelector('#coords-local');
const status = document.querySelector('#status-local');
const salvarBtn = document.querySelector('#btn-salvar-local');

const camadaLocais = L.layerGroup().addTo(mapa);
let cidadeAtualId = null;
let pontoSelecionado = null;

const iconeBase = L.divIcon({
  className: 'icone-mapa icone-base',
  html: 'B',
  iconSize: [26, 26],
  iconAnchor: [13, 13],
});

const iconeHospital = L.divIcon({
  className: 'icone-mapa icone-hospital',
  html: 'H',
  iconSize: [26, 26],
  iconAnchor: [13, 13],
});

function mostrarStatus(mensagem) {
  if (status) status.textContent = mensagem;
}

function atualizarVisibilidadeForm() {
  if (!tipoSelect || !form || !camposHospital) return;
  const tipo = tipoSelect.value;
  form.hidden = tipo === '';
  camposHospital.hidden = tipo !== 'hospital';
  if (tipo === '') {
    pontoSelecionado = null;
    if (coordsTexto) coordsTexto.textContent = '';
  } else if (!pontoSelecionado && coordsTexto) {
    coordsTexto.textContent = 'Clique no mapa para definir a posição.';
  }
}

function criarPopupBase(base) {
  const el = document.createElement('div');
  const titulo = document.createElement('strong');
  titulo.textContent = `Base: ${base.nome}`;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Adicionar ambulância';
  btn.style.display = 'block';
  btn.style.marginTop = '0.35rem';

  const msg = document.createElement('p');
  msg.className = 'msg-popup';

  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      const resposta = await fetch(`/api/bases/${base.id}/ambulancias`, { method: 'POST' });
      const dados = await resposta.json().catch(() => null);
      if (!resposta.ok) {
        msg.textContent = dados?.erro || 'Erro ao adicionar ambulância.';
        return;
      }
      msg.textContent = `Ambulância #${dados.id} criada.`;
      document.dispatchEvent(new CustomEvent('ambulanciasAtualizadas'));
    } catch {
      msg.textContent = 'Não foi possível conectar ao servidor.';
    } finally {
      btn.disabled = false;
    }
  });

  el.append(titulo, btn, msg);
  return el;
}

function criarPopupHospital(hospital) {
  const el = document.createElement('div');
  el.className = 'popup-hospital';

  const titulo = document.createElement('strong');
  titulo.textContent = `Hospital: ${hospital.nome}`;
  el.append(titulo);

  const info = document.createElement('p');
  const capTexto = hospital.capacidade === null ? 'não definida' : String(hospital.capacidade);
  info.textContent = `Ocupação: ${hospital.ocupacao} / ${capTexto}`;
  el.append(info);

  const btnLiberar = document.createElement('button');
  btnLiberar.type = 'button';
  btnLiberar.textContent = 'Liberar vaga';
  btnLiberar.disabled = hospital.ocupacao < 1;
  btnLiberar.style.display = 'block';
  btnLiberar.style.marginTop = '0.35rem';

  const formEditar = document.createElement('form');
  formEditar.className = 'form-popup-hospital';

  const inputCap = document.createElement('input');
  inputCap.type = 'number';
  inputCap.min = '0';
  inputCap.step = '1';
  inputCap.placeholder = 'Capacidade';
  inputCap.value = hospital.capacidade === null ? '' : String(hospital.capacidade);

  const inputOcup = document.createElement('input');
  inputOcup.type = 'number';
  inputOcup.min = '0';
  inputOcup.step = '1';
  inputOcup.placeholder = 'Ocupação';
  inputOcup.value = String(hospital.ocupacao);

  const btn = document.createElement('button');
  btn.type = 'submit';
  btn.textContent = 'Atualizar';

  const msg = document.createElement('p');
  msg.className = 'msg-popup';

  btnLiberar.addEventListener('click', async () => {
    btnLiberar.disabled = true;
    try {
      const resposta = await fetch(`/api/hospitais/${hospital.id}/liberar`, { method: 'POST' });
      const dados = await resposta.json().catch(() => null);
      if (!resposta.ok) {
        msg.textContent = dados?.erro || 'Erro ao liberar vaga.';
        btnLiberar.disabled = hospital.ocupacao < 1;
        return;
      }
      hospital.ocupacao = dados.ocupacao;
      info.textContent = `Ocupação: ${dados.ocupacao} / ${dados.capacidade === null ? 'não definida' : dados.capacidade}`;
      inputOcup.value = String(dados.ocupacao);
      msg.textContent = 'Vaga liberada.';
      btnLiberar.disabled = dados.ocupacao < 1;
      document.dispatchEvent(new CustomEvent('hospitalAtualizado', { detail: { id: hospital.id, ocupacao: dados.ocupacao } }));
    } catch {
      msg.textContent = 'Não foi possível conectar ao servidor.';
      btnLiberar.disabled = false;
    }
  });

  formEditar.append(inputCap, inputOcup, btn, msg);
  formEditar.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    btn.disabled = true;
    try {
      const resposta = await fetch(`/api/hospitais/${hospital.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          capacidade: inputCap.value === '' ? null : Number(inputCap.value),
          ocupacao: inputOcup.value === '' ? 0 : Number(inputOcup.value),
        }),
      });
      const dados = await resposta.json().catch(() => null);
      if (!resposta.ok) {
        msg.textContent = dados?.erro || 'Erro ao atualizar hospital.';
        return;
      }
      msg.textContent = 'Atualizado.';
      const capAtual = dados.capacidade === null ? 'não definida' : String(dados.capacidade);
      info.textContent = `Ocupação: ${dados.ocupacao} / ${capAtual}`;
    } catch {
      msg.textContent = 'Não foi possível conectar ao servidor.';
    } finally {
      btn.disabled = false;
    }
  });

  el.append(btnLiberar, formEditar);
  return el;
}

async function carregarLocais(cidadeId) {
  camadaLocais.clearLayers();
  if (!cidadeId) return;

  try {
    const [respBases, respHospitais] = await Promise.all([
      fetch(`/api/cidades/${cidadeId}/bases`),
      fetch(`/api/cidades/${cidadeId}/hospitais`),
    ]);
    if (!respBases.ok || !respHospitais.ok) {
      mostrarStatus('Não foi possível carregar bases e hospitais.');
      return;
    }
    const bases = await respBases.json();
    const hospitais = await respHospitais.json();

    for (const base of bases) {
      L.marker([base.lat, base.lon], { icon: iconeBase })
        .bindPopup(() => criarPopupBase(base))
        .addTo(camadaLocais);
    }
    for (const hospital of hospitais) {
      L.marker([hospital.lat, hospital.lon], { icon: iconeHospital })
        .bindPopup(() => criarPopupHospital(hospital))
        .addTo(camadaLocais);
    }
  } catch {
    mostrarStatus('Não foi possível conectar ao servidor.');
  }
}

document.addEventListener('cidadeSelecionada', (evento) => {
  cidadeAtualId = evento.detail?.id ?? null;
  pontoSelecionado = null;
  if (coordsTexto && tipoSelect?.value) {
    coordsTexto.textContent = 'Clique no mapa para definir a posição.';
  }
  carregarLocais(cidadeAtualId);
});

if (tipoSelect) {
  tipoSelect.addEventListener('change', atualizarVisibilidadeForm);
  atualizarVisibilidadeForm();
}

mapa.on('click', (evento) => {
  if (!tipoSelect || !tipoSelect.value) return;
  pontoSelecionado = { lat: evento.latlng.lat, lon: evento.latlng.lng };
  if (coordsTexto) {
    coordsTexto.textContent = `Ponto: ${pontoSelecionado.lat.toFixed(5)}, ${pontoSelecionado.lon.toFixed(5)}`;
  }
  mostrarStatus('');
});

if (form) {
  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (!cidadeAtualId) {
      mostrarStatus('Selecione uma cidade salva primeiro.');
      return;
    }
    const tipo = tipoSelect.value;
    if (!pontoSelecionado) {
      mostrarStatus('Clique no mapa para escolher a posição.');
      return;
    }
    const nome = nomeInput.value.trim();
    if (!nome) {
      mostrarStatus('Informe o nome do local.');
      return;
    }

    const endpoint = tipo === 'base'
      ? `/api/cidades/${cidadeAtualId}/bases`
      : `/api/cidades/${cidadeAtualId}/hospitais`;

    const payload = { nome, lat: pontoSelecionado.lat, lon: pontoSelecionado.lon };
    if (tipo === 'hospital') {
      if (capInput.value !== '') payload.capacidade = Number(capInput.value);
      if (ocupInput.value !== '') payload.ocupacao = Number(ocupInput.value);
    }

    salvarBtn.disabled = true;
    try {
      const resposta = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const dados = await resposta.json().catch(() => null);
      if (!resposta.ok) {
        mostrarStatus(dados?.erro || 'Erro ao salvar local.');
        return;
      }
      nomeInput.value = '';
      if (capInput) capInput.value = '';
      if (ocupInput) ocupInput.value = '0';
      pontoSelecionado = null;
      if (coordsTexto) coordsTexto.textContent = 'Clique no mapa para definir a posição.';
      mostrarStatus(tipo === 'base' ? 'Base salva.' : 'Hospital salvo.');
      await carregarLocais(cidadeAtualId);
    } catch {
      mostrarStatus('Não foi possível conectar ao servidor.');
    } finally {
      salvarBtn.disabled = false;
    }
  });
}
