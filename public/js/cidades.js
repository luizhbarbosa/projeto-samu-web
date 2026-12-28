import { mapa } from './mapa.js';

const seletor = document.querySelector('#seletor-cidade');
const btnImportar = document.querySelector('#btn-importar-cidade');
const form = document.querySelector('#form-cidade');
const input = document.querySelector('#busca-cidade');
const botao = document.querySelector('#btn-buscar-cidade');
const status = document.querySelector('#status-cidade');
const lista = document.querySelector('#resultados-cidade');

let cidadesSalvas = [];
let cidadeNotificadaId = null;

function criarControlesCidade() {
  if (!seletor?.parentElement) return;
  const painel = document.createElement('div');
  const nome = document.createElement('input');
  nome.type = 'text';
  nome.maxLength = 160;
  nome.placeholder = 'Nome da cidade';
  nome.setAttribute('aria-label', 'Nome da cidade');
  nome.hidden = true;
  const editar = document.createElement('button');
  editar.type = 'button';
  editar.textContent = 'Editar cidade';
  const salvar = document.createElement('button');
  salvar.type = 'button';
  salvar.textContent = 'Salvar';
  salvar.hidden = true;
  const cancelarEdicao = document.createElement('button');
  cancelarEdicao.type = 'button';
  cancelarEdicao.textContent = 'Cancelar';
  cancelarEdicao.hidden = true;
  const remover = document.createElement('button');
  remover.type = 'button';
  remover.textContent = 'Remover cidade';
  const confirmar = document.createElement('button');
  confirmar.type = 'button';
  confirmar.textContent = 'Confirmar remoção';
  confirmar.hidden = true;
  const cancelarRemocao = document.createElement('button');
  cancelarRemocao.type = 'button';
  cancelarRemocao.textContent = 'Manter cidade';
  cancelarRemocao.hidden = true;
  const mensagem = document.createElement('p');
  mensagem.setAttribute('aria-live', 'polite');
  painel.append(nome, editar, salvar, cancelarEdicao, remover, confirmar, cancelarRemocao, mensagem);
  seletor.insertAdjacentElement('afterend', painel);

  function cidadeSelecionada() {
    return cidadesSalvas.find((cidade) => String(cidade.id) === seletor.value) ?? null;
  }
  function cancelar() {
    nome.hidden = true;
    salvar.hidden = true;
    cancelarEdicao.hidden = true;
    editar.hidden = false;
    remover.hidden = false;
  }
  editar.addEventListener('click', () => {
    const cidade = cidadeSelecionada();
    if (!cidade) return;
    nome.value = cidade.nome;
    nome.hidden = false;
    salvar.hidden = false;
    cancelarEdicao.hidden = false;
    editar.hidden = true;
    remover.hidden = true;
    nome.focus();
  });
  cancelarEdicao.addEventListener('click', cancelar);
  salvar.addEventListener('click', async () => {
    const cidade = cidadeSelecionada();
    if (!cidade) return;
    salvar.disabled = true;
    try {
      const resposta = await fetch(`/api/cidades/${cidade.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: nome.value.trim() }),
      });
      const dados = await resposta.json().catch(() => null);
      if (seletor.value !== String(cidade.id)) {
        await carregarCidadesSalvas(seletor.value);
        return;
      }
      if (!resposta.ok) {
        mensagem.textContent = dados?.erro || 'Não foi possível atualizar a cidade.';
        return;
      }
      mensagem.textContent = 'Cidade atualizada.';
      cancelar();
      await carregarCidadesSalvas(dados.id);
    } catch {
      mensagem.textContent = 'Não foi possível conectar ao servidor.';
    } finally {
      salvar.disabled = false;
    }
  });
  remover.addEventListener('click', () => {
    mensagem.textContent = 'Remover esta cidade e todos os seus dados?';
    confirmar.hidden = false;
    cancelarRemocao.hidden = false;
    remover.hidden = true;
    editar.hidden = true;
  });
  cancelarRemocao.addEventListener('click', () => {
    confirmar.hidden = true;
    cancelarRemocao.hidden = true;
    remover.hidden = false;
    editar.hidden = false;
    mensagem.textContent = '';
  });
  confirmar.addEventListener('click', async () => {
    const cidade = cidadeSelecionada();
    if (!cidade) return;
    confirmar.disabled = true;
    try {
      const resposta = await fetch(`/api/cidades/${cidade.id}`, { method: 'DELETE' });
      const dados = await resposta.json().catch(() => null);
      if (seletor.value !== String(cidade.id)) {
        await carregarCidadesSalvas(seletor.value);
        return;
      }
      if (!resposta.ok) {
        mensagem.textContent = dados?.erro || 'Não foi possível remover a cidade.';
        return;
      }
      notificarCidadeSelecionada(null);
      mensagem.textContent = 'Cidade removida.';
      confirmar.hidden = true;
      cancelarRemocao.hidden = true;
      remover.hidden = false;
      editar.hidden = false;
      await carregarCidadesSalvas('');
    } catch {
      mensagem.textContent = 'Não foi possível conectar ao servidor.';
    } finally {
      confirmar.disabled = false;
    }
  });
}

function limparResultados() {
  lista.replaceChildren();
}

function mostrarAviso(mensagem) {
  status.textContent = mensagem;
}

function centralizarNaCidade(cidade) {
  const limitesValidos = [cidade.sul, cidade.oeste, cidade.norte, cidade.leste].every(
    (v) => v !== null && v !== undefined && Number.isFinite(Number(v)),
  );
  if (limitesValidos) {
    mapa.fitBounds([[Number(cidade.sul), Number(cidade.oeste)], [Number(cidade.norte), Number(cidade.leste)]]);
  } else {
    mapa.setView([Number(cidade.lat), Number(cidade.lon)], 12);
  }
}

function preencherSeletor(cidades, idSelecionado) {
  if (!seletor) return;
  seletor.replaceChildren();
  const opcaoPadrao = document.createElement('option');
  opcaoPadrao.value = '';
  opcaoPadrao.textContent = 'Selecione uma cidade';
  seletor.append(opcaoPadrao);

  for (const cidade of cidades) {
    const opcao = document.createElement('option');
    opcao.value = String(cidade.id);
    opcao.textContent = cidade.nome;
    if (idSelecionado !== undefined && String(cidade.id) === String(idSelecionado)) {
      opcao.selected = true;
    }
    seletor.append(opcao);
  }
}

function notificarCidadeSelecionada(cidade) {
  const proximoId = cidade?.id ?? null;
  const mudou = String(cidadeNotificadaId ?? '') !== String(proximoId ?? '');
  cidadeNotificadaId = proximoId;
  try {
    if (cidade) localStorage.setItem('samu_cidade_id', String(cidade.id));
    else localStorage.removeItem('samu_cidade_id');
  } catch {
    // localStorage pode estar indisponível
  }
  document.dispatchEvent(new CustomEvent('cidadeSelecionada', {
    detail: cidade ? { ...cidade, mudou } : null,
  }));
}

async function carregarCidadesSalvas(idSelecionado) {
  if (!seletor) return;
  try {
    const resposta = await fetch('/api/cidades');
    if (!resposta.ok) return;
    const dados = await resposta.json();
    cidadesSalvas = Array.isArray(dados) ? dados : [];
    let alvo = idSelecionado;
    if (alvo === undefined) {
      try {
        alvo = localStorage.getItem('samu_cidade_id') || undefined;
      } catch {
        alvo = undefined;
      }
    }
    preencherSeletor(cidadesSalvas, alvo);
    const escolhida = cidadesSalvas.find((c) => String(c.id) === String(alvo));
    if (escolhida) {
      centralizarNaCidade(escolhida);
      notificarCidadeSelecionada(escolhida);
    }
  } catch {
    mostrarAviso('Não foi possível carregar as cidades salvas.');
  }
}

async function adicionarCidade(cidade, btnAdicionar) {
  btnAdicionar.disabled = true;
  try {
    const resposta = await fetch('/api/cidades', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cidade),
    });
    const dados = await resposta.json().catch(() => null);
    if (!resposta.ok) {
      mostrarAviso(dados?.erro || 'Erro ao adicionar cidade.');
      return;
    }
    mostrarAviso('Cidade adicionada.');
    await carregarCidadesSalvas(dados.id);
    centralizarNaCidade(dados);
  } catch {
    mostrarAviso('Não foi possível conectar ao servidor.');
  } finally {
    btnAdicionar.disabled = false;
  }
}

function renderizarResultados(cidades) {
  limparResultados();
  if (cidades.length === 0) {
    mostrarAviso('Nenhuma cidade encontrada.');
    return;
  }
  mostrarAviso(`${cidades.length} ${cidades.length === 1 ? 'resultado encontrado' : 'resultados encontrados'}.`);
  for (const cidade of cidades) {
    const item = document.createElement('li');
    const opcao = document.createElement('button');
    opcao.type = 'button';
    opcao.className = 'btn-cidade';
    opcao.textContent = cidade.nome;
    opcao.addEventListener('click', () => centralizarNaCidade(cidade));

    const btnAdicionar = document.createElement('button');
    btnAdicionar.type = 'button';
    btnAdicionar.className = 'btn-adicionar';
    btnAdicionar.textContent = 'Adicionar';
    btnAdicionar.addEventListener('click', () => adicionarCidade(cidade, btnAdicionar));

    item.append(opcao, btnAdicionar);
    lista.append(item);
  }
}

if (seletor) {
  criarControlesCidade();
  seletor.addEventListener('change', () => {
    const escolhida = cidadesSalvas.find((c) => String(c.id) === seletor.value) ?? null;
    if (escolhida) centralizarNaCidade(escolhida);
    limparResultados();
    notificarCidadeSelecionada(escolhida);
  });
  carregarCidadesSalvas();
}

if (btnImportar && seletor) {
  btnImportar.addEventListener('click', async () => {
    const cidadeId = seletor.value;
    if (!cidadeId) {
      mostrarAviso('Selecione uma cidade salva para importar.');
      return;
    }
    btnImportar.disabled = true;
    mostrarAviso('Importando ruas e hospitais...');
    try {
      const resposta = await fetch(`/api/cidades/${cidadeId}/importar`, { method: 'POST' });
      const dados = await resposta.json().catch(() => null);
      if (seletor.value !== cidadeId) return;
      if (!resposta.ok) {
        mostrarAviso(dados?.erro || 'Erro ao importar cidade.');
        return;
      }
      mostrarAviso(`Importado: ${dados.nos} nós, ${dados.trechos} trechos, ${dados.hospitais} hospitais.`);
      const escolhida = cidadesSalvas.find((c) => String(c.id) === cidadeId) ?? null;
      notificarCidadeSelecionada(escolhida);
    } catch {
      mostrarAviso('Não foi possível conectar ao servidor.');
    } finally {
      btnImportar.disabled = false;
    }
  });
}

if (form) {
  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const consulta = input.value.trim();
    if (!consulta) {
      limparResultados();
      mostrarAviso('Digite o nome de uma cidade.');
      return;
    }

    botao.disabled = true;
    limparResultados();
    mostrarAviso('Buscando...');

    try {
      const resposta = await fetch(`/api/geocodificar?q=${encodeURIComponent(consulta)}`);
      const dados = await resposta.json().catch(() => null);
      if (!resposta.ok) {
        mostrarAviso(dados?.erro || 'Erro ao buscar cidade.');
        return;
      }
      renderizarResultados(Array.isArray(dados) ? dados : []);
    } catch {
      mostrarAviso('Não foi possível conectar ao servidor.');
    } finally {
      botao.disabled = false;
    }
  });
}
