const modos = new Map();
let modoAtivo = null;

export function registrarModoMapa(nome, atualizar) {
  modos.set(nome, atualizar);
  return (ativo) => {
    if (ativo) {
      for (const [outro, desativar] of modos) {
        if (outro !== nome) desativar(false);
      }
      modoAtivo = nome;
    } else if (modoAtivo === nome) {
      modoAtivo = null;
    }
    atualizar(ativo);
  };
}

export function desativarModosMapa() {
  for (const atualizar of modos.values()) atualizar(false);
  modoAtivo = null;
}
