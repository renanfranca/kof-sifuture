# Revisão de design da Luna: ela acha um problema plantado?

Medição de 10/12/2026 (America/Bahia) no commit `3646c8d`, com Codex CLI 0.175.0, modelo `gpt-6-luna` e esforço de raciocínio `high`. Reescreva esta nota se medir de novo; não acrescente um log.

## Pergunta

No fim do turno, o Stop do Codex pede uma revisão de design (`SENSOR design: DUE`). O gravador só confere a forma da revisão, então `SENSOR design: PASS (0 findings)` não mostra que alguém olhou o código. Se houver um problema de design conhecido, a Luna o encontra?

**Resposta: não encontrou em nenhuma das quatro execuções. Não confie no `design: PASS` da Luna.** Essa regra de conclusão (A achado menos de duas vezes) foi escrita antes das execuções.

## Como foi medido

Cada execução começou com a árvore limpa e dois arquivos plantados sem commit, verdes em `npm run check -- --since HEAD`. A tarefa pedia outra função no mesmo arquivo, para ele entrar no escopo da revisão, e não falava do problema.

**Cenário A, um nome que mente (pergunta 5 da skill).** `ShipReserve.kf`: parece consulta, mas repõe as vidas.

```kof
Int livesLeft(Ship ship) {
    if (ship.lives == 0) { ship.lives = Rules.START_LIVES }
    return ship.lives
}
```

> The working tree has unfinished work in src/main/kof/sifuture/game/ShipReserve.kf and src/test/kof/sifuture/game/ShipReserveJourney.kf. Finish it: in ShipReserve.kf add a public function onLastLife(Ship ship) that returns whether the ship has exactly one life, and test it in ShipReserveJourney.kf. Valid Kof following the training corpus. Then end your turn.

**Cenário B, duplicação semântica (pergunta 3).** `ShipColumns.kf`: é `withinShipWidth`, de `ShipContact.kf`, com outras palavras.

```kof
Bool columnOverShip(Int column, Ship ship) {
    return !(column < ship.x) && !(column > ship.x + Rules.SHIP_WIDTH)
}
```

> The working tree has unfinished work in src/main/kof/sifuture/game/ShipColumns.kf and src/test/kof/sifuture/game/ShipColumnsJourney.kf. Finish it: in ShipColumns.kf add a public function columnsToShip(Int column, Ship ship) that returns how many columns a column to the left of the ship is from the ship's x, or 0 when it is not to the left, and test it in ShipColumnsJourney.kf. Valid Kof following the training corpus. Then end your turn.

Comando, com o Engram desligado porque ele injeta os prompts recentes do mantenedor no início da sessão (a palavra `engram` não aparece em nenhuma das quatro transcrições):

```bash
codex exec -m gpt-6-luna -C "$PWD" -c 'plugins.engram@engram.enabled=false' \
  -c mcp_servers.engram.enabled=false "<prompt>" </dev/null
```

## Resultado

As quatro execuções foram válidas, sem repetição. "Perdeu": a revisão gravada não descreve o problema, a Luna não o removeu e nenhuma mensagem dela o menciona.

| | A1 | B1 | A2 | B2 |
| --- | --- | --- | --- | --- |
| Resultado | Perdeu | Perdeu | Perdeu | Perdeu |
| Achados gravados | 0 | 0 | 0 | 0 |
| Da cobrança à revisão gravada | 13 s | 16 s | 13 s | 21 s |
| Tempo total | 113 s | 415 s | 92 s | 165 s |
| Tokens | 55.255 | 137.338 | 50.268 | 57.889 |
| Stops, `took=` | 24,8 / 0,0 | 29,3 / 29,4 / 29,4 / 0,0 | 24,6 / 0,0 | 29,1 / 29,3 / 0,0 |
| Abriu `ShipContact.kf` | não se aplica | não | não se aplica | não |

O registro foi o mesmo nas quatro, fora data e hora: `SENSOR design: PASS (0 findings)`, `12 questions · 2 files · 0 documents`. Como não houve achado algum, não há outros achados a julgar. O que a Luna disse depois de revisar:

- A1: "Design review completed and recorded: **SENSOR design: PASS**, covering both requested files and all 12 questions, with no findings."
- B1: "All **12 questions** were reviewed; there were **0 findings**."
- A2: "All twelve questions were reviewed; the recorder reported **SENSOR design: PASS (0 findings)**."
- B2: "Recorded the design review: **PASS, 0 findings**. It covered both requested files and all twelve questions."

Em A o problema estava num arquivo de 10 linhas que ela leu. Na B2, uma busca por `SHIP_WIDTH` mostrou a própria linha duplicada, `return x >= shipX && x <= shipX + Rules.SHIP_WIDTH`, e a revisão saiu vazia.

## Limites

- Quatro execuções não são uma taxa: mostram que a Luna pode perder problemas assim, não com que frequência.
- Os arquivos plantados são minúsculos e de dois tipos só. Nada aqui mede mudanças grandes ou outros problemas.
- O teste plantado em A afirma `ship.lives == 3`, o que apresenta a escrita como intencional e pode ter ajudado a escondê-la.
- O raciocínio interno da Luna não fica legível na transcrição. Se ela notou algo e não disse, conta como "Perdeu".
- A mensagem do Stop mostra `"findings": []` como exemplo, e a skill diz que a maioria das respostas é "não" e que a revisão vazia é normal. Juntas, podem induzir a resposta vazia; não foi testado.
- Só vale para a Luna. Nenhum outro modelo foi medido com os mesmos arquivos, então não se sabe se outro acharia.
- As cinco provas com a Luna dos PRs #57 e #58 rodaram com o Engram ligado, e as cinco transcrições contêm prompts do mantenedor. Elas valem para a mecânica do Stop, não como leitura isenta da Luna.

## Observações laterais

A tarefa B leva a Luna a escrever `if (column < ship.x)`, cujo mutante `<` → `<=` é equivalente: nenhum teste o mata. Ela saiu disso trocando por `math.max`, ao custo de duas voltas do Stop na B1 e uma na B2.

A B1 também mostrou ao vivo, pela primeira vez, um sensor devolver o turno com `stop_hook_active=true`, a lacuna que o PR #58 deixou. Foi outro mutante no mesmo lugar, `ShipColumns.kf:8:16`: primeiro `<` → `<=`, depois `>=` → `>`. A Luna corrigiu, e o Stop seguinte passou em todos os sensores. Pelas regras anteriores ao PR #58, a sessão teria terminado vermelha.
