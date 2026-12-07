# Mutação só nas linhas alteradas

Plano de execução. Vive em `.agent/execplans/` enquanto a branch da mudança estiver aberta; o pull request que conclui o trabalho remove este arquivo e resume o que mudou, por quê e como foi validado.

## Purpose and success

Hoje o passo `mutation` do `npm run check` manda ao KofMut cada arquivo de produção alterado contra `main` inteiro. Um PR que muda uma linha do `Meteor.kf` paga os 26 mutantes do arquivo; os 27 arquivos de `src/main/kof/sifuture/game/` deram 630 mutantes em cerca de 15 min ([mutation-performance.md](../mutation-performance.md)). O KofMut 0.2.0 aceita restringir um arquivo a intervalos de linhas. Depois desta mudança, o passo manda só as linhas adicionadas ou alteradas de cada arquivo, e o custo da mutação passa a acompanhar o tamanho da mudança.

Sucesso, observado por quem roda `npm run check`:

- Uma linha alterada num arquivo de produção gera `{"path": "...", "lines": [[n, n]]}` no `scope.json`; o relatório traz `lineRanges` só com essa linha e só mutantes dela.
- Um arquivo novo (não rastreado, ou adicionado na branch) vai inteiro, como string, e fica fora de `lineRanges`.
- Um arquivo que só perdeu linhas, só foi renomeado ou só mudou de permissão sai do escopo. Se todos saírem, o passo dá SKIP com `changed production Kof files add no lines: <caminhos>`. A mensagem `no production Kof file changed against main` continua só para quando nenhum arquivo de produção mudou.
- Um relatório cujo `lineRanges` difere do enviado, ou que não tem o campo, nunca vira SKIP.
- `npm run sensors:doctor` marca `kof-mut` como problema quando a versão instalada é menor que 0.2.0 e diz como reinstalar; com 0.2.0 ou mais nova, fica ok.
- Um KofMut antigo que recusa o escopo com exit 2 produz um FAIL que diz a versão e manda reinstalar, em vez de só `unavailable`.

## Context and limits

Código atual (`main` em `bafec93`):

- `scripts/git-changes.mjs`: `changedAgainstBase` calcula `git merge-base main HEAD`, depois `git diff --name-only -z --diff-filter=d <mergeBase>` (commitado e não commitado) mais os não rastreados. `changedKofFiles` filtra `.kf`. `scripts/kof-sensor-run.mjs` também usa `changedKofFiles` e **não muda de comportamento**.
- `scripts/check.mjs:56`, `mutationStep`: filtra `src/main/kof/` e chama `mutate(root, scope)`.
- `scripts/mutation-step.mjs`: grava `scope.json`, roda `kof-mut run`, traduz o exit. `foreignIdentity` (linha 62) compara `runId` e `report.scope` com a lista enviada, deduplicada e ordenada.
- `scripts/sensors-doctor.mjs:29`, `kofMutVersion`: mostra a primeira linha de `kof-mut --version` e o id da imagem; qualquer versão conta como ok (`ok: Boolean(version)`, linha 49).
- Testes em `test/sensors/check.test.mjs` e `test/sensors/sensors-doctor.test.mjs`, rodados por `npm run test:sensors`. Os testes de `check` montam um projeto Git temporário (`aCheckedProject`) e colocam um `kof-mut` falso no `PATH`: `withScopeEchoingKofMut` registra o `scope.json` recebido; `reportingKofMut` grava um relatório controlado por variáveis de ambiente.

Contrato do KofMut 0.2.0 (`~/projects/kof-mut` em `1737cbd`; `docs/cli.md`, seção "Restrict a file to line ranges", e `docs/report-format.md`), que esta mudança usa e não altera:

- Cada entrada do `scope.json` é uma string (arquivo inteiro) ou `{"path": "...", "lines": [[first, last], ...]}`, com linhas a partir de 1 e intervalos fechados.
- Só os candidatos cujo `location.line` cai nos intervalos são avaliados; os de fora não aparecem no relatório. Uma limitação em qualquer parte do arquivo continua impedindo `complete`.
- Exit 2, antes de qualquer comando, para objeto com campo extra, `lines` ausente ou vazio, intervalo malformado, `first < 1`, `first > last` ou `last` além da última linha. O KofMut nunca corta nem conserta um intervalo.
- O relatório mantém `scope` como lista ordenada de caminhos e ganha `lineRanges`: caminho restrito → intervalos normalizados (ordenados, sobrepostos e adjacentes fundidos); `{}` quando nada é restrito. `toolVersion` é `0.2.0`; `schemaVersion` continua 1.
- Intervalos sem candidatos dão `no_mutants` com exit 3, que `mutation-step.mjs` já transforma em SKIP.
- O KofMut 0.1.0 recusa entradas em objeto com exit 2. O KofMut não lê Git: as linhas são responsabilidade do kof-sifuture.
- `kof-mut --version` imprime `KofMut 0.2.0` e leva cerca de 2,5 s (sobe uma JVM).

Fora do escopo: mutação no CI do GitHub e medição no runner (pendências no Notion); qualquer mudança no KofMut; `kof-sensor-run.mjs`, os sensores baratos e o `stop-hook`.

Comece numa branch nova a partir de `main` limpa (skill `create-git-branch`; sugestão `feat/mutation-changed-lines`).

## Definitions

- **Hunk**: cada trecho de um `git diff`, aberto por um cabeçalho `@@ -a,b +c,d @@`. O lado `+c,d` descreve o arquivo atual: `d` linhas a partir da linha `c`. `d` omitido vale 1; `d = 0` quer dizer que o trecho só removeu linhas, e aí `c` é a linha anterior à remoção.
- **Lado novo**: o arquivo como está na árvore de trabalho, que é o que o KofMut copia e lê.

## Decisions

Acordadas com o mantenedor em 06/12/2026.

1. **Arquivo sem linha adicionada sai do escopo.** Só remoções, renomeação pura ou só mudança de permissão não geram intervalo, e o KofMut recusa `lines: []`. Se nenhum arquivo sobrar, SKIP com `changed production Kof files add no lines: <caminhos separados por vírgula>`. Alternativa descartada: mutar as linhas vizinhas de cada remoção; complica a regra e cobre pouco.
2. **Um único `git diff` com detecção de renomeação explícita.** Um teste em repositório temporário mostrou que `git diff -U0 <mergeBase> -- <arquivo>`, com o caminho do arquivo, esconde o lado antigo e transforma uma renomeação com edição em arquivo novo inteiro (`@@ -0,0 +1,30 @@`); sem esse filtro, o Git pareia a renomeação e o lado novo traz só a linha editada (`@@ -10 +10 @@`). O comando fica:

   ```bash
   git -c core.quotePath=false diff -U0 -M --no-color --no-ext-diff \
     --src-prefix=a/ --dst-prefix=b/ --diff-filter=d <mergeBase> -- src/main/kof/
   ```

   As opções fixam o que a configuração Git de quem roda poderia mudar (`diff.renames`, `diff.noprefix`, `color.diff`, `diff.external`). Na execução entrou também `--inter-hunk-context=0`, porque `diff.interHunkContext` funde hunks próximos e faria uma linha não alterada entrar no intervalo; o teste de configuração hostil cobre as cinco chaves. Uma renomeação vinda de fora de `src/main/kof/` aparece como arquivo novo e vai inteira; é conservador e aceito. Alternativa descartada: `--no-renames`, que faria uma renomeação pura mutar o arquivo inteiro.
3. **Versão conferida no passo só quando o KofMut sai com exit 2.** Conferir antes de toda rodada custaria 2,5 s por check. Com exit 2, o passo chama `kof-mut --version`; se a versão for menor que 0.2.0 (ou ilegível), o FAIL diz a versão encontrada e manda reinstalar. A comparação é numérica (`0.10.0` > `0.2.0`) e mora num helper usado também pelo `sensors-doctor`.
4. **`kof-sensor-run.mjs` continua com a lista de arquivos.** `changedKofFiles` não muda; o cálculo de linhas é uma função nova chamada só pelo `mutationStep`.
5. **`lineRanges` é obrigatório no relatório de exit 3.** `foreignIdentity` passa a exigir que `report.lineRanges` exista e seja igual aos intervalos enviados, normalizados como o KofMut normaliza (`{}` quando tudo vai inteiro). Consequência: um relatório `no_mutants` de um KofMut 0.1.0, sem o campo, vira FAIL "not from this run", não SKIP. É coerente com exigir a 0.2.0.
6. **Intervalos esperados sem normalização própria** (decidido na execução). O `git diff -U0 --inter-hunk-context=0` já entrega hunks ordenados, sem sobreposição e sem adjacência, então a normalização do KofMut é identidade sobre eles; o passo compara `lineRanges` com os intervalos enviados, ignorando a ordem das chaves. Se um dia divergirem, o resultado é FAIL `not from this run`, nunca SKIP. Alternativa descartada: reimplementar a normalização sem um caminho público que a exercite.
7. **Versão abaixo do mínimo aparece como `OUTDATED` no doctor** (decidido na execução), com `ok: false`. `MISSING` diria que a ferramenta não está instalada.
8. **Nome que o Git cita só bloqueia arquivo rastreado** (decidido na execução). Um arquivo não rastreado vai inteiro e não depende do diff, então não precisa reprovar.

## Milestones

Cada comportamento entra por TDD (skill `tdd-behavior-autonomous-quiet`), com os testes observando o `check` de fora: o `scope.json` recebido pelo `kof-mut` falso, a linha do passo `mutation` e o exit. Registre no PR o red esperado e o observado de cada ciclo.

### M1. O escopo enviado ao KofMut traz só as linhas adicionadas

Comportamento: o `scope.json` do passo `mutation` traz objetos com `lines` para arquivos modificados, strings para arquivos novos, e omite arquivos sem linha adicionada.

Edições:

- `scripts/git-changes.mjs`: nova função exportada, por exemplo `changedLineScope(root, files, base = BASE)`. Recebe os arquivos de produção já filtrados e devolve `{ entries, addNoLines }` ou `{ unavailable }`. Regras:
  - roda o comando da decisão 2 contra o mesmo `merge-base` de `changedAgainstBase`;
  - lê cada seção do diff pelo cabeçalho `+++ b/<caminho>`; seção com `new file mode` ou `--- /dev/null` → arquivo inteiro;
  - em cada hunk, `^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@`: `d` ausente vale 1; `d > 0` gera `[c, c + d - 1]`; `d = 0` não gera nada;
  - arquivo da lista que é não rastreado (`git ls-files --others --exclude-standard`) → inteiro;
  - arquivo da lista com seção mas sem intervalo, ou sem seção → `addNoLines`;
  - intervalos ordenados e fundidos quando sobrepostos ou adjacentes; entradas ordenadas por caminho;
  - caminho que o Git ainda citar entre aspas (tabulação, quebra de linha) → `unavailable` com mensagem que nomeia o caminho, nunca escopo silenciosamente errado.
- `scripts/check.mjs`, `mutationStep`: depois de filtrar `src/main/kof/`, chama a função nova; propaga `unavailable` como FAIL; com `entries` vazio dá SKIP com a mensagem da decisão 1; senão chama `mutate(root, entries)`.

Testes novos em `test/sensors/check.test.mjs` (usando `withScopeEchoingKofMut`):

- uma linha alterada e não commitada em `Game.kf` → `[{"path":"src/main/kof/Game.kf","lines":[[2,2]]}]`;
- numeração do lado novo: num arquivo de cinco linhas, remover a linha 1 e alterar a linha 4 → `lines: [[3,3]]` (o lado antigo daria 4; o arquivo inteiro daria string);
- a mesma alteração commitada numa branch a partir de `main` → mesmo escopo;
- duas regiões separadas no mesmo arquivo → dois intervalos;
- arquivo de produção não rastreado → string; arquivo novo commitado na branch → string;
- renomeação com uma linha editada (`git mv` + edição) → objeto com o caminho novo e só a linha editada;
- um arquivo só com remoção e outro com alteração → só o segundo no escopo;
- só remoções → `mutation  SKIP (changed production Kof files add no lines: src/main/kof/Game.kf)`, sem chamada ao `kof-mut`;
- repositório com `diff.noprefix=true`, `color.diff=always` e `diff.renames=false` → o mesmo escopo da renomeação com edição.

Atualizar o teste existente `mutation runs on changed production Kof files and its verdict decides check` (linha 153), que espera `["src/main/kof/Game.kf"]`: com o mesmo contrato, a expectativa passa a ser o objeto com `[[2,2]]`. Registre no PR que essa expectativa mudou junto com o contrato.

Validação: `npm run test:sensors` sai com 0. Aceite: os testes acima passam e `scripts/kof-sensor-run.mjs` não foi tocado (`git diff main -- scripts/kof-sensor-run.mjs` vazio).

### M2. Relatório com `lineRanges` diferente não é aceito como desta rodada

Comportamento: exit 3 só vira SKIP quando `runId`, `scope` (lista ordenada de caminhos) e `lineRanges` batem com o que foi enviado.

Edições:

- `scripts/mutation-step.mjs`: `mutate(root, entries)` aceita strings e objetos. `foreignIdentity` compara `report.scope` com os caminhos das entradas (string ou `entry.path`), deduplicados e ordenados, e `report.lineRanges` com o mapa esperado: só caminhos restritos, intervalos normalizados; `{}` quando nenhum. Campo ausente → `lineRanges missing`. A mensagem segue o padrão atual: `KofMut exit 3 report is not from this run: lineRanges <recebido> instead of <esperado>; quality not approved`.
- `test/sensors/check.test.mjs`: o `reportingKofMut` falso passa a derivar `scope` dos caminhos e `lineRanges` das entradas objeto (normalizadas), para que o caso feliz continue representando o KofMut 0.2.0; `KOF_MUT_REPORT` e `KOF_MUT_OMIT` continuam podendo sobrescrever ou apagar campos.

Testes novos:

- `no_mutants` com `lineRanges` igual ao enviado → SKIP;
- `lineRanges` com outra linha e `scope` igual ao enviado → FAIL `not from this run: lineRanges ...` (o `scope` igual garante que a reprovação vem de `lineRanges`);
- `lineRanges` ausente (`KOF_MUT_OMIT=lineRanges`) → FAIL;
- só arquivos inteiros e `lineRanges: {}` → SKIP; mesmo caso com `lineRanges` não vazio → FAIL.

Validação: `npm run test:sensors` sai com 0; os testes existentes de identidade (`a KofMut report from another run never skips mutation`, `... only when its scope is the requested sorted scope`) continuam passando.

### M3. Versão mínima 0.2.0 no doctor e no exit 2

Comportamento: `sensors:doctor` reprova `kof-mut` abaixo de 0.2.0; o passo `mutation` explica um exit 2 causado por versão antiga.

Edições:

- Novo `scripts/kof-mut-version.mjs` com: leitura da versão de `kof-mut --version` (`/^KofMut (\d+)\.(\d+)\.(\d+)/`), comparação numérica com o mínimo `0.2.0` e o texto de reinstalação `cd ~/projects/kof-mut && ./install.sh`.
- `scripts/sensors-doctor.mjs`: a linha de `kof-mut` fica `ok: false` quando a versão é ilegível ou menor que 0.2.0, com o detalhe mostrando a versão encontrada, `needs KofMut 0.2.0 or newer` e o comando de reinstalação. Com 0.2.0 ou mais nova, o detalhe atual (`KofMut x.y.z image <id>`) não muda.
- `scripts/mutation-step.mjs`: no exit 2, chama o helper; se a versão for menor ou ilegível, o FAIL vira `KofMut <versão> is older than 0.2.0; reinstall with cd ~/projects/kof-mut && ./install.sh; unavailable`. Com versão suficiente, a mensagem atual de exit 2 fica igual. Os exits 0, 1 e 3 não chamam `--version`.

Testes:

- `test/sensors/sensors-doctor.test.mjs`: o teste atual usa o `kof-mut` real do `PATH`. Acrescentar testes com um `kof-mut` falso no `PATH` (como em `check.test.mjs`) que imprime `KofMut 0.1.0`, `KofMut 0.2.0` e `KofMut 0.10.0`: o primeiro reprova e manda reinstalar; os outros dois passam (o último prova a comparação numérica). Seguir o mecanismo que o arquivo já usa para trocar o `PATH`; se não houver, criar um `image.json` ao lado do falso para o id da imagem.
- `test/sensors/check.test.mjs`: `kof-mut` falso que registra cada chamada, inclusive `--version`, no `calls.log`. Sai com 2 e imprime `KofMut 0.1.0` em `--version` → FAIL com a versão e o comando de reinstalação; o mesmo com `KofMut 0.2.0` → a mensagem atual de exit 2; com exit 0, o log não tem `--version`.

Validação: `npm run test:sensors` sai com 0; `npm run sensors:doctor` na máquina real mostra `kof-mut` ok com `KofMut 0.2.0`.

### M4. Documentação

- `SENSORS.md` (linhas 41 a 46): o passo manda as linhas adicionadas de cada arquivo de produção alterado, arquivos novos inteiros; o SKIP novo; `lineRanges` entre os campos de identidade conferidos; KofMut 0.2.0 exigido; o limite da decisão abaixo em "Risks" (PASS não cobre o arquivo inteiro).
- `docs/desenvolvimento.md` (seção que começa na linha 124 e o trecho de `kof-mut.json` perto da linha 200) e `docs/desenvolvimento.pt_BR.md` correspondente: o mesmo contrato, e como reinstalar o KofMut. Os números da medição de 630 mutantes continuam valendo para o arquivo inteiro e devem ser apresentados assim.
- `.agent/README.md`, "Things easy to get wrong": o KofMut instalado precisa ser 0.2.0 ou mais novo; `npm run sensors:doctor` aponta. A nota sobre `1234290` fica coberta pela 0.2.0 e pode ser reescrita.

Validação: `npm run docs:sensor` sai com 0 (links). Releia `SENSORS.md` e o guia buscando "changed against `main`" para não sobrar frase dizendo que o arquivo inteiro é mutado.

### M5. Aceite com o KofMut real

Rode na branch, com a árvore de trabalho limpa no começo e restaurada no fim (`git restore src/main/kof`):

1. Reescreva uma linha de `src/main/kof/sifuture/game/Meteor.kf` que gera candidatos, mantendo o comportamento (por exemplo, `a > b` para `b < a` numa comparação). Rode `npm run check`. No relatório citado na linha `reportPath=` (também em `.agent/tmp/kof-mut-reports/`), confirme com `jq '{status, scope, lineRanges, n: (.mutants | length), lines: ([.mutants[].location.line] | unique)}'` que `lineRanges` só tem essa linha e que todas as `location.line` são ela. Anote o número de mutantes e `durationMs` contra os 26 mutantes do arquivo inteiro. Se algum mutante dessa linha sobreviver, o check reprova com razão: registre o sobrevivente no PR; isso não invalida o aceite do escopo, que se confirma pelo `lineRanges` e pelas `location.line`.
2. Remova uma linha em branco de um arquivo de produção, sem outra mudança em `src/main/kof/`: o passo dá o SKIP da decisão 1 e não chama o KofMut.
3. Acrescente uma linha em branco: o KofMut roda e dá `no_mutants`, e o passo dá SKIP `KofMut no_mutants: no applicable mutants`.
4. Restaure a árvore e rode `npm run check` na branch sem `.kf` alterado: `mutation  SKIP (no production Kof file changed against main)`.

O arquivo novo inteiro e a versão 0.1.0 ficam cobertos pelos testes com `kof-mut` falso; não há uma instalação 0.1.0 para testar de verdade, e o PR deve dizer isso.

## Progress

- [x] M1. Escopo por linhas. `npm run test:sensors` com 84 testes, exit 0; `git diff main -- scripts/kof-sensor-run.mjs` vazio. Red observado: teste existente (string em vez de objeto `[[2,2]]`), não rastreado (`[]`), novo commitado (objeto em vez de string), só remoções (`kof-mut` chamado com `[]`), configuração hostil (escopo ausente), nome com espaço (escopo ausente, tabulação final do `+++ b/`), nome citado pelo Git (SKIP silencioso). Testes verdes na chegada provados contra variantes erradas: lado antigo reprova numeração e branch; diff contra `HEAD` reprova branch; intervalo único reprova duas regiões; `--no-renames` reprova as duas renomeações; arquivo sem linha mandado inteiro reprova os dois testes de remoção; tirar qualquer opção da decisão 2 (ou `--inter-hunk-context=0`) reprova o teste hostil.
- [x] M2. `lineRanges` na identidade do relatório. `npm run test:sensors` com 87 testes, exit 0. Red observado: o `kof-mut` falso fiel à 0.2.0 (`scope` só com caminhos) reprovou os cinco testes de relatório, porque o passo comparava `scope` com os objetos enviados; `lineRanges` com outra linha passou como SKIP; `lineRanges` ausente passou como SKIP; `lineRanges` não vazio para arquivo inteiro passou como SKIP; `lineRanges: []` passou como `{}`. Os testes antigos de identidade (`runId`, `scope` ordenado) continuam verdes. A comparação ignora a ordem das chaves, porque `docs/report-format.md` diz que objetos JSON não têm ordem. Os intervalos esperados são os enviados, sem normalização própria: o `git diff -U0 --inter-hunk-context=0` já entrega hunks ordenados, sem sobreposição e sem adjacência, então normalizar seria identidade; se um dia divergir, o resultado é FAIL `not from this run`, nunca SKIP.
- [x] M3. Versão mínima 0.2.0. `npm run test:sensors` com 93 testes, exit 0; `npm run sensors:doctor` real, exit 0, com `kof-mut` ok na versão mínima. Red observado: doctor aceitava `KofMut 0.1.0`, `0.1.9` e `KofMut dev`; o passo dava a mensagem genérica de exit 2 para 0.1.0 e para versão ilegível. Verdes na chegada provados contra variantes: comparar versão como texto reprova os testes de 0.10.0 no doctor e no passo; pedir `--version` em toda rodada reprova o teste de exits 0 e 1. Uma versão abaixo do mínimo aparece no doctor com o estado `OUTDATED` (não `MISSING`, que diria que a ferramenta não existe). Versão ilegível no passo dá `KofMut version unreadable: <linha>; needs 0.2.0 or newer; reinstall with ...; unavailable`.
- [x] M4. Documentação. `npm run docs:sensor`: `SENSOR docs: PASS (0 findings)`. `SENSORS.md`, `docs/desenvolvimento.md`, `docs/desenvolvimento.pt_BR.md` e `.agent/README.md` descrevem o envio por linhas (com exemplo), o arquivo novo inteiro, os dois SKIPs, `lineRanges` na identidade, o KofMut 0.2.0 com o comando de reinstalação, o estado `OUTDATED` do doctor e o limite de cobertura do PASS. Os números de 630 mutantes aparecem como medição de arquivos inteiros, válida para a receita manual com `kof-mut-scope.json`. A busca por "changed against `main`" só deixou a frase dos sensores baratos (que de fato leem o arquivo inteiro) e as frases novas.
- [x] M5. Aceite com o KofMut real, na branch `feat/mutation-changed-lines` sobre `bafec93`, com as mudanças desta branch na árvore de trabalho (mesmo conteúdo do commit). Passo 1: linha 56 do `Meteor.kf` reescrita de `y > Rules.WORLD_HEIGHT` para `Rules.WORLD_HEIGHT < y`; `npm run check` exit 0, `CHECK: PASS`; o relatório trouxe `toolVersion` `0.2.0`, `status` `complete`, `scope` `["src/main/kof/sifuture/game/Meteor.kf"]`, `lineRanges` `{"src/main/kof/sifuture/game/Meteor.kf": [[56, 56]]}`, 1 mutante (contra 26 do arquivo inteiro), todas as `location.line` iguais a 56, 1 `Killed`, `durationMs` 9260; nenhum sobrevivente. Passo 2: removida a linha em branco 3; `mutation  SKIP (changed production Kof files add no lines: src/main/kof/sifuture/game/Meteor.kf)`, sem linha `> kof-mut` na saída. Passo 3: acrescentada uma linha em branco depois da 3; o KofMut rodou e devolveu `no_mutants` com `lineRanges` `[[4, 4]]` e `durationMs` 4642; o passo aceitou o relatório real como desta rodada e deu `SKIP (KofMut no_mutants: no applicable mutants)`. Passo 4: árvore restaurada; ver "Validation". O arquivo novo inteiro e o KofMut 0.1.0 foram verificados só com `kof-mut` falso: não há instalação 0.1.0 para testar de verdade.

## Validation

Resultado observado na execução (06/12/2026, árvore sem `.kf` alterado): `npm run test:sensors` exit 0 com 93 testes; `npm run sensors:doctor` exit 0 com a linha `kof-mut` em `ok`; `npm run check` exit 0 com `CHECK: PASS` e `mutation  SKIP (no production Kof file changed against main)`. `git diff main -- scripts/kof-sensor-run.mjs` vazio; o `scope.json` só recebe objeto quando há pelo menos um intervalo, então nunca leva `lines: []`.

Lacunas conhecidas: o KofMut 0.1.0 e o arquivo novo inteiro foram verificados só com `kof-mut` falso; a guarda que transforma falha do `git diff -U0` em `unavailable` não tem teste, porque uma configuração que quebra esse diff também quebra o `git diff --name-only` anterior. Esse diff anterior, em `changedAgainstBase`, ignora o exit do Git e trataria a falha como "nenhum arquivo alterado"; é comportamento anterior a esta mudança e ficou fora do escopo.

Do mais estreito ao mais amplo:

```bash
npm run test:sensors
npm run sensors:doctor
npm run check
```

Esperado: os três saem com 0 na branch sem `.kf` de produção alterado; `sensors:doctor` mostra `kof-mut` ok com `KofMut 0.2.0`; `check` termina com `CHECK: PASS` e `mutation  SKIP (no production Kof file changed against main)`. Mais o roteiro do M5, com os números anotados no PR (SHA testado, comandos, trechos do relatório).

### Critérios de aceite e evidência esperada

Evidência **planejada**; o executor registra no PR o resultado **observado** de cada linha.

| Critério | Fonte | Exemplo (contexto → ação → resultado) | Verificação planejada | Evidência esperada |
| --- | --- | --- | --- | --- |
| Linha alterada vai restrita, numerada pelo lado novo | `docs/cli.md` do KofMut ("Restrict a file to line ranges"); decisão 2 | arquivo de 5 linhas → remove a 1 e altera a 4 → `lines: [[3,3]]` | teste novo do M1 | `scope.json` registrado pelo `kof-mut` falso |
| Arquivo novo vai inteiro | pedido do mantenedor; `docs/report-format.md` (caminho inteiro fica fora de `lineRanges`) | arquivo não rastreado ou adicionado na branch → string | testes novos do M1 | `scope.json` com string |
| Renomeação com edição mantém as linhas | decisão 2; experimento do planejamento (abaixo) | `git mv` + linha editada → objeto com caminho novo e só essa linha | teste novo do M1, também com configuração Git hostil | `scope.json` |
| Sem linha adicionada sai do escopo | decisão 1; `lines: []` dá exit 2 no KofMut | só remoção → SKIP `changed production Kof files add no lines: ...`, sem `kof-mut` no log | teste novo do M1; M5 passo 2 | linha `mutation  SKIP (...)` e `calls.log` |
| `lineRanges` diferente ou ausente não aprova | decisão 5; `docs/report-format.md` ("Compare lineRanges to the normalized requested ranges") | `no_mutants` com outra linha e `scope` igual → FAIL | testes novos do M2 | linha `mutation  FAIL (... lineRanges ...)` |
| Relatório real traz só a linha enviada | contrato do KofMut | uma linha do `Meteor.kf` → `lineRanges` com ela, todas as `location.line` iguais a ela | M5 passo 1 | saída do `jq` e `reportPath` no PR |
| Doctor exige 0.2.0, comparando números | pedido do mantenedor; decisão 3 | `KofMut 0.1.0` → problema e reinstalação; `0.2.0` e `0.10.0` → ok | testes novos do M3; `npm run sensors:doctor` real | saída do doctor |
| Exit 2 de versão antiga se explica | decisão 3 | `kof-mut` 0.1.0 sai com 2 → FAIL com versão e `./install.sh`; exit 0 não chama `--version` | testes novos do M3 | linha `mutation  FAIL (...)` e `calls.log` |
| `kof-sensor-run` não muda | decisão 4 | — | `git diff main -- scripts/kof-sensor-run.mjs` vazio; testes de `stop-hook` passando | saída vazia do diff |

Observação do planejamento (não prova a implementação): num repositório temporário com git 2.53.0, `git diff --name-status` mostrou `R095 A.kf B.kf`; `git diff -U0 <base> -- B.kf` mostrou `new file mode` e `@@ -0,0 +1,30 @@`; o mesmo diff sem o caminho mostrou `rename from A.kf`, `rename to B.kf` e `@@ -10 +10 @@`; uma remoção pura mostrou `@@ -2,2 +1,0 @@`; um arquivo novo commitado mostrou `new file mode` e `@@ -0,0 +1 @@`.

Obrigações do executor antes de entregar:

- Reconferir cada expectativa contra a fonte citada, separadamente de conferir se o teste a demonstra.
- Confirmar que cada teste novo falha pelo motivo do comportamento (red) e distingue o resultado certo de um errado plausível: lado antigo em vez do novo, arquivo inteiro em vez de linhas, comparação de versão como texto.
- Registrar no PR, para cada critério, o comando ou procedimento, o resultado observado e onde está a evidência. O suíte verde sozinho não fecha os critérios.
- Listar no PR lacunas, falhas e critérios não verificados (por exemplo, a 0.1.0 só com `kof-mut` falso) e não apresentá-los como cumpridos.

Antes de abrir o PR, reler "Purpose and success" e conferir cada item contra a árvore final, incluindo que `kof-sensor-run.mjs` não mudou e que o `scope.json` nunca leva `lines: []`.

## Risks

- **PASS não cobre o arquivo inteiro.** Restringir por linha é a troca padrão da mutação por diff: mudar a linha 40 pode alterar o comportamento da linha 80, cujos mutantes não rodam. A documentação deve dizer isso explicitamente.
- **Contagem de linhas entre Git e o lexer do Kof.** O Git conta LF; o KofMut conta como o lexer do Kof, com CRLF valendo um terminador. Não se sabe como o lexer trata um CR sozinho. Se divergirem, um intervalo passa do fim e o KofMut sai com exit 2, uma falha barulhenta e não silenciosa. Não tratar agora.
- **Arquivo editado durante a rodada.** O diff é calculado antes do KofMut copiar o projeto; uma edição no meio pode desalinhar as linhas. É o mesmo risco que já existe para a lista de arquivos.
- **Saída do Git em outras versões.** O parser depende dos cabeçalhos `+++ b/` e `@@`, estáveis há muito tempo; as opções da decisão 2 neutralizam a configuração local. Os testes rodam com o Git da máquina.
