<a id="como-jogar"></a>

# How to play

[English](jogar.md) | [Português (Brasil) — pt-BR](jogar.pt_BR.md)

[Back to the project overview](../README.md) ·
[Game rules](regras-do-jogo.md) ·
[Build a local version](desenvolvimento.md#build-and-open-the-app) ·
[Site updates](ci-e-publicacao.md#site-updates)

<a id="começar-uma-partida"></a>

## Start a game

**[Play SiFuture](https://renanfranca.github.io/kof-sifuture/)**

1. The Kof opening and the story, with the credits, end by themselves. A click or tap anywhere on the page skips the opening, then passes one scene of the story at a time. **Pular história** (Skip story) goes straight to the menu, and so does Escape. Links stay links.
2. In the menu, click or tap **“Novo Jogo” (New Game)**. With a keyboard, release Enter and press it again while New Game is selected. Up/Down changes the selection; the ship marks the current option.
3. Choose a fighter: the first tap selects it and turns it around, a tap on the selected one takes off. The last fighter opens selected. The two differ only in looks.
4. Move the ship with the keyboard arrows or drag a finger anywhere on the screen. The control used in the menu already has keyboard focus for play.
5. To pause, press Enter or activate **Pausar** (Pause). Choose **Continuar** (Continue), then drag again or press a direction again to move.
6. When the session ends, the score counts up. A tap anywhere, or **Concluir contagem** (Finish count), goes to the end: the verdict lands and, when the ranking is available, the form and the list open on the same screen, with the row **Você ficaria aqui** (You would be here). Sending is optional. **Voltar ao menu** (Back to menu) returns.

When the ranking is available, a small ship ahead of yours on the top track is your rival: the next player above your score. The number above it is how many points are missing to pass it.

Normal shots fire automatically. To learn all controls first, open **Controles** (Controls) from the menu: two animations show the ship following the finger and the special being fired. **Voltar** (Back) returns with Controls selected; select New Game to begin. **Mais detalhes** (More details) starts closed, changes to **Menos detalhes** (Fewer details) when opened, and closes on the next entry. Opening details does not start the game.

The labels match the [in-game controls guide](../src/main/kof/sifuture/KeyboardLesson.kf#L9):

```kof
keyLesson(listOf("←", "↑", "↓", "→"), "Mover a nave na partida"),
keyLesson(listOf("↑", "↓"), "Escolher uma opção nos menus"),
keyLesson(listOf("Enter"), "Confirmar nos menus; pausar na partida"),
keyLesson(listOf("1"), "Usar o especial quando disponível")))
```

Enter confirms the action for the current screen. Releasing and pressing it
again separates the intent to open the menu from the next intent to start a
game.

<a id="créditos-e-menus"></a>

## Credits and menus

The story has eleven scenes and lasts about 63 seconds. The author's credits form in
the tenth; whoever skips the story before it does not see them. It plays once each
time the page is opened. You can wait for the animation or pass one scene with a tap anywhere on the page, **Próxima cena** (Next
scene), Enter, Space or the right arrow. **Pular história** (Skip story) and Escape go
to the menu. Holding a key passes only one scene; it does not start a game.
Returning from Controls, pause, or results does not replay the story.

Up/Down selects one option per press and stops at the ends of the list. Enter
activates the current selection. Click or tap an option's
name to activate it. Options have accessible names; the ship indicates the
selection and no rectangle follows the lines. Selection and confirmation are
available while the ship is still entering the menu.

<a id="teclado-e-foco"></a>

## Keyboard and focus

**Focus** is the control that receives keyboard input. On the opening screen,
press Tab or click a control to focus it. When starting or resuming from a
menu, focus lets the arrow keys and **1** work on the main button or on the
option that retains focus. The game area can also receive keyboard input by
clicking it or tabbing to it.

| Input | Action |
| --- | --- |
| Arrows during play | Move the ship. Directions on different axes form a diagonal. |
| Up/Down in menus | Select one option per press. |
| Enter in the game area, main button, or focus-retaining option | Performs the screen's main action once per press. Pauses during play. |
| Space | Activates the focused functional button. It does not confirm a focus-retaining option outside its original screen. |
| **1** in the game area, main button, or focus-retaining option | Attempts the special attack. |
| **1**, Enter, or Space on the Special button | Attempts the special attack. |
| Tab / Shift+Tab | Move through controls forward / backward. |

A neutral 1-pixel outline around the game indicates focus on the game area or
a focus-retaining option; external buttons have their own outline. A retained
option outside its original screen is given the accessible name **Teclado do
jogo** (Game keyboard); its name returns when the original screen returns.
Losing focus ends this retention and clears keyboard movement while preserving
a drag that is still in progress. Losing focus does not pause the game in
this slice.

The game must observe Enter being released on one of its controls before it
can confirm again. Click and Space on the main button continue to work while
Enter is held. Controls observe the keyboard only within their control tree,
meaning the game's controls and their internal elements; they do not capture
keys elsewhere on the page. WASD is not a game command.

<a id="toque-mouse-e-direções-combinadas"></a>

## Drag the ship with touch or mouse

Put a finger anywhere on the page area of the game, including the empty space
below the buttons, and drag. The ship moves the same distance as the finger,
in any direction, at up to 5 game pixels per step: after a fast drag it keeps
going until it reaches the finger's position. Lifting the finger stops it at
once. The hint **Arraste em qualquer lugar** (Drag anywhere), with a moving hand,
appears below the game when a match starts, or over its lower part when there
is no room, and leaves as soon as the ship moves, by drag or keyboard.

For example, dragging 40 page pixels to the right moves the ship 20 game
pixels, because the game is drawn at twice its size. On a phone the page is 352
pixels wide, so the game fills the screen. At an edge the ship
stops, and dragging back moves it immediately.

A mouse drags the ship in the same way while its button is held; leaving the
game area stops the ship. In menus, dragging does nothing: tap an option.

After losing a life with the finger still down, the ship returns still and
follows the finger again as soon as it moves. After a pause, a new touch is
required.

While a finger drags, it has priority over the keyboard. After lifting it, a
keyboard arrow that was already held does not take over by itself: release and
press it again. With arrows, the most recently pressed of two opposing
directions wins; releasing it restores the other one if it is still held.

One finger drags while another uses **Especial** (Special). Two fingers
dragging at the same time are not told apart; the ship still respects its
speed and the edges.

<a id="pausa-reinício-e-retorno"></a>

## Pause, restart, and return

| Pause option | Result |
| --- | --- |
| **Continuar** (Continue) | Keeps the game and all its counters; a new touch or new presses are required to move. |
| **Reiniciar** (Restart) | Starts over with the ship at its initial position, three lives, zero score, the beginning of the stage, the basic weapon, no charges, and inactive bosses. |
| **Menu principal** (Main Menu) | Ends the attempt and selects New Game in the menu. |

Pause freezes the simulation, including shots, meteors, items, and animations.
New Game after abandoning or finishing starts a clean attempt. Options and
Music remain planned for the audio cycle.

<a id="especial"></a>

## Special attack

The special attack fires three beams and consumes one charge. After reaching
the third weapon upgrade, further upgrade-item pickups store charges; the
[item collection rules](regras-do-jogo.md#collection-and-upgrades) explain
this progression.

The **Especial** (Special) button is a reactor with three tubes, one for each
beam, below the game on the right. Its frame is lit when it can be used. Firing
bursts the glass and the tubes refill until the last beam leaves. A dash below
the word stands for each charge, up to seven; from the eighth on the last one
is a “+”. Press it with
a mouse or touch, or press **1** while the game has focus. Enter and Space on
the button also attempt the shot. A second finger can use it while the first
one drags the ship.

Holding a key or button does not repeat the shot. A rejected attempt does
not remain pending: the button shakes; release and press again. The special attack is unavailable
without a charge, while another special is in progress, during pause, or when
the ship is not in its normal state.

Focus is retained so the game can observe a release: if the Special button is
focused and **1**, Enter, or Space remains held, it keeps receiving events.
This does not permit another shot: another attempt requires release and a new
press.

Releasing **1**, Enter, or Space on any game control clears the special
attack's lock. Releasing outside preserves it. The [regression record](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/special-key-release.md)
contains checks for focus, simultaneous keys, and key release.

<a id="recuperar-comandos-depois-de-sair-dos-controles"></a>

## Recover input after leaving the controls

The game remembers keys it observed as pressed. If a key is released outside
the controls, that memory can continue to block a new press.

| Situation | How to recover |
| --- | --- |
| Right was released outside; return by clicking the game area | The click rearms arrows only and does not move by itself. The next Right press can move immediately. |
| Right was released outside; return with Tab | Tab preserves the memory. Release Right inside the controls, then press again. |
| Enter was released outside; return by clicking the game area | The click preserves Enter's lock. Release Enter inside the controls, then press again. |
| An arrow was pressed on another control; return with Tab | Release the arrow inside the controls before pressing it again to move. |
| The finger was lifted while a keyboard arrow was held | Release and press the keyboard arrow again. |

These cases preserve the contract in the [delivered-slice specification](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/specifications/port-sifuture-to-kof.md#implemented-browser-slice-issue-3):

> A pointer press on the canvas overlay clears remembered arrow presses and effective keyboard movement without ending any held pad direction.

The pad in that specification was replaced by dragging. Pressing the game area
with a pointer clears remembered keyboard arrows. This clearing
applies to arrows; Enter's shared lock depends on its own release. The model
implements the clearing in [DirectionInput.rearmKeyboard](../src/main/kof/sifuture/game/DirectionInput.kf#L19):

```kof
releaseKeyboard(Ship ship) {
    if (!ship.drag.held) { ship.clearInput() }
}

rearmKeyboard(Ship ship) {
    keys.clear()
    releaseKeyboard(ship)
}
```

`keys` represents only the arrow keys. `ship.drag.held` prevents clearing the
keyboard from interrupting a drag that is still in progress.

<a id="android-e-limites-do-aceite"></a>

## Android acceptance limits

The smallest supported page is 360 × 640 pixels, held upright. At that size the
game (352 × 440), **Pausar** and **Especial** fit without scrolling,
including while the browser address bar is visible.

The game is played upright. With the phone sideways, every screen is covered by
"Vire o celular para jogar" (Turn the phone to play). Turning it during a match
pauses the match, which stays paused after turning back until **Continuar**. A
web page cannot lock rotation, so the notice depends on the page shape: less
than 500 pixels high and more than 1.5 times wider than high. A very short
browser window on a computer also shows it.

Automated journeys check dragging, release, cancellation, pause, a second
finger on Special, the drag that starts near the footer, and that holding a
finger starts no text selection. Touch in these journeys is simulated through
CDP, the browser automation interface.

Comfort, finger reach, and a miniboss fight on a physical Android device
still require manual acceptance. No APK has been produced yet;
[issue #15](https://github.com/renanfranca/kof-sifuture/issues/15) describes the blockers. Opening a narrow browser
window on a computer does not prove that the game was installed or run on
Android.

To reproduce automated checks, use the [development guide](desenvolvimento.md#check-the-browser).
The [publishing guide](ci-e-publicacao.md#published-revision-evidence) explains
how to associate the public experience with the delivered revision.
