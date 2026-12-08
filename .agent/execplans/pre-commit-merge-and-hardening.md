# Pre-commit: commit de merge, falha segura e opção sem valor

Plano de execução. Vive em `.agent/execplans/` enquanto a branch da mudança estiver aberta; o pull request que conclui o trabalho remove este arquivo e resume o que mudou, por quê e como foi validado.

## Purpose and success

O PR #54 (branch `feat/husky-pre-commit`, ainda aberto) colocou o `check` no `git commit` com a base `HEAD`. A revisão de 07/12/2026 achou três falhas, e o mantenedor pediu as três correções nessa mesma branch e nesse mesmo PR:

1. **Commit de merge com conflito.** Depois de `git merge main` com conflito, o `git commit` que fecha o merge roda o hook. O `HEAD` ainda é a ponta da branch, então tudo o que veio da `main` conta como não commitado: com mais de 25 `.kf` de produção chegando, o commit é recusado com `scope-too-large`, e a única saída é `--no-verify`. Depois da mudança, durante um merge, lint, duplicação e mutação olham só os arquivos que diferem **dos dois pais** (`HEAD` e `MERGE_HEAD`): as resoluções de conflito e os arquivos mudados dos dois lados. O que é idêntico a um dos pais já foi verificado de onde veio.
2. **Falha segura.** Hoje, se o `git` falhar dentro de `scripts/pre-commit.mjs`, as listas saem vazias e o `check` roda como se o disco estivesse igual ao commit. Depois, o commit é recusado com o erro do Git, sem rodar o `check`.
3. **Opção sem valor.** Hoje `npm run check -- --since` (sem a referência) cai em silêncio na base `main`. Depois, o comando sai com erro de uso e não roda nenhum passo.

Sucesso, observado por quem commita:

- Branch com conflito em `Meteor.kf` ao trazer a `main`, que também mudou `Background.kf`: resolvido o conflito, `git commit` roda o `check` e a mutação recebe só `Meteor.kf`.
- Commit comum (sem merge) continua exatamente como no PR #54.
- `node scripts/pre-commit.mjs --root <diretório fora de um repositório Git>` sai com 1, mensagem `pre-commit: cannot inspect the working tree: ...`, e o `check` não roda.
- `node scripts/check.mjs --since` sai com 2, `--since needs a value` no stderr, e nenhum passo roda.

## Context and limits

Código atual (`feat/husky-pre-commit` em `00cfa68`):

- `scripts/git-changes.mjs:15` `changedAgainstBase(root, base)` faz `git merge-base <base> HEAD` e `git diff --name-only -z --diff-filter=d <merge-base>`, mais os não rastreados. Com `base = 'HEAD'`, o merge-base é o próprio `HEAD`. Durante um merge o `HEAD` ainda é o commit anterior ao merge, então trocar a base para `main` **não** resolve o problema 1: `merge-base main HEAD` é o antigo ponto de separação, e a diferença inclui de novo tudo o que veio da `main`. Por isso a comparação com `MERGE_HEAD` precisa ser um diff direto contra ele, sem `merge-base`.
- `scripts/check.mjs`: `scoped(...)` repassa `--since` a `lint:sensor` e `dup:sensor`; `mutationStep(root, since)` aplica os limites (25 arquivos, `budgetMs` 85000, 90 s) quando `since !== BASE`.
- `scripts/kof-sensor-run.mjs`: lint e duplicação sem caminhos usam `changedKofFiles(root, since)`.
- `scripts/sensor-arguments.mjs`: `OPTIONS = new Set(['--root', '--since'])`; a opção pega o argumento seguinte, seja ele qual for, inclusive `undefined`.
- `scripts/pre-commit.mjs`: `listed()` ignora o status do `git`; sem nada fora do commit, roda `node scripts/check.mjs --since HEAD`.
- Testes: `test/sensors/check.test.mjs` (`aCheckedProject`, `withScopeEchoingKofMut`, `calls`), `test/sensors/pre-commit.test.mjs` (`aCommittingProject`, `checkStub` que grava os argumentos em `check.log`), `test/sensors/project.mjs` (`aProject`, `git`, `runSensorWith`).

Observado na revisão (repositório descartável com um pre-commit que imprime o estado): merge com conflito roda o pre-commit com `MERGE_HEAD` definido; merge sem conflito não roda o hook. Rebase e cherry-pick não precisam de tratamento: o `HEAD` lá é o commit anterior da sequência, então a base `HEAD` já olha só a mudança aplicada.

Fora do escopo: rodar o hook em merges sem conflito; mudar a ordem dos passos para recusar `scope-too-large` antes dos testes; a mutação no Stop do Codex (próximo plano).

Trabalhe na branch existente `feat/husky-pre-commit`, que pertence ao PR #54 e está limpa e em dia com `origin`. Não crie branch nova. Ao final, o commit que remove este arquivo segue a regra de `.agent/README.md`.

## Definitions

- **Pais do merge**: `HEAD` (a ponta da branch antes do merge) e `MERGE_HEAD` (o commit que está entrando). Durante um merge em andamento, `git rev-parse -q --verify MERGE_HEAD` sai com 0; fora dele, com 1 e sem saída; qualquer outro status é erro.

## Decisions

1. **Nova opção `--merge-head <ref>`, entendida por `sensorArguments` e repassada pelo `check` a `lint:sensor`, `dup:sensor` e mutação.** Com ela, `changedAgainstBase` devolve só os arquivos que aparecem no diff contra a base **e** no diff direto (`git diff --name-only -z --diff-filter=d <ref>`, sem `merge-base`) contra `<ref>`, mais os não rastreados. Os limites de tamanho continuam, porque a base é `HEAD`. O SKIP diz `against HEAD and MERGE_HEAD`. O `pre-commit.mjs` passa `--since HEAD --merge-head MERGE_HEAD` quando há merge em andamento, e só `--since HEAD` fora dele.
   Alternativas descartadas: base `main` durante o merge (não resolve, ver Context); `--since` repetido (mudaria o tipo de `since` em todos os scripts); documentar e usar `--no-verify` (o mantenedor escolheu corrigir).
2. **O pre-commit falha fechado.** Qualquer comando `git` do `pre-commit.mjs` (`diff`, `ls-files`, `rev-parse` do `MERGE_HEAD`) com status inesperado recusa o commit com `pre-commit: cannot inspect the working tree: <primeira linha do stderr do git>` em stderr, exit 1, sem rodar o `check`. Para o `rev-parse`, status 1 sem saída significa "sem merge" e não é erro.
3. **Opção sem valor é erro de uso, exit 2.** Em `sensorArguments`, `--root`, `--since` e `--merge-head` exigem um valor que exista e não comece com `--`. Sem ele, o script escreve `<opção> needs a value` em stderr e sai com 2 antes de qualquer passo. O exit 2 separa erro de uso de um `check` reprovado (1). Vale para todo script que usa `sensorArguments`; confira que nenhum chamador atual (hooks do Codex, `package.json`, testes) passa opção sem valor.

## Milestones

Cada comportamento entra por TDD (skill `tdd-behavior-autonomous-quiet`), observado de fora: exit, stdout/stderr, o `scope.json` recebido pelo `kof-mut` falso e os argumentos gravados pelos stubs. Registre no PR o red esperado e o observado de cada ciclo.

### M1. `--merge-head` no `check`

Edições: `scripts/sensor-arguments.mjs`, `scripts/git-changes.mjs`, `scripts/check.mjs`, `scripts/kof-sensor-run.mjs`.

Testes em `test/sensors/check.test.mjs`, com um ajudante que monta o merge real no projeto temporário: na `main`, mudar `src/main/kof/Game.kf` e criar `src/main/kof/Incoming.kf`; numa branch criada antes disso, mudar `Game.kf` de outro jeito; `git merge main` (conflito em `Game.kf`), escrever a resolução, `git add -A`.

- `--since HEAD --merge-head MERGE_HEAD`: o `kof-mut` falso recebe `["src/main/kof/Game.kf"]`, sem `Incoming.kf`; lint e dup são chamados com `--since HEAD --merge-head MERGE_HEAD`.
- No mesmo estado, só `--since HEAD`: o falso recebe `Game.kf` e `Incoming.kf` (o errado plausível que o teste acima distingue, e o comportamento de commit comum que continua).
- Merge em que a resolução fica igual à versão da `main` e nada mais mudou dos dois lados: `mutation  SKIP (no production Kof file changed against HEAD and MERGE_HEAD)`.

Um teste em `lint-sensor.test.mjs` no mesmo padrão do teste `since HEAD` existente: com `--merge-head`, um achado num arquivo só vindo da `main` não aparece.

Validação: `npm run test:sensors` exit 0.

### M2. O pre-commit reconhece o merge

Edição: `scripts/pre-commit.mjs`.

Testes em `test/sensors/pre-commit.test.mjs`, com o `checkStub`:

- merge com conflito resolvido e tudo adicionado: `check.log` tem `--since HEAD --merge-head MERGE_HEAD`;
- o teste atual de commit comum continua com `--since HEAD` (prova que a opção só aparece no merge).

Validação: `npm run test:sensors` exit 0.

### M3. Falha segura no pre-commit

Edição: `scripts/pre-commit.mjs` (decisão 2).

Teste: `runSensorWith(process.env, 'pre-commit.mjs', <diretório temporário sem git init>)` sai com 1, stderr começa com `pre-commit: cannot inspect the working tree: `, e nenhum `check.log` é criado. Para o red, confira que hoje esse caso chama o `check` (o diretório precisa conter o `scripts/check.mjs` stub para o erro ser observável) e registre a saída observada.

Validação: `npm run test:sensors` exit 0.

### M4. Opção sem valor

Edição: `scripts/sensor-arguments.mjs` (decisão 3).

Testes em `check.test.mjs`: `check.mjs --since` e `check.mjs --since --merge-head MERGE_HEAD` saem com 2, stderr com `--since needs a value`, sem `calls.log`. Um terceiro caso com `--merge-head` sem valor. Lembre que `runSensorWith` já põe `--root <dir>` antes dos argumentos.

Validação: `npm run test:sensors` exit 0.

### M5. Documentação

- `SENSORS.md`: no parágrafo do `--since`, a opção `--merge-head`; na seção Pre-commit, o que acontece num commit de merge com conflito (exemplo de 30 arquivos chegando e um resolvido), a recusa quando o Git falha e o exit 2 de opção sem valor.
- `docs/desenvolvimento.md` e `docs/desenvolvimento.pt_BR.md`: uma frase sobre o merge com conflito onde o pre-commit é descrito (linha ~137 do inglês).
- `.agent/README.md` só muda se alguma frase ficar falsa.

Validação: `npm run docs:sensor` exit 0.

### M6. Aceite com Git, husky e KofMut reais

Num clone descartável em `.agent/tmp/pre-commit-merge-acceptance/` (`git clone` do checkout, `git switch feat/husky-pre-commit`, `npm install`), sem push. Crie os commits de preparação com `--no-verify`, já que só o commit do merge é o objeto do teste:

1. Na `feat/husky-pre-commit` do clone, `git switch -c base-probe`. Crie `probe-main` a partir dela: reescreva a linha `y > Rules.WORLD_HEIGHT` de `src/main/kof/sifuture/game/Meteor.kf` como `Rules.WORLD_HEIGHT < y` e acrescente uma linha em branco no fim de `src/main/kof/sifuture/game/Background.kf`; commit.
2. Volte para `base-probe`, `git switch -c probe-branch`, reescreva a mesma linha como `y > (Rules.WORLD_HEIGHT)`; commit.
3. `git merge probe-main`: conflito em `Meteor.kf`. Resolva com `(Rules.WORLD_HEIGHT) < y`, equivalente e diferente dos dois pais (confira antes que a linha original ainda é `y > Rules.WORLD_HEIGHT`); `git add -A`; `time git commit --no-edit`.

Esperado: na saída, lint e dup com `--merge-head MERGE_HEAD`, o `> kof-mut` com escopo só `Meteor.kf` (sem `Background.kf`), `CHECK: PASS`, commit de merge criado. Anote o tempo.

4. `node scripts/pre-commit.mjs --root /tmp/<diretório vazio>`: recusa `cannot inspect the working tree`.
5. `npm run check -- --since`: exit 2, `--since needs a value`.

Registre no PR os comandos, os trechos de saída e os tempos. Apague o clone ao fim.

## Progress

- [x] M1. `--merge-head` no `check`. Red, esperado e observado: no merge, lint e dup recebiam só `--since HEAD` e o KofMut recebia `["src/main/kof/Game.kf","src/main/kof/Incoming.kf"]`; no lint, `FAIL (2 findings)` com o achado de `Old.kf`, que veio só da `main` (observado com `scripts/kof-sensor-run.mjs` revertido para `00cfa68`). O teste do SKIP passou de primeira, porque o ciclo anterior já trouxe a mensagem; o red dele foi observado por sabotagem (mensagem sem `MERGE_HEAD`). Sabotagens que os testes recusam: união em vez de interseção, diff contra o `merge-base` do `MERGE_HEAD` em vez do diff direto. `npm run test:sensors`: 88 pass.
- [x] M2. O pre-commit reconhece o merge. Red, esperado e observado: `check.log` com `--since HEAD` em vez de `--since HEAD --merge-head MERGE_HEAD`. O teste de commit comum continua exigindo só `--since HEAD`. `npm run test:sensors`: 89 pass.
- [x] M3. Falha segura. Red, esperado e observado: exit 0 em vez de 1; à mão, `node scripts/pre-commit.mjs --root <diretório sem git>` saiu com 0 e gravou `--since HEAD` no `check.log` do stub. Depois: exit 1, `pre-commit: cannot inspect the working tree: warning: Not a git repository. Use --no-index to compare two paths outside a working tree`, sem `check.log`. `npm run test:sensors`: 90 pass.
- [x] M4. Opção sem valor. Red, esperado e observado: nos três casos o `check` rodou os passos (o stderr trazia o aviso do stub do unittest) em vez de `--since needs a value` com exit 2. Nenhum chamador atual passa opção sem valor: `.codex/hooks.json` e `scripts/edit-sensors.mjs` sempre passam `--root <raiz>`, e o `package.json` não passa opções. Checkpoint: `npm run -s check -- --since` e `node scripts/lint-sensor.mjs --root` saem com 2 e a mensagem. `npm run test:sensors`: 91 pass.
- [x] M5. Documentação: `SENSORS.md` (parágrafo do `--merge-head` e do exit 2; na seção Pre-commit, o merge com conflito com o exemplo de 30 arquivos e a recusa quando o Git falha) e uma frase nos dois guias de desenvolvimento. `.agent/README.md` não ficou falso. `npm run docs:sensor`: exit 0.
- [x] M6. Aceite real, no clone descartável (apagado ao fim). As mudanças ainda não commitadas entraram na `base-probe` como commit de preparação `--no-verify`, porque o clone só traz o que está commitado. `git merge probe-main` deu conflito só em `Meteor.kf`, com `Background.kf` vindo da `probe-main`; resolvido com `(Rules.WORLD_HEIGHT) < y`. `time git commit --no-edit`: lint e dup com `--since HEAD --merge-head MERGE_HEAD`, relatório do KofMut `complete` com `scope` `["src/main/kof/sifuture/game/Meteor.kf"]` (26 mutantes, 26 mortos, 39 s), `CHECK: PASS`, commit de merge criado, `real 1m13.387s`. Passo 4: exit 1, `pre-commit: cannot inspect the working tree: warning: Not a git repository. ...`. Passo 5: exit 2, `--since needs a value`.
- [x] Validação final: `npm run test:sensors` exit 0 (91 pass) na segunda rodada; a primeira teve 3 falhas sem relação com esta mudança (`ClassNotFoundException: sifuture.sensors.Analyzer$FunctionMetrics` em `edit-hook`, `lint-sensor` e `sensors-debt`), porque `scripts/kof-sensors/run` roda `mvn compile` no mesmo `target/classes` enquanto outros arquivos de teste leem as classes em paralelo. `npm run sensors:doctor` exit 0. `npm run check` exit 0, `CHECK: PASS`, `mutation  SKIP (no production Kof file changed against main)`.
- [ ] Atualização da descrição do PR #54 e remoção deste arquivo.

## Validation

No checkout da branch, depois de `npm install`:

```bash
npm run test:sensors
npm run sensors:doctor
npm run check
```

Esperado: os três saem com 0; o `check` termina com `CHECK: PASS` e, sem `.kf` de produção alterado contra `main`, `mutation  SKIP (no production Kof file changed against main)`. Todos os commits desta execução passam pelo pre-commit sem `--no-verify`.

Depois do push, atualize a descrição do PR #54 (`gh pr edit 54 --body-file ...`), acrescentando as três correções, a tabela de red esperado e observado, o aceite do M6 e o que ficou sem verificar. Preserve o conteúdo atual.

| Critério | Fonte | Exemplo | Verificação | Evidência esperada |
| --- | --- | --- | --- | --- |
| Merge olha só o que difere dos dois pais | revisão de 07/12; decisão 1 | conflito em `Game.kf`, `Incoming.kf` vindo da `main` → só `Game.kf` | M1; M6 passo 3 | `scope.json` do falso; saída real |
| Commit comum não muda | PR #54 | sem merge → `--since HEAD` só | M2; testes existentes | `check.log`; suíte verde |
| Merge sem nada novo não roda KofMut | decisão 1 | resolução igual à `main` → SKIP | M1 | linha SKIP |
| Git falhando recusa o commit | revisão; decisão 2 | diretório sem repositório → exit 1, sem check | M3; M6 passo 4 | stderr; ausência de `check.log` |
| Opção sem valor é erro | revisão; decisão 3 | `--since` sozinho → exit 2, nenhum passo | M4; M6 passo 5 | stderr; ausência de `calls.log` |

Obrigações do executor antes de entregar:

- Reconferir cada expectativa contra a fonte citada, separadamente de conferir se o teste a demonstra.
- Confirmar que cada teste novo falha pelo motivo do comportamento (red) e distingue o certo de um errado plausível: diff contra o `merge-base` em vez de direto contra `MERGE_HEAD`; união em vez de interseção; falha do Git tratada como lista vazia; opção sem valor caindo na base `main`.
- Registrar no PR, para cada critério, comando, resultado observado e onde está a evidência; listar o que ficou sem verificar.

## Risks

- **Arquivo novo dos dois lados.** Um arquivo criado na `main` e, de outro jeito, na branch difere dos dois pais e entra no escopo. É o comportamento desejado (há resolução), mas confira no M1 que um arquivo só criado na `main` não entra.
- **Exit 2 em todos os sensores.** A decisão 3 vale para todo script que usa `sensorArguments`. Se algum chamador depender de opção sem valor, pare e registre antes de mudar.
- **`MERGE_HEAD` como texto.** O `check` recebe o nome `MERGE_HEAD`, não o SHA. Ele resolve no mesmo repositório enquanto o merge está em andamento, que é o único momento em que o pre-commit o passa.
