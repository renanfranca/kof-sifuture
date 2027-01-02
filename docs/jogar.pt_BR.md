# Como jogar

[English](jogar.md) | [Português (Brasil) — pt-BR](jogar.pt_BR.md)

[Voltar à apresentação do projeto](../README.pt_BR.md) ·
[Regras do jogo](regras-do-jogo.pt_BR.md) ·
[Compilar uma versão local](desenvolvimento.pt_BR.md#compilar-e-abrir-a-aplicação) ·
[Atualização do site](ci-e-publicacao.pt_BR.md#atualização-do-site)

## Começar uma partida

**[Jogar SiFuture](https://renanfranca.github.io/kof-sifuture/)**

1. A abertura do Kof e a história, com os créditos, terminam sozinhas. Um clique ou
   toque em qualquer lugar da página pula a abertura e depois passa uma cena da
   história por vez. **Pular história** vai direto para o menu, e Escape também.
   Os links continuam links.
2. No menu, clique ou toque em **Novo Jogo**. Pelo teclado, solte Enter e
   pressione novamente, com Novo Jogo selecionado.
   Cima/Baixo mudam a seleção; a nave indica a opção atual.
3. Escolha o caça: o primeiro toque seleciona e o faz girar, um toque no
   selecionado decola. O último caça já abre selecionado. Os dois mudam só no
   visual.
4. Mova a nave com as setas do teclado ou arraste o dedo em qualquer lugar da
   tela. O controle usado no menu já recebe seu teclado para jogar.
5. Para pausar, pressione Enter ou ative **Pausar**. Escolha **Continuar** e
   arraste de novo ou pressione uma direção para voltar a mover.
6. Ao terminar, os pontos são contados. Um toque em qualquer lugar, ou
   **Concluir contagem**, vai direto ao fim: a frase cai na tela e, quando o
   ranking está disponível, o formulário e a lista abrem na mesma tela, com a
   linha **Você ficaria aqui**. Enviar é opcional. **Voltar ao menu** retorna.

Quando o ranking está disponível, a navezinha à frente da sua na trilha do topo é
o seu rival: o próximo jogador acima da sua pontuação. O número acima dela é
quantos pontos faltam para passar.

Os tiros normais são automáticos. Para conhecer todos os comandos antes de
jogar, abra **Controles** no menu: duas animações mostram a nave seguindo o
dedo e o disparo do especial. **Voltar** retorna com Controles selecionado;
selecione Novo Jogo para iniciar. **Mais detalhes** começa fechado, passa a
**Menos detalhes** quando aberto e fecha novamente na próxima entrada.
Abrir detalhes não inicia a partida.

Esse percurso corresponde aos rótulos do [guia dentro do jogo](../src/main/kof/sifuture/KeyboardLesson.kf#L9):

```kof
keyLesson(listOf("←", "↑", "↓", "→"), "Mover a nave na partida"),
keyLesson(listOf("↑", "↓"), "Escolher uma opção nos menus"),
keyLesson(listOf("Enter"), "Confirmar nos menus; pausar na partida"),
keyLesson(listOf("1"), "Usar o especial quando disponível")))
```

Enter confirma a ação da tela atual. Soltar e pressionar novamente distingue
a intenção de abrir o menu da intenção seguinte de iniciar a partida.

## Créditos e menus

A história tem onze cenas e dura cerca de 63 segundos. Os créditos do autor se
formam na décima; quem pula a história antes dela não os vê. Ela aparece uma vez
cada vez que a página é aberta. É possível esperar a animação ou passar uma cena com um toque em qualquer lugar da página,
**Próxima cena**, Enter, Espaço ou a seta direita. **Pular história** e Escape vão
para o menu. Segurar uma tecla passa apenas uma cena, sem iniciar uma partida.
Voltar de Controles, da pausa ou do resultado não repete a história.

Cima/Baixo selecionam uma opção por pressão, sem ultrapassar as extremidades.
Enter executa a seleção atual. Clique ou toque
diretamente no nome de uma opção para executá-la. As opções têm nomes
acessíveis; a nave indica a seleção e nenhum retângulo acompanha as linhas.
Já é possível selecionar ou confirmar durante a entrada animada da nave.

## Teclado e foco

**Foco** é o controle que recebe o teclado. Na abertura, adquira foco com Tab
ou clique em um controle. Ao iniciar ou retomar pelo menu, o foco permite
usar setas e **1** no botão principal ou na opção que o conserva. A área do
jogo também pode receber o teclado por clique ou Tab.

| Entrada | Ação |
| --- | --- |
| Setas na partida | Movem a nave. Duas direções de eixos diferentes formam uma diagonal. |
| Cima/Baixo nos menus | Selecionam uma opção por pressão. |
| Enter na área, no botão principal ou na opção que conserva foco | Executa a ação principal da tela uma vez por pressão. Na partida, pausa. |
| Espaço | Ativa o botão funcional focado. Em uma opção conservada fora da tela original, não confirma. |
| **1** na área, no botão principal ou na opção que conserva foco | Tenta usar o especial. |
| **1**, Enter ou Espaço no botão Especial | Tenta usar o especial. |
| Tab / Shift+Tab | Percorrem os controles em ordem / ordem inversa. |

Um contorno neutro de 1 pixel no perímetro do jogo indica foco na área ou numa
opção conservada; botões externos têm contorno próprio. A opção conservada
fora da sua tela original recebe o nome acessível **Teclado do jogo**; seu
nome volta ao retornar à tela original. Perder foco encerra essa retenção e
limpa o movimento do teclado, preservando um arrasto que ainda esteja em
andamento. A perda de foco não pausa automaticamente neste recorte.

Enter precisa ter sua soltura observada em algum controle do jogo antes de
confirmar novamente. Clique e Espaço no botão principal continuam funcionando
mesmo com Enter pressionado. Os controles observam o teclado dentro da sua
árvore: isso significa o conjunto de controles do jogo e seus elementos
internos, sem captura de teclas no restante da página. WASD não é um comando.

<a id="toque-mouse-e-direções-combinadas"></a>

## Arrastar a nave com toque ou mouse

Coloque o dedo em qualquer lugar da área do jogo, inclusive no espaço vazio
abaixo dos botões, e arraste. A nave anda a mesma distância do dedo, em
qualquer direção, até 5 pixels do jogo por passo: depois de um arrasto rápido,
ela continua até alcançar a posição do dedo. Tirar o dedo para a nave na hora.
A dica **Arraste em qualquer lugar**, com uma mão em movimento, aparece embaixo
do jogo no início de cada partida, ou sobre a parte de baixo dele quando não há
espaço, e some assim que a nave se move, por arrasto ou teclado.

Por exemplo, arrastar 40 pixels da página para a direita move a nave 20 pixels
do jogo, porque o jogo é desenhado com o dobro do tamanho. No celular a página
tem 352 pixels de largura, então o jogo ocupa a tela toda. Na borda a nave
para, e arrastar de volta a move imediatamente.

O mouse arrasta a nave do mesmo modo enquanto o botão está pressionado; sair
da área do jogo para a nave. Nos menus, arrastar não faz nada: toque na opção.

Depois de perder uma vida com o dedo na tela, a nave volta parada e segue o
dedo de novo assim que ele se mexe. Depois da pausa, é preciso um novo toque.

Enquanto o dedo arrasta, ele tem prioridade sobre o teclado. Depois de
tirá-lo, uma seta do teclado que já estava mantida não assume o movimento
sozinha: solte e pressione novamente. Entre setas opostas, vence a última
pressionada; soltá-la retoma a outra que ainda estiver mantida.

Um dedo arrasta enquanto outro usa **Especial**. Dois dedos arrastando ao
mesmo tempo não são diferenciados; a nave ainda respeita a velocidade e as
bordas.

## Pausa, reinício e retorno

| Opção na pausa | Resultado |
| --- | --- |
| **Continuar** | Mantém a partida e todos os seus contadores; requer um novo toque ou novas pressões para mover. |
| **Reiniciar** | Recomeça com nave na posição inicial, três vidas, pontuação zero, início da fase, arma básica, zero cargas e chefes inativos. |
| **Menu principal** | Encerra a tentativa e seleciona Novo Jogo no menu. |

A pausa congela a simulação, incluindo tiros, meteoros, itens e animações.
Novo Jogo, depois de abandonar ou terminar, começa uma tentativa limpa.
Opções e Música seguem previstas para o ciclo de áudio.

## Especial

O especial lança três feixes e consome uma carga. Depois de atingir a terceira
evolução do armamento, novas coletas do item de evolução guardam cargas;
as [regras de coleta](regras-do-jogo.pt_BR.md#coleta-e-evolução) explicam essa progressão.

O botão **Especial** é um reator com três tubos, um para cada feixe, embaixo do
jogo, à direita. A moldura acende quando ele pode ser usado. O disparo estoura o
vidro e os tubos enchem de novo até o último feixe sair. Cada traço embaixo da
palavra é uma carga, até sete; da oitava em diante, o último vira “+”. Pressione-o
por mouse ou toque, ou use **1** com foco no jogo. Enter e Espaço no botão
também tentam o disparo. Um segundo dedo pode usá-lo enquanto o primeiro
arrasta a nave.

Segurar uma tecla ou o botão não repete o disparo. Uma tentativa recusada não
fica pendente: o botão treme; solte e pressione novamente. O especial fica indisponível sem
carga, durante outro especial, na pausa ou quando a nave não está normal.

Existe uma retenção de foco para observar a soltura: se o botão Especial está
focado e **1**, Enter ou Espaço continuam mantidos, ele continua recebendo
eventos. Isso não autoriza outro disparo: outra tentativa exige soltar e
pressionar.

Soltar **1**, Enter ou Espaço em qualquer controle do jogo libera o bloqueio
do especial. Soltar fora conserva-o. O [registro dessa regressão](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/special-key-release.md)
conserva as verificações de foco, teclas simultâneas e solturas.

## Recuperar comandos depois de sair dos controles

O jogo lembra as teclas que observou pressionadas. Se a soltura acontecer
fora dos controles, essa memória pode continuar bloqueando uma nova pressão.

| Situação | Como recuperar |
| --- | --- |
| Direita foi solta fora; retorno por clique na área | O clique rearma apenas as setas e não move por si só. A primeira nova pressão de Direita pode mover imediatamente. |
| Direita foi solta fora; retorno por Tab | Tab conserva a memória. Solte Direita dentro dos controles e pressione novamente. |
| Enter foi solto fora; retorno por clique na área | O clique conserva o bloqueio de Enter. Solte Enter dentro dos controles e pressione novamente. |
| Uma seta foi pressionada em outro controle; retorno por Tab | Solte a seta dentro dos controles antes da próxima pressão para mover. |
| O dedo saiu da tela enquanto uma seta do teclado estava mantida | Solte e pressione novamente a seta do teclado. |

Esses casos preservam o contrato da [especificação do recorte entregue](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/specifications/port-sifuture-to-kof.md#implemented-browser-slice-issue-3):

> A pointer press on the canvas overlay clears remembered arrow presses and effective keyboard movement without ending any held pad direction.

O direcional dessa especificação foi substituído pelo arrasto. Pressionar a
área do jogo com o ponteiro limpa a memória das setas do teclado. A limpeza
vale para as setas; a trava compartilhada de Enter depende da sua própria soltura.
O modelo implementa a limpeza em [DirectionInput.rearmKeyboard](../src/main/kof/sifuture/game/DirectionInput.kf#L19):

```kof
releaseKeyboard(Ship ship) {
    if (!ship.drag.held) { ship.clearInput() }
}

rearmKeyboard(Ship ship) {
    keys.clear()
    releaseKeyboard(ship)
}
```

`keys` representa somente as setas. `ship.drag.held` impede que limpar o
teclado interrompa um arrasto ainda em andamento.

## Android e limites do aceite

A menor página suportada tem 360 × 640 pixels, com o aparelho em pé. Nesse
tamanho, o jogo (352 × 440), **Pausar** e **Especial** cabem sem rolagem,
inclusive com a barra de endereço do navegador visível.

O jogo é jogado em pé. Com o aparelho deitado, "Vire o celular para jogar" cobre
todas as telas. Virar durante a partida a pausa, e ela continua pausada depois
de desvirar, até **Continuar**. Uma página web não consegue travar a rotação;
por isso, o aviso depende da forma da página: menos de 500 pixels de altura e
largura maior que 1,5 vez a altura. Uma janela muito baixa no computador também
o mostra.

Os percursos automatizados verificam arrasto, soltura, cancelamento, pausa, um
segundo dedo no Especial, o arrasto que começa perto do rodapé e que segurar o
dedo não inicia seleção de texto. Nesses percursos, o toque é simulado por CDP,
a interface de automação do navegador.

Conforto, alcance dos dedos e combate com subchefe em um Android físico ainda
exigem aceite manual. Nenhum APK foi gerado até agora; a
[issue #15](https://github.com/renanfranca/kof-sifuture/issues/15) descreve os bloqueios. Abrir uma largura pequena no Chrome
do computador não prova que o jogo foi instalado ou executado em Android.

Para reproduzir as verificações automatizadas, use o [guia de desenvolvimento](desenvolvimento.pt_BR.md#verificar-o-navegador).
O [guia de publicação](ci-e-publicacao.pt_BR.md#evidência-da-revisão-publicada) explica
como associar a experiência pública à revisão entregue.
