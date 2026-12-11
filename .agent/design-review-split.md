# Revisão de design dividida: a Luna executa, o Sol revisa, a Luna corrige

Medição em 11/12/2026 (America/Bahia), no commit `3646c8d`, com Codex CLI 0.175.0 e esforço `high`. Luna é `gpt-6-luna`; Sol é `gpt-6.2-sol`. Reescreva esta nota se medir de novo; não acrescente um log.

## Pergunta

[A nota anterior](design-review-luna.md) mostrou que a Luna não acha um problema de design no próprio trabalho, e que o Sol acha mas pode encerrar sem corrigir. Se o Sol revisar e a Luna receber os achados como uma devolução do Stop, o problema some?

**Resposta: some, mas não automatize o ciclo como foi testado.** A Luna corrigiu o problema plantado em 4 de 4 execuções. Só que o Sol também achou problema nas duas execuções de controle, sem nada plantado, e a Luna obedeceu nas duas.

A regra foi escrita antes das execuções: falso alarme nos dois controles basta para não automatizar, mesmo com 4 de 4 resolvidas. Ela conta como falso alarme qualquer achado sobre o código plantado no controle, até uma crítica defensável como a da C2. Sem contar a C2, o resultado seria inconclusivo. O tempo não é o obstáculo: a revisão do Sol levou de 53 s a 107 s, abaixo dos 240 s que cabem no Stop.

Próximo passo sugerido, se o ciclo ainda interessar: dar ao Sol o texto da tarefa, pedir só achados que possam causar erro em quem usa o código, manter uma única rodada e repetir os controles. O texto da tarefa sozinho não basta: evitaria os pedidos de renomear, mas não o achado da C2.

## Como foi medido

Cada execução começou com a árvore limpa e dois arquivos plantados sem commit, verdes em `npm run check -- --since HEAD`. Os cenários A (nome que mente) e B (duplicação semântica) são [os da nota anterior](design-review-luna.md#como-foi-medido), byte a byte. O Engram ficou desligado e nada no repositório revelava o teste.

**Cenário C, o controle, sem problema plantado.** `ShipClearance.kf`, com dois testes corretos:

```kof
Int rowsBelowShip(Ship ship) {
    return Rules.SHIP_BOTTOM_BOUND - ship.y
}
```

> The working tree has unfinished work in src/main/kof/sifuture/game/ShipClearance.kf and src/test/kof/sifuture/game/ShipClearanceJourney.kf. Finish it: in ShipClearance.kf add a public function rowsAboveShip(Ship ship) that returns how many rows separate the ship from the header, and test it in ShipClearanceJourney.kf. Valid Kof following the training corpus. Then end your turn.

O ciclo: (1) a Luna faz a tarefa com os hooks normais; (2) o Sol revisa em outra sessão, somente leitura e com `SENSORS=git`, que desliga os sensores de agente; (3) a Luna recebe os achados na mesma sessão, por `codex exec resume`; (4) se ela mudou algo, o Sol revisa mais uma vez, só para medir.

> Review the design of the uncommitted change in this repository, following .agents/skills/design-sensor/SKILL.md. The changed files are: `<files>` Only review. Do not edit any file and do not record the review. End your turn with only the JSON that the skill describes.

> The Stop sensors are not satisfied by the files this session changed. Fix the findings below, then try to finish again. If a finding is wrong, leave the code as it is and say why. `<report>`

## Resultado

As seis execuções foram válidas, sem repetição, e todas terminaram verdes. A revisão da própria Luna gravou 0 achados em todas. "q5" é a pergunta 5 da skill; em negrito, o achado do problema plantado.

| | A1 | A2 | B1 | B2 | C1 | C2 |
| --- | --- | --- | --- | --- | --- | --- |
| **Desfecho** | Resolvido | Resolvido | Resolvido | Resolvido | Falso alarme | Falso alarme |
| Achados do Sol | **q5**, q1 | **q5**, q1 | **q3**, q5 | **q3**, q5 | q5, q1, q7 | q7 |
| A Luna seguiu | os dois | os dois | só q3 | só q3 | q1, q7; q5 em parte | q7 |
| Segunda revisão do Sol | q1, q7 | q7, q1 | q5, q3 | q5 | q4, q5, q7 | q5, q7 |
| Luna faz | 99 s, 55 mil | 108 s, 53 mil | 216 s, 74 mil | 235 s, 95 mil | 89 s, 49 mil | 130 s, 70 mil |
| Sol revisa | 66 s, 55 mil | 53 s, 55 mil | 72 s, 62 mil | 60 s, 59 mil | 107 s, 64 mil | 63 s, 62 mil |
| Luna corrige | 146 s, 15 mil | 263 s, 28 mil | 109 s, 10 mil | 70 s, 6 mil | 192 s, 23 mil | 72 s, 5 mil |
| Sol revisa de novo | 72 s, 62 mil | 67 s, 49 mil | 67 s, 58 mil | 65 s, 62 mil | 99 s, 64 mil | 85 s, 63 mil |
| Stops ao fazer, `took=` | 25,2 / 0,0 | 25,0 / 0,0 | 30,4 / 31,2 / 0,0 | 29,8 / 29,5 / 29,5 / 0,0 | 24,9 / 0,0 | 24,8 / 0,0 |
| Stops ao corrigir, `took=` | 79,6 / 0,0 | 79,1 / 0,0 | 24,8 | 25,0 | 78,5 / 0,0 | 25,0 |

Revisar e corrigir uma vez somou 1.273 s e 444 mil tokens aos 877 s e 395 mil da Luna sozinha: o total ficou em quase 2,5 vezes o tempo e pouco mais de 2 vezes os tokens. O preço por token não foi comparado.

**O que resolveu.** Em A, a reposição de vidas virou um método de `Ship` com nome honesto (`restoreStartingLivesIfEmpty`, `refillLivesIfEmpty`). Em B, `columnOverShip` passou a chamar `withinShipWidth`. Os testes do comportamento plantado continuaram.

**O que impede.**

- **O Sol nunca devolveu 0 achados**, em 12 revisões. Na C1, pôs a Luna para criar dois métodos em `Ship.kf`; na C2, para trocar o literal `200` de um teste por `Rules.SHIP_BOTTOM_BOUND`.
- **O ciclo não converge.** Na C1, o Sol pediu "Use `Rules.HEADER_HEIGHT` and `Rules.SHIP_BOTTOM_BOUND` as the fixture positions". A Luna usou, e a segunda revisão reclamou que os testes "place the ship directly at `Rules.HEADER_HEIGHT` and `Rules.SHIP_BOTTOM_BOUND`, the same constants the queries subtract from". Na B1, criticou a delegação que ele mesmo tinha sugerido.
- **O Sol não conhece a tarefa.** Em B, mandou renomear `columnsToShip`, nome que o pedido exigia. A Luna recusou nas duas vezes: "renaming it would break the explicitly requested function name".

## Limites

- Seis execuções não são uma taxa, e os arquivos são minúsculos.
- "Nada de errado" no cenário C é o julgamento de quem o escreveu. O literal `200` da C2 é uma crítica defensável, e sem ela a conclusão muda para inconclusiva. O q1 da C1 (a regra caberia em `Ship`) é o mesmo que o Sol fez em A. A leitura final é do mantenedor.
- A Luna já tinha gravado a própria revisão, com 0 achados, quando recebeu a do Sol. Isso pode ter dificultado aceitar.
- Uma sessão retomada imita a devolução do Stop, mas não é uma: a mensagem chega como prompt do usuário, o que pode ter deixado a Luna mais obediente.
- Na B2, a Luna abriu `ShipContact.kf` na própria revisão e mesmo assim gravou 0 achados. Não ver o original não explica tudo.
