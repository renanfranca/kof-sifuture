<a id="sifuture-em-kof-créditos-navegação-e-combate"></a>

# SiFuture em Kof

[English](README.md) | [Português (Brasil) — pt-BR](README.pt_BR.md)

## A história

> Usando a inteligência artificial como desculpa, todos os recursos do planeta
> Terra foram consumidos para alimentar a ganância e o lucro excessivo.
>
> E não parou na Terra: os planetas próximos também foram explorados, o que
> acabou causando um desequilíbrio na galáxia. Estamos em completo caos.
>
> E o pior: as máquinas usadas para explorar os recursos minerais foram
> programadas, sem querer, para tentar extrair energia dos seres vivos. E
> aconteceu assim, tudo sem querer.
>
> **Sobreviva.**

O jogo conta essa história em onze cenas, antes do menu. Os créditos do autor se
formam na décima, com a energia das máquinas que o caça destrói.

## Por que trazer o SiFuture para Kof

Comecei a desenvolver o SiFuture no segundo semestre de 2006, quando estava
no quarto período do bacharelado em Ciência da Computação. No curso, havia
aprendido Portugol e estava começando a estudar Turbo Pascal. Para criar meu
jogo de nave em Java ME (J2ME), aprendi Java diretamente pela documentação
oficial da Sun. Ela foi minha única fonte para aprender a linguagem e
construir o jogo.

Foi nessa documentação que conheci a promessa **“write once, run anywhere”**:
escreva uma vez e rode em qualquer lugar. Como iniciante, imaginei que o jogo
também funcionaria em outros ambientes. Quando o terminei, em **1º de agosto
de 2007**, veio a decepção: ele rodava no celular, mas eu precisava de um
emulador no computador. Meu jogo não rodava diretamente no desktop nem na web.

A motivação está preservada no [README do projeto original, na revisão
`6f59817`](https://github.com/renanfranca/sifuture/blob/6f59817aef0f8aaf56bf7d8854d20c26e84bfc4f/README.md#L17):

> That documentation was where I discovered Java's slogan: "Write once, run anywhere".

Agora quero retomar aquela expectativa usando Kof: ampliar os ambientes em
que o SiFuture pode ser jogado, preservando suas regras e sua apresentação
reconhecível. A versão de navegador já permite jogar. Portabilidade continua
sendo um objetivo que precisa ser demonstrado em cada ambiente.

<a id="percurso-no-navegador"></a>

## Jogue no navegador

**[Jogar SiFuture](https://renanfranca.github.io/kof-sifuture/)**

Toque em qualquer lugar para pular a abertura e passar as cenas da história, ou
toque em **Pular história**. Depois escolha **Novo Jogo** e o caça: o primeiro toque seleciona, o segundo decola. Pelo teclado, use
Enter para confirmar e Escape para pular a história. Mova a nave com as setas ou arraste o
dedo em qualquer lugar da tela. A opção **Controles** no menu explica teclado, toque e especial;
o [guia de jogo](docs/jogar.pt_BR.md) acompanha o percurso completo.

Após cada merge em `main`, o workflow publica automaticamente a nova versão
neste mesmo endereço quando os testes, o build e a publicação terminam com
sucesso. **A URL permanece a mesma; seu conteúdo é atualizado.** Uma revisão
superada por outro avanço de `main` pula a publicação. Os detalhes estão no
[guia de CI e publicação](docs/ci-e-publicacao.pt_BR.md#atualização-do-site).

<a id="escopo-e-fontes"></a>

## Estado do projeto

O recorte entregue inclui a história com os créditos, menu com Novo Jogo e Controles, partida,
pausa com Continuar/Reiniciar/Menu principal, fundo, itens, evolução das armas,
meteoros, subchefe, boss final, indicadores e resultado. A v1 completa ainda
está aberta. A [especificação do port](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/specifications/port-sifuture-to-kof.md)
distingue essas entregas da meta:

> Full v1 remains open.

| Ambiente | Resultado demonstrado e limite |
| --- | --- |
| Navegador | Jogo publicado na URL acima, atualizado a cada merge em `main`. O [guia de CI e publicação](docs/ci-e-publicacao.pt_BR.md#evidência-da-revisão-publicada) lista os registros de publicação. |
| Modelo em JVM e JS | Os testes Kof rodam nos dois alvos no CI e localmente; onze percursos de navegador rodam localmente no Chromium. São provas diferentes: testes do modelo não demonstram desenho ou interação gráfica em JVM. Consulte os [resultados e limites](docs/desenvolvimento.pt_BR.md#o-que-as-verificações-demonstram). |
| Android | Meta da v1, com execução em emulador ou aparelho. Nenhum APK foi gerado até agora; a [issue #15](https://github.com/renanfranca/kof-sifuture/issues/15) descreve os bloqueios na compilação e no empacotamento. |
| JVM e Native gráficos | Alvos de pesquisa de portabilidade. A especificação não exige o port gráfico nesses alvos para aceitar a v1, e não há aceite gráfico do jogo nesses ambientes. |

<a id="aceite-dos-controles-no-chrome-do-android"></a>

Continuam pendentes Opções/Música, áudio com os MIDIs originais, pausa
automática, escala adaptável, entrada fora da árvore de controles, execução e
conforto em Android físico e comparação visual com o vídeo histórico. Toque
simulado no navegador não encerra o aceite em aparelho. O [guia de jogo](docs/jogar.pt_BR.md#android-e-limites-do-aceite)
explica esse limite; a
[issue #50](https://github.com/renanfranca/kof-sifuture/issues/50) lista os itens restantes da v1 em dezembro de 2026.

## Documentação

Os guias públicos estão disponíveis em inglês e português do Brasil. Escolha o percurso que precisa:

| Quero… | Começar por… |
| --- | --- |
| Jogar e entender os comandos | [Como jogar](docs/jogar.pt_BR.md): abertura, menus, teclado, toque, pausa, especial e recuperação de comandos. |
| Entender o comportamento do jogo | [Regras do jogo](docs/regras-do-jogo.pt_BR.md): tempo, fase, pontuação, vidas, evolução, meteoros, chefes e resultado. |
| Compilar, testar ou colaborar | [Desenvolvimento](docs/desenvolvimento.pt_BR.md): requisitos, receitas locais, código e workaround das fontes. |
| Acompanhar checks ou recuperar uma publicação | [CI e publicação](docs/ci-e-publicacao.pt_BR.md): distribuição, integridade, atualização do site e diagnósticos. |

<a id="fase-e-resultado"></a>
<a id="coleta-e-evolução"></a>

As explicações de [fase e resultado](docs/regras-do-jogo.pt_BR.md#fase) e de
[coleta e evolução](docs/regras-do-jogo.pt_BR.md#coleta-e-evolução) incluem as regras,
exemplos e evidências antes concentrados aqui.

<a id="kof-instalado"></a>
<a id="compilar-a-aplicação-com-o-workaround"></a>
<a id="regras-módulos-e-testes"></a>

Para colaborar, confira [Kof instalado](docs/desenvolvimento.pt_BR.md#requisitos),
[compilação local](docs/desenvolvimento.pt_BR.md#compilar-e-abrir-a-aplicação) e
[organização e testes](docs/desenvolvimento.pt_BR.md#organização-do-código).
O workaround e seus diagnósticos têm uma única explicação no guia.

<a id="ci-kof-e-github-pages"></a>
<a id="uma-distribuição-por-resolução"></a>
<a id="publicação-e-atualização-de-main"></a>
<a id="diagnóstico-reprodução-e-reexecução"></a>

Para manter a entrega, consulte [checks](docs/ci-e-publicacao.pt_BR.md#checks),
[distribuição por resolução](docs/ci-e-publicacao.pt_BR.md#uma-distribuição-por-resolução),
[atualização de main](docs/ci-e-publicacao.pt_BR.md#atualização-do-site) e
[diagnóstico, reprodução e reexecução](docs/ci-e-publicacao.pt_BR.md#diagnóstico-reprodução-e-reexecução).

A [tipografia](fonts/README.pt_BR.md) tem documentação própria. As notas de
manutenção começam em [.agent/README.md](.agent/README.md). Especificações,
planos e registros de validação anteriores estão preservados na tag
[`agent-records-2026-12`](https://github.com/renanfranca/kof-sifuture/tree/agent-records-2026-12/.agent).

## Projeto original e recursos

O [SiFuture original](https://github.com/renanfranca/sifuture) preserva o jogo
em J2ME. O [vídeo histórico](https://youtu.be/1xMKYEy7Jqw?si=oF48Zq7EeNTLTb3J)
mostra sua apresentação e serve à comparação ainda pendente neste port.

O código de autoria de Renan Franca está sob a **Apache License 2.0**;
consulte [LICENSE](LICENSE) e [NOTICE](NOTICE). O NOTICE distingue esse código
das imagens e dos MIDIs de terceiros:

> Essas imagens estão excluídas da Apache License 2.0, inclusive quando
> incorporadas aos arquivos de distribuição .jar.

> Seus títulos originais, autores e licenças não foram identificados. Eles
> estão excluídos da Apache License 2.0.

O segundo trecho trata dos MIDIs. Este repositório não atribui uma licença
nova a esses recursos nem concede direitos de reutilização ou redistribuição.
