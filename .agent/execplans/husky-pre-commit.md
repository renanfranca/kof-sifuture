# Pre-commit com husky sobre o que ainda não foi commitado

Plano de execução. Vive em `.agent/execplans/` enquanto a branch da mudança estiver aberta; o pull request que conclui o trabalho remove este arquivo e resume o que mudou, por quê e como foi validado.

## Purpose and success

Hoje nada roda quando alguém commita no kof-sifuture. O `npm run check` é manual e olha tudo o que a branch mudou contra `main`. Depois desta mudança, cada `git commit` roda o `check` sobre o que ainda não foi commitado, como no katacombs-kata-ts, e um commit grande demais é recusado com o pedido de dividir. O `npm run check` digitado à mão continua contra `main`, como fechamento da entrega.

Sucesso, observado por quem commita:

- Depois de `npm install`, um `git commit` que muda uma linha de `src/main/kof/sifuture/game/Meteor.kf` roda o `check` com a base no último commit: lint, duplicação e mutação olham só `Meteor.kf`; type checks e testes rodam no projeto inteiro. Com tudo verde, o commit é criado.
- Um `check` reprovado recusa o commit.
- Se o disco tem qualquer coisa fora do commit (arquivo alterado sem `git add`, parte de um arquivo deixada de fora com `git add -p`, arquivo novo sem `git add`), o commit é recusado antes do `check`, com a lista dos arquivos e o que fazer.
- Mais de 25 arquivos `.kf` de produção alterados, ou mutação que não termina em 90 s, recusam o commit com `scope-too-large` e o pedido de dividir.
- `npm run check` sem opção continua contra `main`, sem limite de arquivos nem de tempo.
- `npm run sensors:doctor` diz se o hook está instalado.

## Context and limits

Decisões do mantenedor em 07/12/2026, registradas depois de comparar com o katacombs-kata-ts e com o plano mestre dos sensores (`git show agent-records-2026-12:.agent/sensor-plans/2026-10-15_FEATURE_sifuture-quality-sensors-exec-plan.md`):

- **husky** instala o hook. É a primeira dependência npm do projeto (`devDependencies`), instalada pelo script `prepare` no `npm install`.
- O pre-commit roda **o `check` inteiro**, sem a variação `SENSORS=agent`/`check:behavioral` do katacombs: os sensores baratos daqui já olham só os arquivos alterados, então repetir custa pouco.
- A **base** do `check` no pre-commit é o último commit (`HEAD`); o `check` manual continua com a base `main` (o fechamento do plano mestre, e o CI futuro, pendente no Notion).
- **Limites só com a base `HEAD`**: no máximo 25 arquivos `.kf` de produção e 90 s de mutação, com 85 s para o KofMut, os números do katacombs e do plano mestre para o Stop.
- **O disco precisa ser igual ao commit.** Type checks, testes e KofMut leem o disco e compilam o projeto inteiro; um arquivo fora do commit mudaria o resultado. Alternativas descartadas: verificar o disco e documentar a limitação (como o katacombs), ou esconder o resto com `git stash --keep-index` (risco de perder trabalho se interrompido).

Código atual (`main` em `bafec93`):

- `scripts/check.mjs`: `checkSteps` roda `secret:sensor` (gitleaks em todos os arquivos publicáveis), `types:jvm`, `types:js`, `types:fixtures`, testes Python, `kof tests:jvm`, `kof tests:js`, `lint:sensor`, `dup:sensor`, `docs:sensor` e `mutation`. `mutationStep` filtra `src/main/kof/` de `changedKofFiles(root)` e chama `mutate(root, scope)`; sem arquivo, SKIP `no production Kof file changed against main`.
- `scripts/git-changes.mjs`: `BASE = 'main'`; `changedAgainstBase(root, base)` faz `git merge-base base HEAD`, `git diff --name-only -z --diff-filter=d <merge-base>` e soma os não rastreados. Com `base = 'HEAD'`, o merge-base é o próprio `HEAD`, e o resultado é o que ainda não foi commitado.
- `scripts/kof-sensor-run.mjs`: lint e duplicação, chamados sem caminhos, usam `changedKofFiles(root)`; o SKIP diz `no Kof files changed against main`. Também é usado pelos hooks do Codex com caminhos explícitos, que não mudam.
- `scripts/sensor-arguments.mjs`: entende só `--root <dir>`; o resto vira lista de caminhos.
- `scripts/mutation-step.mjs`: `mutate(root, scope)` grava `scope.json`, chama `kof-mut run ... --config kof-mut.json` com `spawnSync` sem timeout e traduz o exit. `kof-mut.json` tem `"budgetMs": 0`.
- `scripts/sensors-doctor.mjs`: lista ferramentas, scripts do `package.json` e hooks do Codex.
- Testes em `test/sensors/*.test.mjs` (`npm run test:sensors`), com projetos Git temporários de `test/sensors/project.mjs` e `kof-mut` falso no `PATH` em `check.test.mjs`.

Contrato do KofMut usado (`~/projects/kof-mut`, `docs/cli.md` e `docs/report-format.md`): `--config` aceita caminho absoluto; `budgetMs > 0` é um orçamento global, e ao esgotar o relatório fica `incomplete` (exit 3) com mutantes `Timeout` ou `Pending`. O passo já transforma `incomplete` em FAIL; o que muda é a mensagem quando a causa é orçamento.

Fora do escopo: a mutação no Stop do Codex (M4 do plano mestre, próximo plano); hooks do Claude Code; CI; a remoção das linhas no KofMut 0.3.0, que não afeta este plano porque o kof-sifuture só manda caminhos; `git commit --no-verify`, rebase e merge sem conflito não passam pelo pre-commit, e isso fica documentado como risco aceito.

Comece numa branch nova a partir de `main` limpa (skill `create-git-branch`; sugestão `feat/husky-pre-commit`).

## Definitions

- **Base**: o commit contra o qual o `check` calcula os arquivos alterados. `main` no `check` manual; `HEAD` no pre-commit.
- **Fora do commit**: arquivo listado por `git diff --name-only` (mudança sem `git add`) ou por `git ls-files --others --exclude-standard` (arquivo novo sem `git add`). Arquivos ignorados pelo `.gitignore` (incluindo `.agent/tmp/`, decisão 5) e pela exclusão local não contam.

## Decisions

1. **A base entra como opção do `check`: `npm run check -- --since HEAD`.** O padrão continua `main`. `sensorArguments` passa a entender `--since <ref>` além de `--root`; o `check` repassa a opção a `lint:sensor`, `dup:sensor` e ao passo `mutation`. As mensagens de SKIP passam a nomear a base (`against HEAD`, `against main`). Alternativa descartada: variável de ambiente, invisível na linha de comando registrada no log.
2. **A conferência do disco mora num script próprio, `scripts/pre-commit.mjs`.** O `.husky/pre-commit` só chama `node scripts/pre-commit.mjs`. O script lista o que está fora do commit; se houver algo, sai com 1 sem rodar o `check`; senão roda `node scripts/check.mjs --since HEAD` e devolve o exit dele. Assim a regra é testável em `test/sensors/` sem o husky. Mensagem, em inglês como o resto da saída dos sensores:

   ```
   pre-commit: the working tree has changes outside this commit, and check would test them too:
     src/main/kof/Other.kf (changes not staged)
     notes.txt (new file not added)
   Add them to the commit, or set them aside with `git stash --include-untracked` and commit again.
   ```

3. **Limites aplicados pelo passo `mutation` quando a base não é `main`.** Mais de 25 arquivos de produção: FAIL `scope-too-large: <n> production Kof files changed since HEAD, more than 25; split this commit` sem chamar o KofMut. Até 25: o passo grava no diretório temporário uma cópia de `kof-mut.json` com `"budgetMs": 85000`, passa o caminho absoluto em `--config` e dá a `spawnSync` um `timeout` de 90 s. Relatório `incomplete` com `durationMs` do relatório maior ou igual ao orçamento (85000), ou processo morto pelo timeout externo: FAIL `scope-too-large: mutation did not finish within 90 s; split this commit`. Com a base `main`, nada muda: sem teto, `budgetMs: 0`, sem timeout.

   **Regra do orçamento esgotado, conferida no KofMut 0.2.0 durante a execução.** A ideia inicial, "algum mutante `Timeout` ou `Pending`", não bastava. `Timeout` também vem do limite de cada comando (`commandTimeoutMs`, 30 s aqui), por exemplo um mutante que cria um laço infinito; tratá-lo como orçamento mandaria dividir um commit que dividir não resolve. E o orçamento pode acabar sem nenhum `Pending`: no baseline (sem mutantes no relatório), ou com todos os mutantes ativos virando `Timeout`. O `durationMs` do topo do relatório conta desde a entrada em `run`, o mesmo relógio do orçamento (`docs/cli.md`, "Timeouts and cancellation"; `budgetExpired` em `src/main/kof/kofmut/Evidence.kf`), então `incomplete` com `durationMs >= budgetMs` identifica exatamente o orçamento esgotado. Um `incomplete` por outro motivo continua com a mensagem atual.
4. **O doctor mostra o hook.** Uma linha `pre-commit` fica ok quando `git config core.hooksPath` aponta para o diretório que o husky configura e `.husky/pre-commit` existe; senão, problema com `run npm install`. Confirme no husky instalado qual é esse diretório (no husky 9 é `.husky/_`).
5. **`.agent/tmp/` passa ao `.gitignore`.** Decidido na execução, no M6. Até aqui só a exclusão local (`.git/info/exclude`) deste checkout escondia `.agent/tmp/`. Num clone novo, o primeiro commit com mutação deixa relatório e logs do KofMut em `.agent/tmp/`, e o pre-commit recusava o commit seguinte listando esses quatro arquivos como `new file not added` (observado no clone de aceite). Com `/.agent/tmp/` no `.gitignore`, a evidência local fica fora do Git em qualquer clone. Alternativa descartada: o `pre-commit.mjs` ignorar `.agent/tmp/` por conta própria, regra escondida que o `git status` não mostraria. Reverter é tirar a linha; aí todo clone precisa da exclusão local. **Pendente com o mantenedor antes do PR:** o `AGENTS.md` (seção de evidência local) pede `/.agent/tmp/` na exclusão local e diz que ela não é compartilhada pelo Git; esta decisão contraria esse texto, que ficou sem alteração. Confirmar a linha no `.gitignore` e ajustar o `AGENTS.md`, ou tirar a linha e documentar a exclusão local como passo de preparação de todo clone.

## Milestones

Cada comportamento entra por TDD (skill `tdd-behavior-autonomous-quiet`), observado de fora: a saída e o exit do `check`, do `pre-commit.mjs` e do doctor, e o `scope.json` recebido pelo `kof-mut` falso. Registre no PR o red esperado e o observado de cada ciclo.

### M1. `check --since HEAD` olha só o que ainda não foi commitado

Edições: `scripts/sensor-arguments.mjs` (`--since`), `scripts/check.mjs` (repassa a base, mensagem do SKIP), `scripts/kof-sensor-run.mjs` (usa a base recebida; mensagem do SKIP).

Testes em `test/sensors/check.test.mjs`, com `aCheckedProject` e o `kof-mut` falso que registra o escopo:

- arquivo de produção alterado e commitado numa branch a partir de `main`, mais outro alterado sem commit: `--since HEAD` manda ao KofMut só o não commitado; sem a opção, os dois (o comportamento de hoje continua);
- nada alterado desde `HEAD`, com commits na branch: `mutation  SKIP (no production Kof file changed since HEAD)`;
- lint e duplicação com `--since HEAD` ignoram um `.kf` só commitado na branch (ver como os testes existentes de `lint-sensor.test.mjs` ou `dup-sensor.test.mjs` montam o caso e seguir o mesmo padrão).

Validação: `npm run test:sensors` exit 0.

### M2. Limites de tamanho com a base `HEAD`

Edições: `scripts/mutation-step.mjs` e `scripts/check.mjs`, conforme a decisão 3.

Testes:

- 26 arquivos de produção não commitados com `--since HEAD`: FAIL `scope-too-large ... 26 ... more than 25 ...`, sem linha `> kof-mut` na saída; o `check` sai com 1;
- os mesmos 26 sem a opção: o KofMut falso é chamado com os 26 (o fechamento não tem teto);
- 25 arquivos com `--since HEAD`: o KofMut é chamado (fronteira);
- com `--since HEAD`, o `--config` recebido pelo falso é um caminho absoluto cujo JSON tem `budgetMs` 85000 e as demais chaves iguais a `kof-mut.json`; sem a opção, `--config kof-mut.json`;
- relatório `incomplete` com `durationMs` 85012 e `--since HEAD`: FAIL `scope-too-large: mutation did not finish within 90 s ...`; `incomplete` com um mutante `Timeout` e `durationMs` 31000 (timeout de comando), ou sem a opção, continua com a mensagem atual;
- timeout externo: um falso que dorme mais que o limite. Para não esperar 90 s no teste, o limite externo pode vir de uma variável lida só pelos testes, por exemplo `SIFUTURE_MUTATION_TIMEOUT_MS`; documente-a no PR como gancho de teste e não na documentação de uso.

Validação: `npm run test:sensors` exit 0.

### M3. `scripts/pre-commit.mjs` recusa o que está fora do commit

Testes novos em `test/sensors/pre-commit.test.mjs`, com projeto temporário e um `scripts/check.mjs` falso que registra os argumentos recebidos (seguir o padrão de stubs de `check.test.mjs`):

- tudo preparado: chama o check com `--since HEAD` e devolve o exit dele (0 e 1);
- `Meteor.kf` preparado e depois alterado de novo: exit 1, mensagem com `(changes not staged)`, check não chamado;
- outro arquivo alterado sem `git add`: idem;
- arquivo novo sem `git add`: exit 1 com `(new file not added)`;
- arquivo ignorado pelo `.gitignore` presente: não bloqueia;
- nome com espaço: aparece inteiro na lista (use `-z`).

Validação: `npm run test:sensors` exit 0.

### M4. husky instalado e doctor

Edições:

- `npm install --save-dev husky` (versão atual estável; registre a resolvida) e `npx husky init`, depois troque o conteúdo de `.husky/pre-commit` por `node scripts/pre-commit.mjs`. Confira que `package.json` ganhou `"prepare": "husky"` e `devDependencies.husky`, e que `package-lock.json` foi criado. Acrescente `node_modules/` ao `.gitignore`.
- `scripts/sensors-doctor.mjs`: linha `pre-commit` (decisão 4), com teste em `test/sensors/sensors-doctor.test.mjs` para instalado e não instalado.
- Confira que `docs:sensor` e a lista de scripts do doctor aceitam o `prepare` (ele não é `node <arquivo>`).

Validação: `npm run test:sensors` e `npm run sensors:doctor` exit 0, com `pre-commit` ok depois do `npm install`.

### M5. Documentação

- `SENSORS.md`: na seção do `check`, a opção `--since`, os limites só com base diferente de `main`, as duas mensagens `scope-too-large`; uma seção curta do pre-commit: o que roda, a regra do disco igual ao commit, a saída com `git stash --include-untracked`, e o que não passa por ele (`--no-verify`, rebase, merge sem conflito).
- `docs/desenvolvimento.md` e `docs/desenvolvimento.pt_BR.md`: a frase "`package.json` holds only scripts, with no npm dependencies" deixa de valer; `npm install` passa a ser passo de preparação do clone; o pre-commit e como agir quando ele recusa.
- `.agent/README.md`, "Validate": o pre-commit roda `check --since HEAD`; o `check` manual continua contra `main`.

Validação: `npm run docs:sensor` exit 0. Busque "no npm dependencies" e "against main" na documentação para não sobrar frase desatualizada.

### M6. Aceite com Git, husky e KofMut reais

Num clone descartável em `.agent/tmp/pre-commit-acceptance/` (`git clone` do checkout, `npm install`, `git switch -c probe`), sem push:

1. Reescreva uma linha de `src/main/kof/sifuture/game/Meteor.kf` sem mudar o comportamento (por exemplo `y > Rules.WORLD_HEIGHT` para `Rules.WORLD_HEIGHT < y`), `git add`, `git commit -m probe`. Esperado: a saída mostra `check` com `--since HEAD`, a mutação manda só `Meteor.kf`, `CHECK: PASS`, commit criado. Anote o tempo total com `time git commit ...` e o do passo `mutation`.
2. Altere `Background.kf` sem `git add` e commite outra mudança preparada: recusa com a lista, sem `> ` de nenhum passo do check.
3. Toque 26 arquivos de produção com uma linha em branco no fim, `git add -A`, commite: recusa com `scope-too-large ... 26 ...`.
4. No clone, `npm run check` sem opção na branch `probe`: a mutação olha `Meteor.kf` contra `main`, sem limite.

Registre no PR os comandos, os trechos de saída e os tempos. Apague o clone ao fim.

## Progress

- [x] M1. `--since HEAD`. As mensagens de SKIP usam `against <base>` nas duas bases (decisão 1), também no teste de mutação que o M1 descrevia com `since HEAD`. Testes em `check.test.mjs` e `lint-sensor.test.mjs`; red confirmado com os scripts revertidos.
- [x] M2. Limites com base `HEAD`. Regra do orçamento pelo `durationMs` (decisão 3). `test:sensors` 80/80.
- [x] M3. `pre-commit.mjs`. Recusa sai em stderr. Testes em `pre-commit.test.mjs`; o de arquivo ignorado falha se `--exclude-standard` sair do script.
- [x] M4. husky 9.1.7 (`^9.1.7` no `package.json`), `core.hooksPath` `.husky/_`. O doctor ganhou a seção `Git hooks`; a linha fica ok com `core.hooksPath` igual a `.husky/_`, `.husky/_/pre-commit` e `.husky/pre-commit` presentes. `docs:sensor` e a lista de comandos do doctor ignoram o `prepare`, que não é `node <arquivo>`.
- [x] M5. `SENSORS.md` (opção `--since`, limites, seção Pre-commit), `docs/desenvolvimento.md`, `docs/desenvolvimento.pt_BR.md`, `.agent/README.md`. As menções restantes a `against main` descrevem o `check` manual.
- [x] M6. Aceite em clone descartável do checkout, com os arquivos da branch num commit de preparação feito com `--no-verify` e a `main` local criada de `origin/main`; clone apagado ao fim.
  1. `Meteor.kf` linha 56 `y > Rules.WORLD_HEIGHT` → `Rules.WORLD_HEIGHT < y`, `git commit -m probe`: `lint`/`dup` com `--since HEAD`, KofMut com `--config` absoluto em `/tmp/sifuture-mutation-*/kof-mut.json`, relatório `complete`, escopo só `Meteor.kf`, 26 mutantes mortos, `durationMs` 41052; `CHECK: PASS`, commit criado; `time` total 1m16,5s.
  2. Primeira tentativa: recusa listou `Background.kf (changes not staged)` e os quatro arquivos de evidência do KofMut em `.agent/tmp/` (origem da decisão 5). Depois do `.gitignore`: recusa só com `src/main/kof/sifuture/game/Background.kf (changes not staged)`, sem nenhuma linha `> `.
  3. 26 arquivos com linha em branco no fim: todos os passos PASS até `mutation  FAIL (scope-too-large: 26 production Kof files changed since HEAD, more than 25; split this commit)`, commit recusado em 32,5s. O teto só aparece depois dos type checks e testes, por estar no passo de mutação.
  4. `npm run check` na `probe`: `lint`/`dup` sem `--since`, KofMut com `--config kof-mut.json`, escopo `Meteor.kf` contra `main`, relatório `complete`, `CHECK: PASS` em 1m13s.

- [x] Validação final no checkout da branch: `npm run test:sensors` exit 0 (85/85); `npm run sensors:doctor` exit 0 com `pre-commit  .husky/pre-commit  ok`; `npm run check` exit 0, `CHECK: PASS` em 29s, `lint:sensor`, `dup:sensor` e `mutation` em SKIP `against main`.

  Não verificados com KofMut real: o orçamento de 85 s esgotado e o timeout externo de 90 s (só com o falso dos testes). O gancho `SIFUTURE_MUTATION_TIMEOUT_MS` existe só para os testes.

## Validation

Do mais estreito ao mais amplo, no checkout da branch, depois de `npm install`:

```bash
npm run test:sensors
npm run sensors:doctor
npm run check
```

Esperado: os três saem com 0; o doctor mostra `pre-commit` ok; o `check` termina com `CHECK: PASS` e, sem `.kf` de produção alterado contra `main`, `mutation  SKIP (no production Kof file changed against main)`. O commit final da execução passa pelo próprio pre-commit: ele deve ser criado sem `--no-verify`, e isso também é evidência.

| Critério | Fonte | Exemplo | Verificação | Evidência esperada |
| --- | --- | --- | --- | --- |
| Pre-commit olha só o não commitado | decisão do mantenedor; decisão 1 | `.kf` commitado na branch + outro não commitado → só o segundo | M1; M6 passo 1 | `scope.json` do falso; saída real |
| `check` manual continua contra `main` | plano mestre, fechamento | mesmos arquivos sem `--since` → os dois | M1; M6 passo 4 | `scope.json`; saída real |
| Disco igual ao commit | decisão do mantenedor | arquivo sem `git add` → recusa sem rodar o check | M3; M6 passo 2 | mensagem e ausência de passos |
| Commit grande é recusado | katacombs (`MOST_FILES = 25`, `MUTATION_BUDGET = 90_000`); plano mestre | 26 arquivos → `scope-too-large`; 25 → roda | M2; M6 passo 3 | saída e exit 1 |
| Mutação lenta é recusada | idem; contrato `budgetMs` do KofMut | `Pending` ou timeout → `scope-too-large ... 90 s` | M2 | saída do teste |
| Hook instalado é visível | decisão 4 | sem `npm install` → problema no doctor | M4 | saída do doctor |

Obrigações do executor antes de entregar:

- Reconferir cada expectativa contra a fonte citada, separadamente de conferir se o teste a demonstra.
- Confirmar que cada teste novo falha pelo motivo do comportamento (red) e distingue o certo de um errado plausível: base `main` em vez de `HEAD`, teto aplicado também ao `check` manual, verificar só os arquivos preparados em vez do disco inteiro.
- Registrar no PR, para cada critério, comando, resultado observado e onde está a evidência; listar o que ficou sem verificar.

## Risks

- **Tempo de cada commit.** Os type checks e os testes Kof JVM e JS rodam inteiros em todo commit. Não há medição registrada do `check` inteiro; o M6 mede. Se ficar pesado demais, a decisão de rodar tudo no commit volta ao mantenedor; não mude por conta própria.
- **Escapes.** `--no-verify`, rebase e merge sem conflito não rodam o pre-commit. O `check` manual contra `main` antes do PR, e o CI futuro, cobrem.
- **Arquivo solto bloqueia commits.** Um rascunho fora do `.gitignore` recusa qualquer commit. A mensagem diz como sair.
- **Primeira dependência npm.** Clones sem `npm install` não têm hook; o doctor aponta.
