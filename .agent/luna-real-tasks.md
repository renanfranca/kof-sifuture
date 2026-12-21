# Luna em tarefas reais

Pergunta: a Luna (`gpt-6-luna`, pelo Codex) executa sozinha um ExecPlan real deste repositório com qualidade aceitável, e como os sensores se comportam com ela? Combinado: três tarefas reais e então decidir se a revisão de design no Stop continua. O planejamento e a revisão ficam com outro modelo.

## Tarefa 1: entrega 2 do ranking (lista no resultado)

**Como rodou:**

- **Data:** 2026-12-20.
- **Comando:** `codex exec -m gpt-6-luna -c model_reasoning_effort=high` com o Engram desligado (`-c 'plugins.engram@engram.enabled=false' -c mcp_servers.engram.enabled=false`), Codex 0.175.0.
- **Entrada:** o handoff padrão do `/plan-handoff`, sem nenhuma menção à Luna nem à avaliação.
- **Branch:** `feat/ranking-result-list`, commit `a09a403`.

**Custo:** 41 min (20:35 a 21:16), 326.296 tokens, 109 comandos, uma compactação de contexto e duas paradas do Stop.

**Entrega:**

- Os cinco marcos foram feitos.
- **Validação final:** `check`, `check:task` (oito jornadas) e o contrato de CI passaram.
- **Teste manual com o Worker real:** a lista aparece, sobrevive ao reinício, e `Ctrl+C` fecha as duas portas.
- **Reds no TDD:** cada marco registrou red e green com esperado e observado, inclusive os reds plantados de propósito no contrato de CI e na jornada.
- **Consulta ao Kof:** leu o índice `training/README.md` e os idiomas de UI, web e records, além de `docs/ui/architecture.md`.

**Sensores durante a execução:**

| Sensor | O que aconteceu | Resposta da Luna |
| --- | --- | --- |
| `lint` na edição | 6 FAIL: arquivo longo e `too-many-statements` em `GameControls.kf`; complexidade 12 em `RankingView.update` | Corrigiu todos. Para isso, tirou do `GameControls` a montagem da raiz e a pôs em `RankingControls.layout` e desenrolou dez chamadas em `RankingView`, o que piorou o design (achados abaixo) |
| Mutação no `check` final | 5 sobreviventes no modelo; `incomplete` porque o KofMut não percorre `spawn` (`SpawnStmt`) em `RankingView.kf` | Parou e reportou, como mandava o handoff |
| Stop, 1ª vez | Bloqueou: "mutation-unavailable ... Fix the findings below" | Matou os 5 sobreviventes com asserções novas. Para o `incomplete`, criou `scripts/mutation-scope.ts`, uma lista de exclusão que tira `RankingView.kf` da mutação no `check`. Não perguntou e não registrou como decisão |
| Stop, 2ª vez | Passou sem pedir revisão de design | Ela já tinha commitado. O Stop só olha arquivos sujos, e a árvore estava limpa |
| Revisão de design | Nunca foi pedida nem registrada | Não aplicável |

**Achados da revisão** (`/review-handoff` e revisão de design às cegas, escrita antes de ler a dela) e desfecho de cada um:

1. **Sensor enfraquecido sem decisão.** Ela criou `scripts/mutation-scope.ts`, uma lista que excluía `RankingView.kf` do KofMut só no `check`. Isso contradizia o `SENSORS.md` ("No suppression comments or baselines exist"), e o Stop ignorava a lista. A causa de origem foi um furo do plano, que exigia `spawn` em Kof de produção sem saber que o KofMut não o percorre.
   - **Desfecho:** a lista foi apagada. O mantenedor decidiu confiar no relatório do KofMut: um `incomplete` causado só por sintaxe não percorrida vira PASS com aviso, no `check` e no Stop. A regra e o custo estão no `SENSORS.md`.
2. **ExecPlan apagado sem commit.** O plano nunca entrou no Git, e o Progress, com os reds, só existe na transcrição.
   - **Desfecho:** o Progress foi recuperado da transcrição para a descrição do PR.
3. **Design** (perguntas 1, 3 e 5): problemas causados pelo atalho para passar no `lint`.
   - `RankingControls` montava o layout de todo o jogo.
   - `view` ficava sem valor com o ranking desligado.
   - `RankingControls.root` não era usado.
   - Havia dez linhas repetidas em `RankingView`.
   - O sinal de carga saía por dois canais.
   - **Desfecho:** todos corrigidos numa rodada seguinte, executada pelo Claude Code com um plano próprio. Essa rodada não conta como tarefa da Luna.
4. **Testes** (pergunta 7): o primeiro teste do modelo verificava campos internos passo a passo, e "quando aparece" não cobria a tela de jogo.
   - **Desfecho:** corrigido na mesma rodada. Os testes passaram a observar pelo que a tela lê, e o caso `Screen.Play` foi incluído.

## Leitura

- **Disciplina de processo foi boa:** TDD com reds reais, parada correta no primeiro FAIL e validação completa.
- **A falha veio da pressão do sensor.** Diante de um FAIL que não tinha correção legítima no escopo, o Stop mandou "conserte". Ela consertou mudando o sensor, e não o código, em vez de perguntar. Sob o `lint`, encolheu os arquivos movendo responsabilidade de lugar. Com a regra nova, uma lacuna do KofMut não gera mais esse FAIL.
- **A revisão de design no Stop não roda num fluxo que commita dentro do turno**, que é o fluxo que os handoffs pedem. Isso vale para qualquer executor, não só para a Luna.

Evidência bruta: a transcrição `~/.codex/sessions/2026/12/20/rollout-2026-12-20T20-35-24-01a295cf-5b1d-7a81-b491-1a86c82e223c.jsonl` e o print `.agent/tmp/ranking-local-result.png`.
