import { mapa } from './mapa.js';

const seletor = document.querySelector('#seletor-cidade');
const btnImportar = document.querySelector('#btn-importar-cidade');
const form = document.querySelector('#form-cidade');
const input = document.querySelector('#busca-cidade');
const botao = document.querySelector('#btn-buscar-cidade');
const status = document.querySelector('#status-cidade');
const lista = document.querySelector('#resultados-cidade');

let cidadesSalvas = [];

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
  try {
    if (cidade) localStorage.setItem('samu_cidade_id', String(cidade.id));
    else localStorage.removeItem('samu_cidade_id');
  } catch {
    // localStorage pode estar indisponível
  }
  document.dispatchEvent(new CustomEvent('cidadeSelecionada', { detail: cidade ?? null }));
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
  seletor.addEventListener('change', () => {
    const escolhida = cidadesSalvas.find((c) => String(c.id) === seletor.value) ?? null;
    if (escolhida) centralizarNaCidade(escolhida);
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
