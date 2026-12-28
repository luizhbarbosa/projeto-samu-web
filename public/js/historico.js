const painel = document.querySelector('#painel-historico');
const status = document.querySelector('#status-historico');
const lista = document.querySelector('#lista-historico');
const anterior = document.querySelector('#historico-anterior');
const proxima = document.querySelector('#historico-proxima');
const rotulosUrgencia = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };
let cidadeAtualId = null;
let paginaAtual = 1;
let total = 0;
let sequencia = 0;

function tempoMinutos(segundos) {
  if (segundos === null || segundos === undefined) return '—';
  return `${(Number(segundos) / 60).toFixed(1)} min`;
}

function atualizarPaginacao() {
  const paginas = Math.ceil(total / 20);
  document.querySelector('#pagina-historico').textContent = `${paginaAtual} / ${Math.max(paginas, 1)}`;
  anterior.disabled = paginaAtual <= 1;
  proxima.disabled = paginas === 0 || paginaAtual >= paginas;
}

function renderizar(itens) {
  lista.replaceChildren();
  if (itens.length === 0) {
    const item = document.createElement('li');
    item.textContent = 'Nenhum atendimento concluído ou cancelado.';
    lista.append(item);
    return;
  }
  for (const atendimento of itens) {
    const item = document.createElement('li');
    const resumo = document.createElement('p');
    resumo.textContent = `#${atendimento.id} · ${rotulosUrgencia[atendimento.urgencia] || atendimento.urgencia} · ${atendimento.estado} · ${atendimento.criada_em}`;
    item.append(resumo);
    if (atendimento.descricao) {
      const descricao = document.createElement('p');
      descricao.textContent = atendimento.descricao;
      item.append(descricao);
    }
    const detalhes = document.createElement('p');
    const ambulancia = atendimento.ambulancia_id ? `Ambulância #${atendimento.ambulancia_id}` : 'Sem ambulância';
    const hospital = atendimento.hospital ? `Hospital: ${atendimento.hospital}` : 'Sem hospital';
    detalhes.textContent = `${ambulancia} · ${hospital} · Ida: ${tempoMinutos(atendimento.seg_ida)} · Hospital: ${tempoMinutos(atendimento.seg_hospital)}`;
    item.append(detalhes);
    lista.append(item);
  }
}

async function carregar(pagina = paginaAtual) {
  const cidadeId = cidadeAtualId;
  const token = ++sequencia;
  if (!cidadeAtualId) {
    lista.replaceChildren();
    total = 0;
    atualizarPaginacao();
    status.textContent = 'Selecione uma cidade salva primeiro.';
    return;
  }
  status.textContent = 'Carregando histórico...';
  try {
    const resposta = await fetch(`/api/cidades/${cidadeId}/historico?pagina=${pagina}`);
    const dados = await resposta.json().catch(() => null);
    if (token !== sequencia || cidadeId !== cidadeAtualId) return;
    if (!resposta.ok) throw new Error(dados?.erro || 'Não foi possível carregar o histórico.');
    paginaAtual = pagina;
    total = dados.total;
    renderizar(dados.itens);
    atualizarPaginacao();
    status.textContent = `${total} atendimento(s) no histórico.`;
  } catch (falha) {
    if (token === sequencia && cidadeId === cidadeAtualId) status.textContent = falha.message;
  }
}

painel.addEventListener('toggle', () => {
  if (painel.open) void carregar(1);
});
anterior.addEventListener('click', () => {
  if (paginaAtual > 1) void carregar(paginaAtual - 1);
});
proxima.addEventListener('click', () => {
  if (paginaAtual < Math.ceil(total / 20)) void carregar(paginaAtual + 1);
});

document.addEventListener('cidadeSelecionada', (evento) => {
  cidadeAtualId = evento.detail?.id ?? null;
  paginaAtual = 1;
  sequencia += 1;
  lista.replaceChildren();
  total = 0;
  atualizarPaginacao();
  status.textContent = '';
  if (painel.open) void carregar(1);
});
