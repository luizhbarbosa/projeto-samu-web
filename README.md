# SAMU Rotas

Simulação acadêmica. Não use em emergências reais.

## Primeira execução
Requer Node 22.13+ e Git.
```bash
git init
npm install
npm run check
git add . && git commit -m "setup inicial"
npm start   # http://localhost:3000
```

## Com agente
Abra o agente na raiz. CLAUDE.md e GEMINI.md apontam para AGENTS.md.
Peça: `Faça somente a tarefa T03.` Confira, faça commit e limpe o contexto.
Outros prompts em `docs/PROMPTS.md`; progresso em `docs/TAREFAS.md`.
