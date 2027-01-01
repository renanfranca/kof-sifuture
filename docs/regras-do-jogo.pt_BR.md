# Regras do jogo

[English](regras-do-jogo.md) | [Português (Brasil) — pt-BR](regras-do-jogo.pt_BR.md)

[Voltar à apresentação do projeto](../README.pt_BR.md) ·
[Como jogar](jogar.pt_BR.md) ·
[Desenvolvimento e verificação](desenvolvimento.pt_BR.md)

Este guia explica o comportamento entregue e as diferenças aprovadas em
relação ao original. A [especificação do port](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/specifications/port-sifuture-to-kof.md)
conserva os requisitos da v1 e os ciclos ainda pendentes.

## Mundo lógico e passo

O **mundo lógico** é o espaço de coordenadas em que o jogo calcula posições e
colisões: 176 × 220 unidades. Um **passo** é uma atualização da simulação,
programada a cada 30 ms. O tamanho da janela não redefine esse mundo.
A nave avança cinco unidades por passo em cada eixo ativo, com limite
superior `y = 30`; os limites direito e inferior consideram seu tamanho.

Em [Rules.kf](../src/main/kof/sifuture/game/Rules.kf#L4):

```kof
static final Int STEP_MS = 30
static final Int WORLD_WIDTH = 176
static final Int WORLD_HEIGHT = 220
```

Esses valores separam tempo e espaço: mover uma vez aplica a velocidade de
cinco unidades; esperar um segundo não é uma instrução direta de movimento.
O limite superior e a velocidade são nomeados por `HEADER_HEIGHT` e
`SHIP_SPEED` no mesmo arquivo. O relógio chama a atualização e depois o desenho, conforme o
[guia de desenvolvimento](desenvolvimento.pt_BR.md#modelo-desenho-e-controles).
Redesenhar apenas consulta o estado e não acelera animações. Pausar congela
os contadores, incluindo fundo, itens, tiros e efeitos.

## Fase

A **fase** é o percurso da tentativa, representado por um marcador que vai
da posição 5 à 176. O primeiro encontro prolongado entra em 88 e avança o
marcador para 89; o último entra em 146 e avança o marcador para 147.
Combate e explosão desses
inimigos suspendem o avanço da trilha. Fora deles, a miniatura avança uma
posição a cada dez passos. A duração total depende do combate.

A posição é derivada em [Game.stagePosition](../src/main/kof/sifuture/game/Game.kf#L122):

```kof
stagePosition(): Int {
    Int width = Rules.WORLD_WIDTH
    return math.min(5 + stageSteps / 10, width)
}
```

`steps` conta atualizações da partida; `stageSteps` conta o avanço da trilha e
o incremento histórico da entrada. Durante combate e explosão, apenas o
primeiro continua. Calcular a posição evita guardar outra cópia que teria de
ser sincronizada. O [training de estado duplicado](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/anti-patterns/duplicate-state.md#L73)
orienta:

> If a value can be derived from another, derive it (method or function).

Após o término do último encontro, faltam 290 passos para o encerramento. A pausa
congela todos esses relógios.

## Pontuação e vidas

A **pontuação**, chamada `score` no código, acumula os prêmios da tentativa.
**Vidas** são as oportunidades restantes: a nave começa com três, e uma vida
é retirada ao terminar sua explosão. O estado **normal** da nave permite
colisões; durante o reinício ela pisca e fica invulnerável.

Uma colisão da nave com obstáculos concede cinco pontos uma única vez no passo,
mesmo quando vários estão sobrepostos. Cada obstáculo sobreposto inicia sua
animação. A explosão da nave dura dez quadros de três passos; o reinício tem
15 alternâncias de três passos.

A ordem da atualização considera o estado antes e depois de avançar a nave:
o estado anterior decide a tentativa de disparo; o estado depois decide as
colisões. No 45º passo de reinício a nave já pode colidir, mas só volta a
tentar o tiro normal no passo seguinte. Veja [advancePlay](../src/main/kof/sifuture/game/Match.kf#L44):

```kof
var normalBefore = g.ship.phase == ShipPhase.Normal
var livesBefore = g.ship.lives
g.ship.advance()
if (g.ship.lives < livesBefore) { payForDeath(g) }
```

Mais adiante, na [mesma atualização](../src/main/kof/sifuture/game/Match.kf#L56):

```kof
if (normalBefore) { g.weapons.attemptFire(g.ship) }
```

`normalBefore` conserva a condição que valia no início do passo. A transição
para normal dentro de `ship.advance()` não altera retroativamente essa condição.

## Coleta e evolução

**Coleta** é o contato de uma nave normal com um item disponível. Há sempre
um cristal de **evolução**, que melhora o armamento, e um coração alado, que
acrescenta uma vida. O cristal concede dez pontos. O coração concede
cinquenta enquanto não há chefe na tela e nenhum durante a luta, então
demorar na luta nunca compensa. Cada coleta conta uma única vez e relança o
item; o efeito é só desenho.
O piscar inicial e a explosão não permitem coleta. Vidas podem ultrapassar três.

| Coletas de evolução | Armamento |
| --- | --- |
| Nenhuma | Laser básico, um ativo por vez. |
| Primeira | Laser animado; um lançamento por tentativa e até três em circulação. |
| Segunda | Acrescenta o blaster no gatilho de seis ciclos do laser. |
| Terceira | Mantém o laser e aumenta a frequência do blaster. |
| Seguintes | Guardam cargas de especial, mantendo a terceira evolução. |

A regra está em [Encounters.kf](../src/main/kof/sifuture/game/Encounters.kf#L15):

```kof
if (item.collect(g.ship)) {
    points = points + pointsFor(item, g)
    var levelBefore = g.weapons.level
    applyItem(item, g.ship, g.weapons)
    noticeItem(g, item, levelBefore)
}
```

`collect` retorna verdadeiro somente na primeira coleta. Assim, o prêmio e o
benefício são concedidos juntos uma vez. `ship.lives + 1` não limita a vida a
três; os percursos registrados observaram a passagem de 3 para 4 em JVM, JS
e Chrome, conforme [background-items-weapons.md](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/background-items-weapons.md).

Essa escrita altera um campo de uma classe mutável. O [training de classes](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/language/classes.md#L11)
orienta:

> For **mutable state**, use fields + `constructor(...)`

O [Learn Kof, Classes and Objects](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/learn/07-classes-and-objects.md#L65)
ensina:

> To **mutate**, use explicit public fields:

Aqui, `ship.lives` é o dado que muda. O guia de desenvolvimento explica como
as [classes do modelo](desenvolvimento.pt_BR.md#classes-e-estados-em-kof) expressam
essa intenção sem duplicar estado.

## Armas e perda de evolução

O laser tenta disparar a cada 13 passos normais. O blaster suporta dois
impactos; cada um dos três feixes do especial suporta dez. Na segunda
evolução, o blaster usa o gatilho histórico de seis tentativas de laser;
na terceira, sua frequência aumenta. `Weapons` concentra nível, cargas,
cadência e projéteis.

Na morte, perde-se uma carga guardada ou, sem carga, um nível de tiro, até o
básico. Em [Weapons.loseOnDeath](../src/main/kof/sifuture/game/Weapons.kf#L37):

```kof
loseOnDeath() {
    if (charges > 0) { charges = charges - 1 }
    else if (level > 0) { level = level - 1 }
}
```

Os ramos são exclusivos: ter carga preserva o nível naquele evento. Os
projéteis já lançados continuam seus movimentos e efeitos. Com zero vidas,
a nave deixa de criar disparos durante o encerramento; lasers, blaster e especial
existentes terminam normalmente. Concluir a fase com vidas mantém os disparos
visuais. O [guia de jogo](jogar.pt_BR.md#especial) concentra os comandos e a
disponibilidade do especial.

## Meteoros

Há seis meteoros horizontais, com índices preservados, e dois verticais que
entram quando a posição da fase ultrapassa 30. Os verticais descem uma unidade
por passo e mostram três quadros de impacto, um passo por quadro. O par
relança quando ambos ficam inativos e ambos os chefes estão inativos. Os que
já foram lançados terminam o percurso durante o combate.

As colisões conservam a ordem nave → laser → blaster → especial, com prêmio
único por meteoro. O impacto do laser dura um passo; a luz
dele e o coração de estrela do meteoro duram mais e nunca machucam. Meteoros
horizontais atingidos continuam avançando uma unidade por passo
durante três quadros de dois passos. Consulte a ordem em
[resolveContacts](../src/main/kof/sifuture/game/Match.kf#L96) e os percursos
[browser-meteor.ts](../test/journeys/browser-meteor.ts) e
[browser-stage.ts](../test/journeys/browser-stage.ts).

Os verticais reiniciam entre −153 e 0 na criação ou após impacto; depois de
sair pelo fundo, usam a faixa histórica de −171 até 0, mantendo a espera pelo
par. O meteoro que saiu continua caindo abaixo do campo, em
[FallenMeteors.kf](../src/main/kof/sifuture/game/FallenMeteors.kf): um tiro ou o
especial ainda o quebra com o mesmo prêmio, e ele já não alcança a nave. As regressões estão em [ship-meteor-reset.md](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/ship-meteor-reset.md).

## Subchefe

O **subchefe** é o inimigo do primeiro encontro prolongado. Tem resistência 30, deslocamento de uma unidade por eixo e três
tiros próprios, com tentativa a cada 12 passos normais. Laser retira uma
unidade; blaster aplica sua resistência restante. O especial conserva os
marcadores históricos de seis passos, incluindo reaplicação quando outro
feixe inicia contato. Contato corporal explode uma nave normal; durante o
reinício invulnerável, não altera nenhuma das duas entidades, exceção explícita
ao original.

`lifeTime` é um contador de duração usado para escolher o prêmio; no subchefe
avança a cada 36 passos normais e não representa segundos. O golpe fatal dá
600, 300 ou 150 pontos para `lifeTime` ≤30, ≤60 ou >60. Os dez quadros de
explosão duram três passos cada. Os itens recorrentes não são duplicados nem
reposicionados pelo prêmio.

[Subchief.reward](../src/main/kof/sifuture/game/Subchief.kf#L60) expressa as faixas:

```kof
reward(): Int {
    if (lifeTime <= 30) { return 600 }
    if (lifeTime <= 60) { return 300 }
    return 150
}
```

O primeiro limite que aceita o contador determina o prêmio. Portanto, 30 dá
600 e 31 passa à faixa de 300. [browser-subchief.ts](../test/journeys/browser-subchief.ts)
verifica encontro, tiros, especial, explosão, pausa, retomada e nova partida
com modelo, desenho e controles reais em 360/1200 pixels.

## Boss final

O **boss final** é o chefe do último encontro. Tem resistência 100 e cinco níveis de ataques, com intervalos normais
de 13/31/31/24/24 passos. Contatos não fatais de armas evoluem o ataque abaixo
de 80/70/45/20; os limites exatos não evoluem. Contato corporal não evolui o
armamento e exige o estado normal do boss. O especial inimigo prepara seis
quadros de três passos e só se move e colide no quadro 6. Fúria usa `bos1.png`;
frenesi alterna `bos.png`, `bos1.png` e `bos2.png` a cada quatro passos. Os tiros
saem de trás do corpo dele e a lança do especial sai de um portal; os dois são só
desenho e não mudam nenhuma colisão.

O prêmio é 1650/1100/550/275 para `lifeTime` ≤30/≤60/≤120/>120. O golpe fatal
preserva o movimento, interrompe disparos e o incremento desse relógio e
inicia a explosão: quadro 0 por um passo, demais por três, término no passo 28.
Meteoros absorvidos não causam dano nem pontos. Reinício invulnerável não
causa contato corporal, exceção aprovada ao original.

[Boss.reward](../src/main/kof/sifuture/game/Boss.kf#L73) define esses prêmios:

```kof
reward(): Int {
    if (lifeTime <= 30) { return 1650 }
    if (lifeTime <= 60) { return 1100 }
    if (lifeTime <= 120) { return 550 }
    return 275
}
```

Os limites escolhem a recompensa uma vez no golpe fatal;
[browser-boss.ts](../test/journeys/browser-boss.ts) verifica entrada, fases, tiros,
contatos, indicadores, explosão, pausa, redesenhos, encerramento e repetição com
a mesma semente em 360/1200 pixels.

## HUD

**HUD** é o conjunto de indicadores sobre a cena: a trilha da fase, com o caça
como marcador; a pontuação à esquerda; e as vidas à direita. O marcador mostra o
estrago, como em 2006: fogo no motor com três vidas ou mais, motor falhando com
duas, asas quebradas com fumaça e faíscas na última. Os pontos viajam até o
placar como luzes e contam quando chegam, em
[ScoreBoard.kf](../src/main/kof/sifuture/game/ScoreBoard.kf); um chefe solta uma
chuva de luzes douradas e o coração manda uma verde. Cada vida perdida tira
cinquenta pontos, nunca abaixo de zero: os números ficam vermelhos, tremem,
descem e soltam pedaços. Os ícones do subchefe e do
boss aparecem na trilha só depois de cada um ser vencido, para o encontro
continuar surpresa. O mundo continua 176 × 220 e a nave conserva o limite
`y = 30`. A [cena do HUD](../src/main/kof/sifuture/HudScene.kf) consulta o modelo.

### O rival de pontos

Quando o ranking está disponível, o topo mostra um **rival**: a próxima linha da
lista do ranking acima da pontuação que está na tela, em
[Rivalry.kf](../src/main/kof/sifuture/game/Rivalry.kf). A disputa é por pontos,
não por quem chega primeiro. O jogo pede a lista quando a pessoa entra no
hangar; sem lista, não há rival.

- A nave do rival voa à frente na trilha, mais perto conforme os pontos chegam.
  O número acima dela é quantos pontos faltam para passar.
- Empate não passa: com um rival em 400, o lugar vem com 401.
- O rival fica acinzentado e ganha a própria cor, pulsando, com 50 pontos ou
  menos.
- Ao passar, o lugar conquistado aparece por 66 passos (cerca de 2 s) e o
  próximo rival entra voando. Vários passados de uma vez dão uma mensagem só.
  Passar o último mostra o primeiro lugar uma vez e deixa a trilha limpa.
- Perder pontos numa morte pode devolver o lugar: o rival vencido volta.
- Da posição 128 da fase em diante não há espaço à frente, então a nave vai para
  o lado do nome, com os pontos que faltam.
- Nomes comuns iguais podem ser pessoas diferentes, então todos contam. Um
  perfil com `@` repetido conta só com a melhor pontuação.

## Resultado

O **resultado** encerra a tentativa quando a fase termina ou a última vida
é perdida. A pontuação definitiva é preservada; a contagem exibida começa
em zero. Cada passo acrescenta cinco pontos, limitado ao total exato.
A avaliação aparece apenas ao terminar:

| Pontuação | Índice da avaliação | Frase |
| --- | --- | --- |
| Menor que 1700 | 0 | Deu ruim! |
| 1700 a 2499 | 1 | Dá para melhorar! |
| 2500 a 3799 | 2 | Mandou bem! |
| 3800 ou mais | 3 | Não acredito! |

Em [verdictOf](../src/main/kof/sifuture/game/Verdict.kf#L11):

```kof
Int verdictOf(Int score) {
    if (score < Rules.RESULT_GOOD) { return 0 }
    if (score < Rules.RESULT_GREAT) { return 1 }
    if (score < Rules.RESULT_BEST) { return 2 }
    return 3
}
```

Como os limites são estritos, exatamente 1700 pertence à segunda faixa e
exatamente 2500 à terceira. Isso corrige os casos históricos sem mensagem
nessas fronteiras. Pontuação zero já começa com a contagem concluída.
Os [dois comandos do resultado](jogar.pt_BR.md#começar-uma-partida) permitem concluir
a contagem e depois retornar ao menu, sem confirmação dupla por Enter mantido.

Durante o resultado, fundo, meteoros, itens, chefes, tiros automáticos visuais
e efeitos continuam. Colisões, coleta e comandos da nave ficam encerrados;
vidas, nível, cargas e posição da fase permanecem estáveis. A explosão
pendente termina sem nova perda de vida e fica oculta, sem tentar desenhar
o quadro de índice 10. Quando a contagem termina, a cena
escurece em seis passos, a frase cai com seu emoticon e o ranking abre embaixo.

Com uma pontuação que pode ser enviada (1 a 999999), a lista mostra a linha
**Você ficaria aqui** no lugar que a pontuação ocuparia, abaixo de uma igual.
A lista tem dez linhas, então uma pontuação abaixo das dez não mostra essa
linha. O lugar é só uma prévia: outra pontuação pode chegar antes da sua.

## Diferenças aprovadas e correções históricas

Além dos controles modernos e das fronteiras de pontuação, a
[especificação](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/specifications/port-sifuture-to-kof.md#historical-gameplay)
aprova a propulsão somente enquanto a direção horizontal efetiva é direita.
Soltar restaura o fogo parado do motor no próximo passo, inclusive com movimento
vertical. Pausa, resultado e perda de foco limpam comandos e também o restauram.
O histórico conservava o quadro de propulsão depois da soltura.

O caça colide pelo casco, 33 × 12 unidades dentro de um desenho de 38 × 16, em
vez dos 50 × 20 de 2006 ([Ship.kf](../src/main/kof/sifuture/game/Ship.kf)). Ele
passa entre os meteoros com mais facilidade, então a partida ficou um pouco mais
fácil do que a das pontuações enviadas antes de dezembro de 2026.

As exceções de contato corporal durante reinício invulnerável estão nos
ciclos aprovados de subchefe e boss. Arrastar a nave substitui as setas
originais da tela. A nave é desenhada na posição fracionada do dedo, enquanto
contatos e tiros usam a posição inteira mais próxima.

Os três grupos do especial usam `e0`–`e2`, `e3`–`e5` e `e6`–`e8`,
respectivamente laranja, azul claro e azul escuro. O histórico
[AirShipEspecialShoot.java](https://github.com/renanfranca/sifuture/blob/6f59817aef0f8aaf56bf7d8854d20c26e84bfc4f/src/AirShipEspecialShoot.java)
tentava carregar `especial0`–`especial8` e usava índices 3–8 em vetores de
três posições para as cores azuis. A cena Kof usa os arquivos existentes
agrupados por cor. Todos os desenhos são novos: o
[guia de desenvolvimento](desenvolvimento.pt_BR.md#arte-e-efeitos) explica como
são feitos e o [NOTICE](../NOTICE) informa a licença.

## Fontes e limites das provas

Os trechos Kof acima são excertos do código existente. Sua execução pertence
às revisões registradas, não a exemplos novos apresentados como executados.
[As suítes de src/test/kof](../src/test/kof/sifuture/game/) exercitam as regras
em JVM e JS. Os scripts de navegador usam os mesmos componentes reais e
posições determinísticas para observar os pixels, o tempo e as interações.
O [guia de desenvolvimento](desenvolvimento.pt_BR.md#o-que-as-verificações-demonstram)
relaciona comandos, revisões e ambientes.

As regras históricas foram consultadas em
[AirShip.java](https://github.com/renanfranca/sifuture/blob/6f59817aef0f8aaf56bf7d8854d20c26e84bfc4f/src/AirShip.java),
[AirShipAllShoots.java](https://github.com/renanfranca/sifuture/blob/6f59817aef0f8aaf56bf7d8854d20c26e84bfc4f/src/AirShipAllShoots.java),
[Meteor.java](https://github.com/renanfranca/sifuture/blob/6f59817aef0f8aaf56bf7d8854d20c26e84bfc4f/src/Meteor.java),
[MeteorArray.java](https://github.com/renanfranca/sifuture/blob/6f59817aef0f8aaf56bf7d8854d20c26e84bfc4f/src/MeteorArray.java)
e [GameCanvas.java](https://github.com/renanfranca/sifuture/blob/6f59817aef0f8aaf56bf7d8854d20c26e84bfc4f/src/GameCanvas.java).
O [vídeo histórico](https://youtu.be/1xMKYEy7Jqw?si=oF48Zq7EeNTLTb3J) governa
a comparação visual ainda pendente. Testes determinísticos não a substituem,
nem demonstram execução gráfica em JVM/Native ou aceite em Android físico.
