# Adotar `fastJvmCommands` na configuração do KofMut

## Purpose and success

O passo `mutation` do `npm run check` roda o KofMut com [`kof-mut.json`](../../kof-mut.json). Para cada mutante, o KofMut executa o `checkCommand` e o `testCommand` do SiFuture. Cada um é um processo JVM curto (`kof check`, `kof test`), que gasta boa parte da CPU no compilador otimizador da JVM.

O KofMut ganhou na sua `main` (renanfranca/kof-mut#8, merge `1234290`) a chave opcional `"fastJvmCommands": true`. Com ela, o KofMut coloca `-XX:TieredStopAtLevel=1` em `JAVA_TOOL_OPTIONS` de cada comando do projeto, e a JVM fica no primeiro nível de compilação, que é mais rápido. O argv não muda. O registro do KofMut (`~/projects/kof-mut/.agent/validation/fast-jvm-commands.md`) mediu essa chave no SiFuture `15f8f4a` com Kof 0.7.0:
- os estados dos mutantes ficaram idênticos (mesmo sha256 de `states.tsv`);
- não surgiu nenhum `Timeout`, `TestError` ou limitação nova;
- a execução levou 62,8% do tempo padrão no `Meteor.kf` e 61,6% no `BossShot.kf`.

Este plano adota a chave no SiFuture. Sucesso observável:

1. `kof-mut.json` contém `"fastJvmCommands": true`, e nenhuma outra chave muda.
2. O `kof-mut` instalado no `PATH` conhece a chave. O `kof-mut` instalado hoje não conhece (veja "Context and limits"), e com ele a chave seria ignorada sem erro.
3. Uma execução real do KofMut com o escopo [`kof-mut-scope.json`](../../kof-mut-scope.json) (`Background.kf` e `Meteor.kf`):
   - dá os mesmos ids, estados e fases de mutantes que a configuração anterior;
   - mostra `Picked up JAVA_TOOL_OPTIONS: -XX:TieredStopAtLevel=1` nos logs de stderr dos comandos;
   - termina em menos tempo, valor registrado mas não exigido.
4. `docs/desenvolvimento.md` e `docs/desenvolvimento.pt_BR.md` explicam a chave no parágrafo que já descreve `kof-mut.json`.
5. `npm run check` continua verde.

Como ver funcionando: rode a receita de mutação de `docs/desenvolvimento.md` (seção que começa em "Run these Bash recipes from the **SiFuture checkout root**") e procure o aviso "Picked up JAVA_TOOL_OPTIONS" nos arquivos `*.stderr` do diretório de logs do relatório.

## Context and limits

Leia antes de começar:

- `AGENTS.md`:
  - registros de aceite concisos em `.agent/validation/`, versionados;
  - evidência bruta em `.agent/tmp/`, fora dos commits;
  - documentação em inglês e em português;
  - sem comentários em código.
- [`kof-mut.json`](../../kof-mut.json): hoje termina em `"budgetMs": 0` e `"maxParallelMutants": 4`.
- `docs/desenvolvimento.md`, linhas 212 a 221, e `docs/desenvolvimento.pt_BR.md`, linhas 202 a 211: o parágrafo que começa com "`kof-mut.json` configures KofMut" ("`kof-mut.json` configura o KofMut") e a receita Bash logo depois.
- `scripts/check.mjs`, `mutationStep`: o passo `mutation` só roda quando um `.kf` de produção mudou em relação à `main`. Uma mudança só em `kof-mut.json` fica com `mutation SKIP`, então o `npm run check` sozinho não exercita a chave. Por isso o Milestone 3 roda a receita manual.
- `scripts/mutation-step.mjs`: chama `kof-mut` resolvido no `PATH`, com `--config kof-mut.json`.
- `scripts/kof-sensors/verify-kofmut`: compara os hashes das fontes de runtime do `image.json` instalado com o checkout do KofMut e falha com "stale" quando diferem.
- Documentação pública do KofMut, já na `main` dele: `~/projects/kof-mut/docs/cli.md`, seção "Configure a project", linha da tabela de `fastJvmCommands` e o parágrafo que começa com "`fastJvmCommands: true` suits project commands". Esse parágrafo recomenda comparar os estados dos mutantes com e sem a opção antes de depender dela, e avisa do "Picked up JAVA_TOOL_OPTIONS" no stderr.

Fatos verificados no planejamento, em 03/12/2026:

- **O `kof-mut` instalado não conhece a chave.** `~/.local/bin/kof-mut` aponta para a release `670059ec9dd5325bf3f063c8863f46712f3ffcfeec8e4b3e7591d511ca159080`. No `image.json` dela, o hash de `src/main/kof/kofmut/Inputs.kf` começa com `87f5fff8`, e o da `main` do KofMut (`1234290`) começa com `16c75150`. `JsonShape.kf`, `Evidence.kf` e `Run.kf` também diferem. A decodificação de configuração do KofMut ignora chaves desconhecidas, então essa instalação aceitaria a chave e não faria nada.
- **O checkout do KofMut está limpo**, em `main`, `1234290`.
- **O Kof ativo é o 0.7.0** (`~/.local/bin/kof`). O `kof-main-sync` bloqueia 0.8.0 e 0.8.1 em `SKIP_KOF_VERSIONS`. O KofMut ainda recusa o Kof 0.8.x (`JSN006`).
- **O SiFuture está em `15f8f4a`, limpo**: o mesmo commit da medição do KofMut.
- **O branch de trabalho já existe.** `perf/fast-jvm-commands` foi criado a partir da `main` (`15f8f4a`) e está ativo. A única pendência é este plano, ainda não versionado. Não crie outro branch: se `git branch --show-current` mostrar `perf/fast-jvm-commands` e o HEAD for `15f8f4a` ou descendente dele, continue nele. O skill `create-git-branch` serve só para confirmar que o branch é adequado. Se o branch ativo for outro, pare e pergunte.
- **O Stop hook do SiFuture não roda mutação** (`scripts/stop-*.mjs` não chama `mutation-step.mjs`). A mutação roda só no `npm run check` e no `npm run check:task`.

Limites:

- Mude só a chave nova em `kof-mut.json`. Não mude `commandTimeoutMs`, `maxParallelMutants`, os comandos, `inputs` nem `kof-mut-scope.json`.
- Não modifique o repositório do KofMut nem o Kof.
- Fora do repositório, a única ação autorizada é reinstalar o KofMut com `./install.sh` (prefixo padrão `$HOME/.local`) a partir do checkout `~/projects/kof-mut` em `main` `1234290` ou posterior. Não use outro prefixo.
- Não atualize nem troque o Kof.

Safety boundary: This task is limited to authorized, defensive maintenance of this repository. Do not provide offensive guidance or policy-bypassing instructions.

## Milestones

### Milestone 1: KofMut instalado que conhece `fastJvmCommands`

Comportamento: o `kof-mut` do `PATH` vem da `main` atual do KofMut e aplica a chave.

Passos:

1. Confirme que `git -C ~/projects/kof-mut status --porcelain` está vazio e que `git -C ~/projects/kof-mut rev-parse HEAD` contém o merge `1234290` (`git -C ~/projects/kof-mut merge-base --is-ancestor 1234290 HEAD`). Se não estiver assim, pare e pergunte.
2. Rode `cd ~/projects/kof-mut && ./install.sh` e depois `kof-mut --version`.
3. Registre o novo id de imagem, lido de `image.json` ao lado de `readlink -f "$(command -v kof-mut)"`.

Validação:

- `python3 scripts/kof-sensors/verify-kofmut ~/projects/kof-mut .agent/tmp/fast-jvm/verify-kofmut`, rodado na raiz do SiFuture:
  - sai com 0 e imprime o caminho de um `mutation-summary-*.json`;
  - antes da reinstalação, o mesmo comando falharia com "is stale relative to". Se quiser essa prova de vermelho, rode-o uma vez antes do passo 2 e registre a saída.
- `npm run sensors:doctor` mostra o `kof-mut` e o `kof 0.7.0`.

Aceite: `verify-kofmut` passa com a imagem nova, e o id da imagem é diferente de `670059ec…`.

### Milestone 2: chave na configuração e documentação

Edições:

- `kof-mut.json`: acrescente `"fastJvmCommands": true` depois de `"maxParallelMutants": 4`, mantendo o estilo atual (duas colunas de indentação, vírgula na linha anterior). Nada mais muda.
- `docs/desenvolvimento.md`, no parágrafo "`kof-mut.json` configures KofMut…", logo depois da frase sobre `maxParallelMutants: 4`, uma ou duas frases em palavras simples:
  - `fastJvmCommands: true` faz o KofMut colocar `-XX:TieredStopAtLevel=1` em `JAVA_TOOL_OPTIONS` de cada comando de check e de teste, para que esses processos JVM curtos fiquem no compilador rápido;
  - os estados dos mutantes não mudam, e a rodada fica mais rápida, com link para o registro de aceite deste trabalho (`.agent/validation/fast-jvm-commands.md`). Neste marco, não escreva nenhuma proporção de tempo: ela só existe depois do Milestone 3 (veja "Revisão do tempo na documentação" lá);
  - cada log de stderr de comando ganha o aviso "Picked up JAVA_TOOL_OPTIONS";
  - a chave exige um KofMut instalado a partir do merge `1234290` (renanfranca/kof-mut#8) ou posterior: um KofMut antigo a ignora sem erro.
- `docs/desenvolvimento.pt_BR.md`: o mesmo conteúdo, no mesmo lugar.

Validação:

- `python3 -I -c 'import json; d=json.load(open("kof-mut.json")); print(d["fastJvmCommands"] is True, sorted(d))'` imprime `True` e a lista de chaves anterior mais `fastJvmCommands`.
- `git diff -- kof-mut.json` mostra só a vírgula acrescentada e a linha nova.
- `git diff --check` limpo.
- `npm run docs:sensor` sai com 0. O link novo para o registro precisa resolver, então crie o registro, mesmo incompleto, antes de rodar.

Aceite: os dois documentos dizem a mesma coisa no mesmo lugar, e o JSON é válido.

### Milestone 3: prova real com a configuração do repositório

Comportamento: a configuração versionada aplica a chave, mantém os estados dos mutantes e reduz o tempo.

Preparação:

- `mkdir -p .agent/tmp/fast-jvm` e `git show main:kof-mut.json > .agent/tmp/fast-jvm/kof-mut-before.json`. Essa é a configuração A, sem a chave. A configuração F é o `kof-mut.json` do working tree.
- Feche trabalho pesado na máquina. O registro do KofMut mostra que carga externa distorce o tempo.

Execuções, alternando A e F, duas de cada (A, F, A, F), todas na raiz do SiFuture com o `kof-mut` do `PATH`:

```bash
kof-mut run --project "$PWD" --files "$PWD/kof-mut-scope.json" \
  --config <A: .agent/tmp/fast-jvm/kof-mut-before.json | F: kof-mut.json> \
  --report-dir "$PWD/.agent/tmp/fast-jvm/reports" --run-id "$(uuidgen)" \
  > .agent/tmp/fast-jvm/<a|f>-<n>.stdout 2> .agent/tmp/fast-jvm/<a|f>-<n>.stderr
echo $? > .agent/tmp/fast-jvm/<a|f>-<n>.exit
```

Para cada execução, leia o relatório anunciado na linha `reportPath=` e registre: exit, `status`, `durationMs`, `counts`, `limitations` e a lista ordenada `id<TAB>status<TAB>phase` dos mutantes. O diretório de logs dos comandos é o diretório dos caminhos `stdout:`/`stderr:` citados no campo `evidence` do primeiro mutante. Conte quantos `*.stderr` desse diretório contêm `Picked up JAVA_TOOL_OPTIONS: -XX:TieredStopAtLevel=1`.

Critérios, cada um com a fonte da expectativa:

| Critério | Fonte | Verificação planejada | Evidência esperada |
| --- | --- | --- | --- |
| Identidade: as quatro execuções têm a mesma lista `id/status/phase` | registro do KofMut, "Identity"; `docs/cli.md` do KofMut pede essa comparação | `sha256sum` das quatro listas | um único hash; status `complete` em todas |
| Aplicada: F mostra o aviso em todo log de comando, e A em nenhum | `docs/cli.md` do KofMut, parágrafo de `fastJvmCommands` | `grep -lF` nos `*.stderr` de cada execução | F: N de N; A: 0 de N |
| Sem limitação nova: F não tem `Timeout`, `TestError` nem `limitations` que A não tenha | registro do KofMut, "No new limitation" | `counts` e `limitations` dos relatórios | iguais entre A e F |
| Tempo: mediana de `durationMs` de F comparada com a de A | registro do KofMut, "Speed" (61 a 63%) | as duas medianas | registrado; uma diferença maior que 15 pontos em relação a 62% é um achado a explicar, não uma falha |
| Exit code coerente com o veredito | `~/projects/kof-mut/docs/report-format.md`, seção "Overall status and process exit"; `scripts/mutation-step.mjs`, `VERDICTS`, traduz os mesmos códigos | arquivos `.exit` comparados com `status` e com os estados dos mutantes de cada relatório | `complete` com exit 0 se todos `Killed`, ou exit 1 se houver `Survived`; igual entre A e F |

Por que esse cenário separa o certo do errado: com a imagem antiga, ou se a chave não fosse lida, F não teria o aviso no stderr. Se a opção alterasse algum resultado de teste, o hash da lista mudaria ou apareceria `TestError` ou `Timeout`.

Registro: escreva `.agent/validation/fast-jvm-commands.md` em português, no estilo de `mutation-no-mutants-skip.md`, com:
- data, branch, commit base e ambiente: Kof, id da imagem do KofMut antes e depois, e se a máquina estava ociosa;
- a saída de `verify-kofmut` antes e depois;
- a tabela das quatro execuções, os hashes, as contagens do aviso e as medianas;
- os comandos usados;
- lacunas, se houver.

Os caminhos de `.agent/tmp/` aparecem só como material de apoio opcional.

Revisão do tempo na documentação: com as medianas registradas, volte ao parágrafo dos dois documentos e escreva a proporção medida neste escopo (mediana de F dividida pela de A, em porcentagem inteira, por exemplo "cerca de 63% do tempo"), citando o registro. Se a proporção ficar a mais de 15 pontos de 62%, registre a explicação no registro de aceite antes de escrever o número. Os dois idiomas precisam trazer o mesmo número. Rode `npm run docs:sensor` de novo.

Aceite: todos os critérios da tabela observados e registrados, e o número dos documentos igual ao do registro.

## Progress

- [x] Branch `perf/fast-jvm-commands` criado a partir da `main` `15f8f4a` (planejamento).
- [x] Milestone 1: KofMut reinstalado da `main` do KofMut (`1234290`); imagem `670059ec…` trocada por `0035646f…`. `verify-kofmut` falhou antes com "is stale relative to" (cinco fontes: `Evidence.kf`, `Inputs.kf`, `JsonShape.kf`, `Run.kf`, `RunResources.kf`) e passou depois; `sensors:doctor` mostra `KofMut 0.1.0 image 0035646ff949` e `kof 0.7.0`.
- [x] Milestone 2: `kof-mut.json` com a chave (diff: vírgula e linha nova); documentação nos dois idiomas, ainda sem proporção de tempo; `git diff --check` limpo; `docs:sensor` PASS com o registro inicial.
- [x] Milestone 3: seis execuções A/F (as quatro previstas e um par extra) registradas em `.agent/validation/fast-jvm-commands.md`. Identidade: um único sha256 (`e7db5756…`), `complete` e exit 0 nas seis, 27 `Killed`. Aviso: F 56 de 56, A 0 de 56. Sem limitação nova. Tempo: F em 44% de A (mediana de três), 54,5% com as quatro previstas; diferença de 18 pontos em relação a 62% explicada no registro. Na revisão da PR, os dois documentos passaram a mostrar a faixa por par (44% a 74%) e a referência de 62% do KofMut, em vez de um número só.
- [x] Validação final: `verify-kofmut` final exit 0; critérios do Milestone 3 registrados; `npm run test:sensors` 72 de 72, exit 0; `npm run check` `CHECK: PASS`, exit 0, com `mutation SKIP` esperado; `docs:sensor` PASS; `git diff --check` limpo; status só com os cinco caminhos previstos. Pendência conhecida: temperatura, throttling e carga por execução não foram medidos, então a explicação do tempo é uma hipótese (veja o registro).

## Decisions

- **Mediana de três execuções por configuração, em vez de duas.** Com A1, F1, A2 e F2, a mediana de A era a média de 64,7 s e 126,7 s, e as razões por par divergiam (74% e 44%). Um par extra (A3, F3) mostrou A3 em 123,7 s, ou seja, a exceção era A1, a única iniciada com a máquina fria. Alternativa considerada: manter a mediana das quatro (54,5%). Escolhida a mediana de três (44%), que é o método do registro do KofMut e descarta um ponto fora da curva. Consequência: os números dependem de uma máquina ocupada e quente; os dois valores e a explicação estão no registro.
- **Faixa na documentação, em vez de um número só (revisão da PR).** A razão por par variou de 44% a 74%, e a explicação por carga e aquecimento é hipótese. Um número único de 44% prometeria mais do que a evidência sustenta. Os documentos mostram a faixa e a referência de 62% do KofMut numa máquina quieta; a hipótese fica só no registro.

## Risks

- **Executar o Milestone 3 com a imagem antiga** daria um F idêntico a A, sem o aviso, e poderia ser lido como "a chave não ajuda". Por isso a mitigação é rodar `verify-kofmut` antes e exigir o aviso em F.
- **Carga na máquina** distorce o tempo. Alterne A e F e registre se havia outro trabalho pesado. O tempo é registrado, não exigido.
- **Teste longo ficando lento sem o compilador otimizador** e estourando `commandTimeoutMs` (30000 ms). O critério "sem limitação nova" cobre isso no escopo atual. Escopos maiores ainda não foram medidos.
- **KofMut antigo em outra máquina** (por exemplo, a de outro colaborador) ignora a chave sem erro. O resultado continua correto, só mais lento. A documentação diz isso.

## Validation

Validação final; tudo precisa passar antes do commit:

1. `python3 scripts/kof-sensors/verify-kofmut ~/projects/kof-mut .agent/tmp/fast-jvm/verify-kofmut-final` sai com 0.
2. Os critérios do Milestone 3 estão observados e registrados em `.agent/validation/fast-jvm-commands.md`.
3. `npm run test:sensors` sai com 0.
4. `npm run check` sai com 0. Esperado: `mutation SKIP` ("no production Kof file changed against main"), porque nenhum `.kf` muda. Isso é esperado e não substitui o Milestone 3.
5. `git diff --check` limpo, e `git status --porcelain --untracked-files=all` mostra apenas:
   - `kof-mut.json`;
   - `docs/desenvolvimento.md`;
   - `docs/desenvolvimento.pt_BR.md`;
   - `.agent/validation/fast-jvm-commands.md`;
   - este plano.

Obrigações do executor antes da entrega:

- Para cada critério, confira de novo que a expectativa bate com a fonte citada, separadamente de conferir se a execução a demonstra.
- Registre, para cada critério, o comando, o resultado observado e onde está a evidência. Um `npm run check` verde, sozinho, não estabelece nenhum critério do Milestone 3.
- Liste explicitamente verificações que falharam e critérios não verificados antes de entregar.
