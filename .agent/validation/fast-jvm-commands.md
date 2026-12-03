# Aceite: `fastJvmCommands` na configuração do KofMut

Data: 03/12/2026 (America/Bahia). Branch `perf/fast-jvm-commands`, criada da `main` em `15f8f4a`, o mesmo commit da medição do KofMut. O commit que contém este registro é o commit testado; só a documentação e este registro mudaram depois das execuções abaixo.

Ambiente:

- Linux 7.0.0-44-generic, Intel Core i9-14900HX, `nproc` 32; `kof 0.7.0` em `~/.local/bin/kof`.
- KofMut antes: `KofMut 0.1.0`, imagem `670059ec9dd5325bf3f063c8863f46712f3ffcfeec8e4b3e7591d511ca159080`, que não conhece a chave.
- KofMut depois: `./install.sh` em `~/projects/kof-mut`, `main` `1234290` (renanfranca/kof-mut#8), prefixo padrão; `KofMut 0.1.0`, imagem `0035646ff9498c42fb57dd0f1c1a09f7d4e27496e0df3581bb3f37dedbbf2265`. O id vem do `image.json` ao lado de `readlink -f "$(command -v kof-mut)"`, porque `kof-mut --version` não mostra o hash.
- A máquina **não estava ociosa**: `hoptodesk` usava cerca de meio núcleo, havia outras sessões de agente abertas, e o load de um minuto era 2,9 antes da primeira execução. As execuções rodaram em sequência, sem pausa entre elas.

## O que mudou

[`kof-mut.json`](../../kof-mut.json) ganhou `"fastJvmCommands": true` depois de `"maxParallelMutants": 4`; nenhuma outra chave mudou. Com a chave, o KofMut coloca `-XX:TieredStopAtLevel=1` em `JAVA_TOOL_OPTIONS` de cada comando de check e de teste, e esses processos JVM curtos ficam no primeiro nível do compilador. O argv não muda. [`docs/desenvolvimento.md`](../../docs/desenvolvimento.md) e [`docs/desenvolvimento.pt_BR.md`](../../docs/desenvolvimento.pt_BR.md) explicam a chave no parágrafo de `kof-mut.json`.

## `verify-kofmut`

Comando, na raiz do SiFuture: `python3 scripts/kof-sensors/verify-kofmut ~/projects/kof-mut <diretório>`.

Antes da reinstalação, exit 1:

```text
Installed KofMut image 670059ec9dd5325bf3f063c8863f46712f3ffcfeec8e4b3e7591d511ca159080 is stale relative to /home/renanfranca/projects/kof-mut at 1234290361f085ba2c911bc55eb781c1e7015a78; reinstall with ./install.sh. Differing runtime sources: src/main/kof/kofmut/Evidence.kf, src/main/kof/kofmut/Inputs.kf, src/main/kof/kofmut/JsonShape.kf, src/main/kof/kofmut/Run.kf, src/main/kof/kofmut/RunResources.kf
```

Depois, exit 0, com o caminho de `mutation-summary-a8802e5a-e256-40cf-8c4b-b4b31857c119.json`. `npm run sensors:doctor` mostra `kof-mut  KofMut 0.1.0 image 0035646ff949  ok` e `kof  kof 0.7.0  ok`.

## Execuções reais

A é a configuração da `main` (`git show main:kof-mut.json`), sem a chave; F é o `kof-mut.json` do working tree. Escopo: [`kof-mut-scope.json`](../../kof-mut-scope.json), `Background.kf` e `Meteor.kf`. Cada execução, na raiz do SiFuture:

```bash
kof-mut run --project "$PWD" --files "$PWD/kof-mut-scope.json" \
  --config <.agent/tmp/fast-jvm/kof-mut-before.json | kof-mut.json> \
  --report-dir "$PWD/.agent/tmp/fast-jvm/reports" --run-id "$(uuidgen)" \
  > .agent/tmp/fast-jvm/<a|f>-<n>.stdout 2> .agent/tmp/fast-jvm/<a|f>-<n>.stderr
echo $? > .agent/tmp/fast-jvm/<a|f>-<n>.exit
```

Para cada uma, li o relatório da linha `reportPath=`, gravei a lista ordenada `id<TAB>status<TAB>phase` dos mutantes e contei, no diretório de logs citado no `evidence` do primeiro mutante, os `*.stderr` que contêm `Picked up JAVA_TOOL_OPTIONS: -XX:TieredStopAtLevel=1`. Ordem: A1, F1, A2, F2, A3, F3. Em todas: 27 candidatos, 27 executados, 27 `Killed`; `survived`, `compileError`, `timeout`, `testError` e `pending` iguais a 0; `limitations: []`; `kofVersion: "0.7.0"`.

| Execução | Exit | Status | `durationMs` | Baseline check / test (ms) | Mediana por mutante (ms) | sha256 da lista | Aviso |
| --- | ---: | --- | ---: | --- | ---: | --- | --- |
| A1 | 0 | complete | 64716 | 1683 / 3072 | 8574 | `e7db5756…98b7` | 0 de 56 |
| F1 | 0 | complete | 48140 | 1501 / 3244 | 6319 | `e7db5756…98b7` | 56 de 56 |
| A2 | 0 | complete | 126669 | 2074 / 4416 | 16811 | `e7db5756…98b7` | 0 de 56 |
| F2 | 0 | complete | 56218 | 1426 / 3140 | 7502 | `e7db5756…98b7` | 56 de 56 |
| A3 | 0 | complete | 123723 | 1681 / 2945 | 17174 | `e7db5756…98b7` | 0 de 56 |
| F3 | 0 | complete | 54231 | 1432 / 3202 | 7143 | `e7db5756…98b7` | 56 de 56 |

Hash completo, igual nas seis listas: `e7db57562fe0ce92042dadd7a3b0a7250808dc76371a29f53b932036ba1298b7`. Os 56 logs de stderr de cada execução são 2 do baseline e 2 por mutante.

Tempo:

- Mediana de três: A 123723 ms, F 54231 ms, F em **44%** do tempo de A (43,8%).
- Mediana das quatro execuções previstas no plano (A1, F1, A2, F2): A 95692,5 ms, F 52179 ms, 54,5%.
- Por par: F1/A1 74,4%, F2/A2 44,4%, F3/A3 43,8%.

### Por que 44% e não os 62% do KofMut

O plano manda explicar uma diferença maior que 15 pontos. A diferença está no lado A. As F ficaram estáveis, entre 48 e 56 s. A A1, que começou com a máquina fria, levou 64,7 s, perto dos cerca de 60 s que o KofMut mediu para A no `Meteor.kf`. A A2 e a A3 vieram logo depois de outras execuções e levaram quase o dobro. Em A2 e A3, a lentidão foi uniforme: todos os mutantes ficaram entre 12,7 e 20,3 s, contra 7,8 a 9,3 s em A1. O baseline, que roda um comando por vez, ficou mais lento em A2 mas normal em A3; a lentidão aparece sobretudo quando quatro mutantes rodam em paralelo. Isso aponta para uma causa da máquina, não para um mutante.

O registro do KofMut (`~/projects/kof-mut/.agent/validation/fast-jvm-commands.md`, "SiFuture measurement") esperava a máquina ficar quieta antes de cada execução e mostra throttling térmico só nas execuções A (`throttleDelta` > 0, 90 a 92 °C), nunca nas F. Aqui não houve espera nem pausa, havia carga externa, e eu não medi temperatura nem throttling. Por isso a causa mais provável é o aquecimento e a carga somados, que pesam mais em A porque o compilador otimizador usa mais CPU. Mas isso é uma hipótese coerente com o registro do KofMut, não um fato medido aqui.

Consequência: 44% vale para estas execuções, numa máquina ocupada e quente. Numa máquina quieta, a referência continua sendo a do KofMut, de 61 a 63%. A documentação mostra a faixa por par, de 44% a 74%, e a referência de 62% do KofMut numa máquina quieta; a explicação por carga e aquecimento fica só neste registro, como hipótese.

## Critérios

| Critério | Fonte | Comando ou verificação | Observado | Resultado |
| --- | --- | --- | --- | --- |
| Identidade: mesma lista `id/status/phase` | registro do KofMut, "Identity"; `~/projects/kof-mut/docs/cli.md`, parágrafo de `fastJvmCommands`, pede a comparação | `sha256sum` das seis listas | um único hash; `complete` nas seis | passa |
| Aplicada: aviso em todo log de F e em nenhum de A | `docs/cli.md` do KofMut, parágrafo de `fastJvmCommands` | `grep -F` nos `*.stderr` do diretório de logs de cada execução | F: 56 de 56 nas três; A: 0 de 56 nas três | passa |
| Sem limitação nova | registro do KofMut, "No run was discarded" e tabela de critérios | `counts` e `limitations` dos seis relatórios | iguais: 27 `Killed`, zero no resto, `limitations: []` | passa |
| Tempo | registro do KofMut, "Speed" (61,6% e 62,8%) | medianas de `durationMs` | 44% com três de cada; 54,5% com as quatro do plano | registrado; diferença de 18 pontos explicada acima |
| Exit coerente com o veredito | `~/projects/kof-mut/docs/report-format.md`, "Overall status and process exit": `complete` com todos `Killed` dá exit 0; [`scripts/mutation-step.mjs`](../../scripts/mutation-step.mjs), `VERDICTS`, traduz exit 0 em PASS | arquivos `.exit` contra `status` e estados | exit 0, `complete`, todos `Killed` nas seis | passa |

Com a imagem antiga, ou se a chave não fosse lida, F não teria o aviso. Se a opção mudasse um resultado de teste, o hash da lista mudaria ou apareceria `TestError` ou `Timeout`.

## Desvios do plano

- **Duas execuções a mais (A3, F3).** O plano previa quatro. Com só duas de cada, a mediana é a média, e a A2 parecia um ponto fora da curva. O par extra mostrou o contrário: a A1 era a exceção. A mediana de três segue o registro do KofMut, que também rodou três de cada configuração. Na revisão da PR, a documentação passou a mostrar a faixa por par (44% a 74%) em vez de um número só, porque a variância entre pares é grande. O valor com as quatro execuções do plano está registrado acima.
- **Cinco fontes diferentes no `verify-kofmut` de antes**, não quatro: `RunResources.kf` também mudou na `main` do KofMut. Não muda nada no trabalho.

## Não regressão

- `python3 scripts/kof-sensors/verify-kofmut ~/projects/kof-mut .agent/tmp/fast-jvm/verify-kofmut-final`: exit 0, `mutation-summary-4e9e81e6-c422-4929-b151-863d1b538aa6.json`.
- `npm run test:sensors`: 72 testes, 72 verdes, 0 falhas, exit 0.
- `npm run check`: `CHECK: PASS`, exit 0, com `mutation SKIP (no production Kof file changed against main)`. É esperado, porque nenhum `.kf` muda; não substitui as execuções reais acima.
- `npm run docs:sensor`: `SENSOR docs: PASS (0 findings)`.
- `git diff --check`: exit 0.

## Lacunas

- Temperatura, throttling e carga externa por execução não foram medidos. A explicação do tempo é uma hipótese.
- Só o escopo atual (`Background.kf` e `Meteor.kf`) foi medido. O risco de um teste longo ficar lento sem o compilador otimizador e passar dos 30000 ms de `commandTimeoutMs` não foi avaliado em escopos maiores.
- O `npm run check` não exercita a chave: sem `.kf` de produção alterado em relação à `main`, o passo `mutation` fica em SKIP.

Material de apoio opcional, fora do Git: `.agent/tmp/fast-jvm/`, com `runs.log`, os `*.stdout`, `*.stderr`, `*.exit`, `*.states.tsv` de cada execução, os relatórios em `reports/` e as saídas de `verify-kofmut`.
