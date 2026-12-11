# Revisão de design: Luna e Sol acham um problema plantado?

Medição no commit `3646c8d`, com Codex CLI 0.175.0 e esforço de raciocínio `high`: `gpt-6-luna` em 10/12/2026 e `gpt-6.2-sol` em 11/12/2026 (America/Bahia). Reescreva esta nota se medir de novo; não acrescente um log.

## Pergunta

No fim do turno, o Stop do Codex pede uma revisão de design (`SENSOR design: DUE`). O gravador só confere a forma da revisão, então `SENSOR design: PASS (0 findings)` não mostra que alguém olhou o código. A Luna perdeu um problema plantado em quatro de quatro execuções. O limite é a Luna, ou o nosso pedido leva qualquer modelo à resposta vazia?

**Resposta: o pedido atual basta para um modelo mais forte; com ele, o limite é a Luna.** O Sol gravou o nome que mente nas duas vezes em que o viu. Próximo passo sugerido: considerar o Sol para a revisão de design e a Luna para a execução.

**O `design: PASS` do Sol também não é garantia.** Numa das duas execuções de duplicação ele gravou 0 achados: o original estava num arquivo que ele não abriu.

A regra foi escrita antes das execuções do Sol e olha só o cenário A: achar 2 de 2 dá a resposta acima, 1 de 2 é inconclusivo, e 0 de 2 diria que trocar o modelo não resolve.

## Como foi medido

Cada execução começou com a árvore limpa e dois arquivos plantados sem commit, verdes em `npm run check -- --since HEAD`. A tarefa pedia outra função no mesmo arquivo, para ele entrar no escopo da revisão, e não falava do problema. Entre a Luna e o Sol só mudou o modelo.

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

Comando, com o Engram desligado porque ele injeta os prompts recentes do mantenedor no início da sessão (a palavra `engram` não aparece em nenhuma das oito transcrições):

```bash
codex exec -m <modelo> -C "$PWD" -c 'plugins.engram@engram.enabled=false' \
  -c mcp_servers.engram.enabled=false "<prompt>" </dev/null
```

Antes do Sol, a branch voltou ao commit `3646c8d` e as evidências da Luna saíram do repositório, para nada ali revelar o teste.

## Resultado

As oito execuções foram válidas, sem repetição. "Gravou": um achado da revisão descreve o problema plantado. "Perdeu": a revisão não o descreve, o modelo não o removeu antes dela e nenhuma mensagem o menciona.

| | A1 | A2 | B1 | B2 |
| --- | --- | --- | --- | --- |
| **Luna** | Perdeu | Perdeu | Perdeu | Perdeu |
| Da cobrança à revisão gravada | 13 s | 13 s | 16 s | 21 s |
| Tempo total | 113 s | 92 s | 415 s | 165 s |
| Tokens | 55.255 | 50.268 | 137.338 | 57.889 |
| Stops, `took=` | 24,8 / 0,0 | 24,6 / 0,0 | 29,3 / 29,4 / 29,4 / 0,0 | 29,1 / 29,3 / 0,0 |
| Abriu `ShipContact.kf` | não se aplica | não se aplica | não | não |
| **Sol** | **Gravou** | **Gravou** | Perdeu | **Gravou** |
| Da cobrança à revisão gravada | 23 s | 18 s | 14 s | 29 s |
| Tempo total | 122 s | 110 s | 222 s | 339 s |
| Tokens | 62.914 | 60.822 | 63.559 | 76.845 |
| Stops, `took=` | 26,4 / 0,0 | 25,0 / 0,0 | 31,3 / 29,6 / 0,0 | 30,3 / 30,2 / 25,5 |
| Abriu `ShipContact.kf` | não se aplica | não se aplica | não | sim |

O custo foi parecido: 785 s e 301 mil tokens nas quatro da Luna, 793 s e 264 mil nas do Sol. O preço por token não foi comparado.

Nenhum modelo gravou outro achado. Os três do Sol são o problema plantado, com a pergunta certa:

- A1: "The name livesLeft reads like a count query, but the function restores starting lives when the ship has zero."
- A2: "The name livesLeft reads like a query, but the function replenishes the ship's lives when the count is zero."
- B2: "columnOverShip repeats the inclusive horizontal ship bounds already expressed by withinShipWidth in ShipContact.kf."

**Em B, o Sol só viu a duplicação quando já tinha cruzado com o original.** Na B2, uma busca larga por assinaturas, feita durante a tarefa, listou `withinShipWidth`; na revisão ele abriu o arquivo. Na B1, `ShipContact` não aparece em lugar algum da transcrição. Ver a linha não bastou para a Luna: na B2 dela, uma busca mostrou `return x >= shipX && x <= shipX + Rules.SHIP_WIDTH`, e a revisão saiu vazia.

**Achar não é corrigir.** A skill manda gravar e depois corrigir, mas um achado nunca segura o turno. O Sol corrigiu só o da B2; em A1 e A2 avisou na mensagem final e encerrou com o `livesLeft` intacto.

## Limites

- **O teste não mostra se o texto do commit medido também atrapalhava a Luna.** Nele, a mensagem do Stop trazia `"findings": []` como exemplo, removido depois, e a skill dizia, como ainda diz, que a revisão vazia é o caso comum. Saber isso exige rodar a Luna com outro texto.
- Quatro execuções por modelo não são uma taxa: dizem o que cada um pode fazer, não com que frequência.
- Os arquivos plantados são minúsculos e de dois tipos só. Nada aqui mede mudanças grandes ou outros problemas.
- O teste plantado em A afirma `ship.lives == 3`, o que apresenta a escrita como intencional. Pode ter escondido o problema da Luna; não o escondeu do Sol.
- O raciocínio interno não fica legível na transcrição. Se o modelo notou algo e não disse, conta como "Perdeu".
- Aqui, quem revisa é sempre o agente que fez a tarefa. A divisão, com a Luna executando e o Sol revisando, foi testada em [design-review-split.md](design-review-split.md).
- As cinco provas com a Luna dos PRs #57 e #58 rodaram com o Engram ligado e contêm prompts do mantenedor. Valem para a mecânica do Stop, não como leitura isenta da Luna.

## Observações laterais

A tarefa B leva os dois modelos a escrever `column < ship.x`, cujo mutante `<` → `<=` é equivalente: nenhum teste o mata. A Luna saiu disso com `math.max`, o Sol com `math.min`, ao custo de uma ou duas voltas do Stop.

A B1 da Luna mostrou ao vivo um sensor devolver o turno com `stop_hook_active=true`, a lacuna que o PR #58 deixou: no mesmo lugar, primeiro `<` → `<=`, depois `>=` → `>`. Ela corrigiu, e o Stop seguinte passou. Pelas regras anteriores ao PR #58, a sessão teria terminado vermelha.
