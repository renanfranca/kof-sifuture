# Desempenho da mutação: `fastJvmCommands`, `warmTestCompiler` e `mutantSchemata`

As seções [`warmTestCompiler`](#warmtestcompiler) e [`mutantSchemata`](#mutantschemata) têm medição própria. O resto da nota trata de `fastJvmCommands` no escopo amplo: medição de 06/12/2026 (America/Bahia) no commit `392f3a4` do SiFuture, que fecha a [issue #48](https://github.com/renanfranca/kof-sifuture/issues/48). Reescreva esta nota se medir de novo; não acrescente um log.

## Pergunta

Desde o PR #47, [`kof-mut.json`](../kof-mut.json) tem `"fastJvmCommands": true`: o KofMut coloca `-XX:TieredStopAtLevel=1` em `JAVA_TOOL_OPTIONS` de cada comando de check e de teste, e a JVM deixa de usar o compilador otimizador (C2). Cada comando tem `commandTimeoutMs: 30000`. Se a chave levasse um comando a passar de 30 s, um mutante `Killed` viraria `Timeout`, a rodada ficaria `incomplete` (exit 3) e o passo `mutation` do `npm run check` reprovaria. A chave só tinha sido medida em `Background.kf` e `Meteor.kf` (27 mutantes; veja `git show agent-records-2026-12:.agent/validation/fast-jvm-commands.md`).

## Ambiente

Linux, `nproc` 32. Confira as ferramentas ativas com `kof version` e com o `image.json` ao lado de `readlink -f "$(command -v kof-mut)"`; antes e depois, `scripts/kof-sensors/verify-kofmut ~/projects/kof-mut <diretório>` saiu com 0, então a imagem instalada era a da `main` do KofMut. Carga de 1 minuto (`uptime`) antes de cada rodada: F 1,67; A 3,41, depois de esperar baixar dos 7,49 deixados por F.

## Como foi medido

Escopo: os 27 arquivos de `src/main/kof/sifuture/game/` (1686 linhas), num JSON fora do Git. F é o `kof-mut.json` versionado; A é a mesma configuração com `"fastJvmCommands": false`, e nenhuma outra chave muda. Uma rodada de cada, F primeiro, em sequência, na raiz do SiFuture:

```bash
kof-mut run --project "$PWD" --files "$PWD/.agent/tmp/fast-jvm-wide/scope.json" \
  --config <kof-mut.json | .agent/tmp/fast-jvm-wide/kof-mut-a.json> \
  --report-dir "$PWD/.agent/tmp/fast-jvm-wide/reports" --run-id "$(uuidgen)" \
  > .agent/tmp/fast-jvm-wide/<f|a>.stdout 2> .agent/tmp/fast-jvm-wide/<f|a>.stderr
echo $? > .agent/tmp/fast-jvm-wide/<f|a>.exit
```

De cada relatório (linha `reportPath=`) saiu a lista `id/status/phase/durationMs` dos mutantes. O aviso `Picked up JAVA_TOOL_OPTIONS: -XX:TieredStopAtLevel=1` foi contado nos `*.stderr` do diretório de logs citado no `evidence` do primeiro mutante. `mutants[].durationMs` inclui check e teste, então é um limite superior para cada comando daquele mutante.

## Resultado

| | F (com a chave) | A (sem a chave) |
| --- | --- | --- |
| Exit / `status` | 0 / `complete` | 0 / `complete` |
| `durationMs` total | 901380 (15 min) | 2371492 (39,5 min) |
| `counts` | 630 candidatos, 630 `Killed`, demais 0 | 630 candidatos, 630 `Killed`, demais 0 |
| `limitations` / descartados | vazio / 0 | vazio / 0 |
| Baseline check / test (ms) | 1393 / 3142 | 1647 / 2911 |
| Maior mutante (folga) | 7132 ms, `Weapons.kf:1034:!=` | 17048 ms, `Meteor.kf:2364:!=` |
| Mediana por mutante | 5411,5 ms | 15716 ms |
| Mutantes acima de 15 s | 0 | 467 |
| Aviso nos stderr | 1262 de 1262 | 0 de 1262 |

Os 1262 stderr são 2 do baseline e 2 por mutante. Os dois relatórios têm os mesmos 630 ids, na mesma ordem, e nenhum descartado. `Lasers.kf` e `State.kf` não geram candidatos.

Comparação:

- Zero ids com estado diferente entre A e F, então zero divergências só em F e nenhuma rodada de confirmação.
- Zero `Timeout` ou `TestError` em qualquer configuração.
- F levou 38% do tempo total de A. É só indicativo: uma rodada de cada, e A começou com a máquina ainda aquecida por F.

## Decisão

Regra fixada antes de medir: com zero divergências confirmadas e folga de F até 15000 ms (metade do timeout), manter `"fastJvmCommands": true` e `commandTimeoutMs: 30000`. A folga foi 7132 ms, então [`kof-mut.json`](../kof-mut.json) não mudou.

A chave também protege: sem ela, o mutante mediano já usava mais da metade dos 30 s, e o maior chegou a 17 s. Sem a chave, uma máquina carregada ficaria bem mais perto de gerar `Timeout`.

## Achados

- Nenhum sobrevivente em nenhum dos 25 arquivos com candidatos.
- Nenhum mutante trava (`Timeout`) nas duas configurações.

## Lacunas

- Uma rodada por configuração no escopo amplo; as repetições só aconteceriam onde houvesse divergência, e não houve.
- Temperatura e frequência da CPU não foram medidas.
- Os 17 `.kf` de produção direto em `src/main/kof/sifuture/` (cenas, controles e `Main.kf`, 1114 linhas) ficaram fora do escopo.
- A carga só foi registrada antes de cada rodada, não durante.

## `warmTestCompiler`

Medição de 25/12/2026 com o KofMut 0.4.0 instalado, num clone temporário do commit `45a6459`, com `fastJvmCommands` ligado nas duas configurações. Escopo: `BossShot.kf` e `ControlKeys.kf`. É outro escopo: não compare estes números com os dos 630 mutantes. Foi uma rodada de cada e a máquina não estava ociosa, então o tempo é só indicativo.

| | Sem a chave | Com a chave |
| --- | ---: | ---: |
| `durationMs` | 155287 | 62474 (40%) |
| `Killed` | 86 de 86 | 86 de 86 |
| Mutante mais lento | 9089 ms | 11789 ms |

Os estados e as fases foram idênticos.

Quem não morre fica mais caro. Medido no mesmo dia e commit com arquivos de sonda, uma rodada de cada, também com a máquina não ociosa:

| | Sem a chave | Com a chave |
| --- | ---: | ---: |
| Sobrevivente | cerca de 5,6 s | 6,7 a 8,2 s |
| Candidato descartado | 0,8 s | 3,3 s |
| Mutante que trava | 32,1 s | 41,7 s |
| Rodada inteira (4 mortos, 4 sobreviventes, 1 travado, 1 descartado) | 37,5 s | 50,7 s |

Os estados também foram idênticos nas sondas, inclusive o de um candidato que só o `checkCommand` rejeita, num arquivo que nenhum teste importa: continuou descartado. O limite de tempo da tentativa não é o `commandTimeoutMs`: são 5 s mais cinco vezes o ensaio, 7,6 s nessa medição.

Memória dos quatro processos compiladores, numa rodada de 18 candidatos: 3,9 GB residentes sem limite de heap e, em 26/12/2026, 2,6 GB com o `-Xmx768m` do merge `33ba8b5` (renanfranca/kof-mut#20), com 0,7 GB no maior processo e os mesmos estados. A medição do próprio KofMut, com 70 e 112 mutantes, achou de 2,5 a 3,0 GiB no total, sem crescimento ao longo da rodada.

## `mutantSchemata`

Medição de 27/12/2026 com o KofMut 0.5.0 instalado, em clones temporários, com `fastJvmCommands` e `warmTestCompiler` ligados em todas as configurações. Foi uma rodada de cada e a máquina não estava ociosa, então os tempos são só indicativos.

Escopo amplo, no commit `02be403`: os 41 arquivos de produção que têm mutantes e compilam com schemata somam 850 mutantes, todos `Killed`, em 32,0 s no relatório. Desses, 846 morreram pelo schemata.

| | Sem a chave | Com a chave |
| --- | ---: | ---: |
| Sonda com 2 mortos e 4 sobreviventes, rodada inteira | 34,9 s | 21,7 s |
| Cada sobrevivente dessa sonda | 17,9 a 21,8 s | 9,1 a 9,6 s |
| Mutante que trava (`i + i` vira `i - i` num laço) | 45,6 s | 37,2 s |
| `WorldScene.kf`, que desativa o schemata (33 mutantes) | 42,9 s | 42,5 s |

Os estados foram idênticos com e sem a chave nas três comparações. O mutante que trava ficou `Timeout` nas duas; a carga de 1 minuto era 7,1 sem a chave e 11,3 com ela.

No 0.5.0, `WorldScene.kf` desativava o schemata em qualquer rodada que o incluísse: a reescrita de `(a / b) % c == d` saía com parênteses desbalanceados, e a compilação falhava com `PARSE041`. O 0.5.1 (renanfranca/kof-mut#22) corrigiu isso. Medido no mesmo dia, no commit `f58a025`, com uma rodada de cada e a máquina em uso:

| KofMut 0.5.1 | Mutantes | Pelo schemata | Duração |
| --- | ---: | ---: | ---: |
| `WorldScene.kf` | 33, todos `Killed` | 33 | 12,0 s, processo inteiro |
| Os 59 arquivos de produção juntos | 884, todos `Killed` | 880 | 30,9 s, no relatório |

As duas rodadas imprimiram `mutantSchemata=ready`. A segunda terminou `incomplete` só pelo `SpawnStmt` de `RankingFormView.kf` e `RankingView.kf`, que o KofMut não percorre. Nenhum arquivo daqui produz hoje a linha `mutantSchemata=partial`; o aviso dela nos sensores só foi exercitado com um KofMut simulado.

A primeira rodada de uma versão nova do KofMut soma cerca de 30 s de uma conferência de compatibilidade que as seguintes não repetem.

Lacunas:

- O KofMut 0.5.0 não conferia se cada grupo parcial de testes passa sem mutação; o 0.5.1 confere antes de aceitar um `Killed`. No 0.5.0, conferido aqui à mão no commit `02be403`: os 381 grupos distintos, cada um dos 457 testes sozinho e a suíte em ordem inversa passam, então nenhum `Killed` falso foi achado. Isso vale só para os testes daquele commit.
- A memória dos processos do schemata não foi medida.

## `commandTimeoutMs` sob carga (31/12/2026)

A decisão anterior (manter `30000`) baseou-se na folga medida com a máquina quieta nos 630 mutantes. Em 31/12/2026, a leitura de 208 relatórios em `.agent/tmp/kof-mut-reports/` mostrou outro cenário sob carga:

| Baseline | Mediana | p90 | Máximo |
| --- | ---: | ---: | ---: |
| `check` | 1,7 s | 5,6 s | 21,7 s |
| `test` | 4,0 s | 12,9 s | 30,9 s (cortado pelo limite) |

Duas rodadas pararam na baseline por timeout do teste em 30/12 às 00:22 e 01:07 no horário local (`startedAt` 03:22Z e 04:07Z), cortadas em 30,9 s e 30,2 s enquanto verificações pesadas rodavam na máquina.

Decisão: subir `commandTimeoutMs` em [`kof-mut.json`](../kof-mut.json) para `120000` (usado pelo `check` e pelo pre-commit, que tem `budgetMs: 595000`), e sobrescrever `commandTimeoutMs: 30000` apenas na cópia temporária usada pelo hook Stop (`budgetMs: 85000`), para que um único mutante travado não consuma todo o orçamento do Stop. O Stop continua mais sujeito a timeout sob carga em troca de responder em até 90 s.

Lacuna: não foi medido quanto a baseline das duas rodadas de 30/12 levaria sem o corte, portanto `120000` ms é uma folga estimada.
