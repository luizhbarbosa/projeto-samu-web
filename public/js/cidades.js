import { mapa } from './mapa.js';

const form = document.querySelector('#form-cidade');
const input = document.querySelector('#busca-cidade');
const botao = document.querySelector('#btn-buscar-cidade');
const status = document.querySelector('#status-cidade');
const lista = document.querySelector('#resultados-cidade');

function limparResultados() {
  lista.replaceChildren();
}

function mostrarAviso(mensagem) {
  status.textContent = mensagem;
}

function centralizarNaCidade(cidade) {
  const limitesValidos = [cidade.sul, cidade.oeste, cidade.norte, cidade.leste].every(Number.isFinite);
  if (limitesValidos) {
    mapa.fitBounds([[cidade.sul, cidade.oeste], [cidade.norte, cidade.leste]]);
  } else {
    mapa.setView([cidade.lat, cidade.lon], 12);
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
    opcao.textContent = cidade.nome;
    opcao.addEventListener('click', () => centralizarNaCidade(cidade));
    item.append(opcao);
    lista.append(item);
  }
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
