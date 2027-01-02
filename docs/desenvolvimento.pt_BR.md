# Desenvolvimento

[English](desenvolvimento.md) | [Português (Brasil) — pt-BR](desenvolvimento.pt_BR.md)

[Voltar à apresentação do projeto](../README.pt_BR.md) ·
[Como jogar](jogar.pt_BR.md) ·
[Comportamento esperado](regras-do-jogo.pt_BR.md) ·
[CI e publicação](ci-e-publicacao.pt_BR.md)

Este guia concentra requisitos, comandos locais e a explicação da preparação
temporária das fontes. Execute as receitas na raiz do checkout de SiFuture.

## Requisitos

Use Node 24 e uma instalação de Kof acessível no `PATH`. Confirme:

```bash
node --version
kof version
```

O [training de instalação](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/distribution/install.md#L13)
descreve o pacote:

> The official package contains: compiler, CLI, runtime, stdlib, tooling, editor
> support, embedded OpenJDK and documentation.

A JVM necessária ao launcher acompanha o pacote oficial. O checkout do
código de Kof serve à consulta de implementação e documentação; não é um
pré-requisito para compilar este jogo. Para obter e verificar a mesma
distribuição de uma execução do CI, use a [receita de reprodução](ci-e-publicacao.pt_BR.md#reproduzir-uma-distribuição).

## Compilador escolhido

`--kof CAMINHO` prevalece sobre a variável `KOF`; depois vem `kof` do `PATH`.
O [script canônico](../scripts/kof-project.ts#L216) expressa a ordem;
o nome simples `kof` é resolvido no `PATH` quando o comando roda:

```ts
const kofExecutable = (override?: string): string => override || process.env.KOF || 'kof';
```

O primeiro valor disponível ganha. Passe `--kof /caminho/para/kof` a `build`
ou `test` para uma escolha explícita. Se uma sessão ainda tiver `KOF` definido
por um procedimento anterior, execute `unset KOF` para voltar ao `PATH`.

## Compilar e abrir a aplicação

`build --output` recebe o diretório da página pronta:

```bash
node scripts/kof-project.ts build --output /tmp/sifuture-game
node scripts/serve-build.ts /tmp/sifuture-game
```

Depois do build sem erro, visite `http://127.0.0.1:8766/`. O servidor HTTP é
necessário porque a página carrega módulos JS e sprites de `assets/`.
Encerre-o com `Ctrl+C`. O `serve-build.ts` escuta somente em `127.0.0.1`;
`--port PORT` escolhe outra porta. Use o [percurso de jogo](jogar.pt_BR.md#começar-uma-partida)
para verificar abertura, movimento, pausa e retorno.

O [Learn Kof JS](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/learn/37-kofjs.md#L54)
descreve a entrega:

> `kof build --target=js` generates `index.html` + modules: serve the
> folder as a static web application (any HTTP server).

O wrapper produz esse conjunto e copia os assets do jogo. Compilar com sucesso
não prova a apresentação gráfica ou os comandos no navegador; são verificações
separadas.

## Executar os testes de regras

Uma **suíte** é um arquivo com casos de teste que exercitam comportamento.
As suítes Kof canônicas ficam em `src/test/kof/sifuture/game/`, um arquivo por
assunto (controles, meteoros, armas, itens, fase, resultado, subchefe e
chefe), e usam a implementação real de `src/main/kof`. O `JourneyScenarios.kf`
guarda funções de preparação compartilhadas e não tem testes. As suítes do menu, da
abertura, do hangar e da pausa ficam em `src/test/kof/sifuture/screens/`, com o
`ScreenScenarios.kf`.

```bash
node scripts/kof-tests.mjs --target jvm
node scripts/kof-tests.mjs --target js
kof test src/test/kof/sifuture/game/BossJourney.kf --module-root src/test/kof --target jvm
```

O [kof.toml](../kof.toml) declara as duas raízes em `[sources]`, então uma
suíte alcança a aplicação. O [scripts/kof-tests.mjs](../scripts/kof-tests.mjs)
descobre todos os `.kf` de `src/test/kof`, sem lista para manter, grava uma
entrada temporária `src/test/kof/KofTestsEntry*.kf` que importa todos (ignorada
pelo Git e pela descoberta), roda `kof test` sobre ela e a apaga,
inclusive em falha. Na raiz dos testes, a entrada dispensa o `--module-root`,
então o script não depende dessa opção. No JS, tudo roda de uma vez. Na JVM,
uma suíte com mais de 20 arquivos roda em lotes, cada um em uma cópia temporária
do projeto: o Kof põe todos os testes de uma execução em um único método, e a
JVM limita um método a 64 KB
([issue #1276](https://github.com/KofLang/Kof4j/issues/1276)). Um teste que falha reprova a
execução, e uma execução em que nenhum teste rodou também. O último comando roda um arquivo sozinho (o
`--module-root` exige Kof 0.7.0 ou mais novo).

**Ponte temporária:** o `kof test <pasta>` compila cada arquivo como um
programa separado. Medido em 07/11/2026, isso ficou cerca de três vezes mais
lento e fez o KofMut estourar o tempo
([registro de aceite](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/sensor-debt-payoff.md)). O script
junta as suítes em um programa no JS e em lotes na JVM, até o Kof oferecer
isso de forma nativa; então o script dá lugar à opção do Kof. Como várias suítes dividem um programa,
estado deixado por uma poderia chegar a outra; a regra `mystery-guest` vigia
hooks que preenchem estado compartilhado.

A execução usa o runner oficial. O [Learn Kof, Testing](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/learn/23-testing.md#L42)
ensina:

> Each test runs **in isolation** (one failing does not interrupt the others).

## Worker do ranking

O servidor do ranking online é um Cloudflare Worker em
[ranking-worker](../ranking-worker/package.json), escrito em TypeScript, com
dependências próprias e um banco D1, o SQLite da Cloudflare. O jogo
publicado e o local usam cada um o seu Worker e o seu banco. O jogo pode enviar a pontuação da partida e mostrar
as dez melhores atualizadas na tela de resultado ou na tela Ranking, acessível
pelo menu principal. Instale as dependências do
Worker uma vez por checkout. Para iniciar o jogo e o Worker juntos:

```bash
npm ci --prefix ranking-worker
npm run ranking:local
```

O comando compila e serve o jogo em `http://127.0.0.1:8766/`, inicia o Worker
com as migrações em `http://127.0.0.1:8787/` e imprime os dois endereços.
Pressione `Ctrl+C` para parar ambos. O ranking está desligado no
código, em `RankingSetting.kf`; as opções de compilação o ligam. `--ranking`
sozinho usa o endereço local, e a
[compilação para o GitHub Pages](ci-e-publicacao.pt_BR.md#publicacao-do-ranking)
acrescenta `--ranking-address` com o endereço da internet:

```bash
node scripts/kof-project.ts build --output .agent/tmp/ranking-web --ranking
```

Para iniciar somente o Worker, use `npm run ranking:worker`. Para enviar uma
entrada e consultar as dez melhores enquanto ele estiver rodando:

```bash
curl -X POST --data '{"name":"ANA","score":3300}' http://127.0.0.1:8787/ranking
curl http://127.0.0.1:8787/ranking
```

Com o banco vazio, os dois respondem `[{"name":"ANA","score":3300}]`.

Uma entrada tem um campo só: um nome ou um username do
[Énóis](https://enois.ia.br) que começa com `@`, nunca os dois. Um nome que começa
com `@` vira um link para o perfil, e nada mais aparece ao lado, então ninguém
consegue pôr um nome ofensivo em um link para o perfil de outra pessoa. Os dois têm
até 80 caracteres, o tamanho da coluna em que o Énóis guarda o username, sem contar
o `@`; uma linha maior que a tela termina em "…". Espaços em volta são removidos, e
letras maiúsculas depois do `@` viram minúsculas. O servidor guarda o username,
nunca um endereço, então uma entrada não consegue levar a outro site. **Ninguém
confere se o perfil existe ou pertence a quem jogou.**

Uma entrada
inválida, como uma pontuação 0, recebe 400 e não é gravada. As regras, com o
resultado esperado de cada caso, estão em
[validation-cases.json](../ranking-worker/validation-cases.json), que os testes
Kof também leem para verificar a regra de entrada do jogo.

Uma conexão pode enviar dez entradas a cada 60 segundos, contando as inválidas; a
seguinte recebe 429 e não é gravada. Consultar não tem limite. Cada endereço de
internet tem seu contador em memória
([send-counter.ts](../ranking-worker/src/send-counter.ts)), e o endereço nunca é
gravado no banco. Quem divide o mesmo endereço divide o limite, e quem troca de
endereço escapa dele. O recurso pronto da Cloudflare, `ratelimits`, foi testado
antes: na internet, deixou passar 101 de 117 entradas em um minuto.

Para ver ou remover entradas:

```bash
npm run ranking:entries -- list
npm run ranking:entries -- remove 12
npm run ranking:entries -- list --online
```

Cada linha mostra o id, a pontuação e o nome. O comando mexe no banco local; só
`--online` alcança o publicado, e exige `npx wrangler login` em
`ranking-worker/`. Uma remoção não pode ser desfeita.

Os dados locais ficam em `.agent/tmp/ranking-d1/`, fora do Git, e sobrevivem a um
reinício. Para recomeçar, pare o Worker e apague esse diretório. Os testes usam
armazenamento próprio e nunca mexem nele.

Para rodar só os testes do Worker, dentro do `workerd` (o runtime que a
Cloudflare usa), ou só a mutação dele com o StrykerJS:

```bash
npm --prefix ranking-worker test
npm --prefix ranking-worker run mutation
```

### Verificador de replays e auditoria local

O verificador local consulta `GET /ranking/pending` com `VERIFIER_TOKEN`,
executa o replay de cada partida usando o módulo JS de replay em Kof, envia o
veredito para `POST /ranking/verdict` e arquiva registros compactados em
`.json.gz` fora do Git (por padrão em `~/.local/state/kof-sifuture-ranking/`,
sem endereços IP): `rejected/` faz rotação acima de 200 arquivos ou 50 MB,
`verified/` acima de 200 MB, e `audit.jsonl` preserva uma linha resumida por
veredito.

Execute uma rodada manual ou inspecione o arquivo de auditoria com:

```bash
npm run ranking:verify -- --ranking-url https://WORKER_HOST --token "$VERIFIER_TOKEN"
npm run ranking:audit -- list
npm run ranking:audit -- list --all
npm run ranking:audit -- show 12
```

Para verificação contínua a cada 60 segundos em uma máquina sempre ligada,
mantenha um clone dedicado separado do checkout de trabalho (por exemplo
`~/projects/kof-sifuture-verifier`) para que o `git pull --ff-only origin main`
automático em caso de diferença de `rulesVersion` nunca mexa no seu trabalho.
Guarde `RANKING_URL`, `VERIFIER_TOKEN` e `RANKING_VERIFIER_REPO` em um arquivo
com permissão `0600` (por exemplo `~/.config/sifuture-ranking-verifier.env`) e
crie as units de usuário:

- `~/.config/systemd/user/sifuture-ranking-verifier.service`: `Type=oneshot`,
  `EnvironmentFile=%h/.config/sifuture-ranking-verifier.env`,
  `WorkingDirectory=%h/projects/kof-sifuture-verifier`,
  `ExecStart=/usr/bin/env npm run ranking:verify`
- `~/.config/systemd/user/sifuture-ranking-verifier.timer`:
  `OnBootSec=30s`, `OnUnitActiveSec=60s`, `Unit=sifuture-ranking-verifier.service`

Ative com `systemctl --user enable --now sifuture-ranking-verifier.timer`. Por
padrão, timers do `systemd --user` só rodam enquanto a sua conta está logada
(bloquear a tela não interrompe; reiniciar ou fazer logout interrompe). Para
manter units de usuário habilitadas rodando após o boot sem login, use
`sudo loginctl enable-linger "$USER"` (confira antes o que está habilitado com
`systemctl --user list-unit-files --state=enabled`, e reverta com
`sudo loginctl disable-linger "$USER"`).
Quando o pull traz commits novos, a execução termina ali e a seguinte confere
as entradas restantes, para que o motor de replay seja sempre montado pela
mesma versão dos scripts e do jogo. O motor fica salvo em
`engine/<rulesVersion>/`, no diretório de estado; um motor salvo que não
carrega é descartado e refeito na mesma execução.
Se `rulesVersion` continuar diferente sem nada novo para baixar (ou se a
atualização falhar), o verificador mantém a entrada pendente e envia uma notificação
discreta via `notify-send`.

<a id="sensores-de-qualidade"></a>

## Sensores de qualidade

Rode `npm install` uma vez depois de clonar. Ele instala as dependências
de desenvolvimento, entre elas o husky, que configura o hook de pre-commit; o
`npm run sensors:doctor` mostra se ele está instalado. Rode também uma vez
`npm ci --prefix ranking-worker`: a verificação inclui o
[Worker do ranking](#worker-do-ranking) e falha sem as dependências dele. `npm run check` é a
verificação local: segredos, check de tipos do TypeScript, check de tipos JVM e JS,
testes das ferramentas em TypeScript, check de tipos e testes do Worker, testes Kof em JVM e JS, os sensores baratos de Kof, links da documentação, a [simulação da CI](ci-e-publicacao.pt_BR.md#verificações-locais-de-infraestrutura) quando mudou um arquivo de que ela depende, os testes dos sensores quando um arquivo deles mudou, mutação
dos arquivos `.kf` de produção alterados em relação à `main` e mutação do Worker quando qualquer arquivo em `ranking-worker/` mudou, inclusive os testes. Ele para na
primeira falha, então a mutação nunca roda com testes vermelhos.
`npm run check:task` acrescenta as dez jornadas de navegador, todas ao mesmo tempo.
Os dois mostram o tempo das etapas demoradas.

Cada `git commit` roda `npm run check -- --since HEAD`: a mesma verificação,
com lint, duplicação e mutação sobre o que ainda não foi commitado, no máximo
25 arquivos `.kf` de produção e 600 s de mutação. Ele recusa o commit quando o
worktree tem algo fora dele, mudança sem `git add` ou arquivo novo não
adicionado, e lista esses arquivos. Acrescente-os ao commit, ou guarde-os com
`git stash --include-untracked`, commite e rode `git stash pop`. Uma recusa
`scope-too-large` pede commits menores. Quando o commit fecha um merge com
conflito, lint, duplicação e mutação olham só os arquivos que diferem dos dois
pais, então o que veio da `main` sem mudança não é verificado de novo. Rode
`npm run check` contra a `main` antes de abrir o pull request; `--no-verify`, rebase e merge sem conflito não
passam pelo hook.

```bash
npm run check
npm run lint:sensor
npm run sensors:debt
```

Limites: arquivo 300 linhas (1000 no código de teste), função 25,
complexidade 10, parâmetros 4, profundidade 2, statements 17; CPD com 50 tokens
e 5 linhas, fora do código de teste. O
[SENSORS.md](../SENSORS.md) lista todos os comandos e regras (em inglês).

## Hooks dos agentes

Os sensores ficam ligados a três eventos de uma sessão de agente, com os
mesmos scripts para os dois agentes: o
[`.codex/hooks.json`](../.codex/hooks.json) atende o Codex CLI (o `codex` do
terminal, o app desktop e o `codex exec`, que é o que o `luna`, o `lc` e o `lp`
usam), e o [`.claude/settings.json`](../.claude/settings.json) atende o Claude
Code. O estado fica em `.sensors/ledger/`, ignorado pelo Git. Os eventos abaixo
usam os nomes e as mensagens do Codex; [No Claude Code](#no-claude-code) lista
o que muda.

- **SessionStart** tira uma foto dos arquivos sujos do worktree. Ao retomar
  uma sessão, a foto antiga continua valendo, então uma mudança feita com a
  sessão fechada aparece no comando seguinte.
- **PostToolUse**, depois de cada `Bash` ou `apply_patch`, compara o worktree
  com o último olhar e roda `lint`, `dup` e `gitleaks` nos arquivos que
  mudaram. Arquivo que não é `.kf` passa só pelo gitleaks. Quando há achado,
  o Codex mostra ao agente um erro da ferramenta que começa com "The command
  ran", porque o comando já rodou. Os arquivos mudados entram no ledger da
  sessão.
- **Stop**, no fim do turno, olha os arquivos do ledger que continuam
  sujos. Se o ledger estiver vazio, olha todo o worktree sujo. Ele roda
  baratos, depois tipos em JVM e JS, depois testes Kof em JVM e JS, depois
  mutação, e para no primeiro grupo que falhar. O orçamento dos testes é de
  120 s. O tipo usa o check normal do projeto, que já importa cada pasta de
  produção, então um arquivo novo que ninguém importa ainda é checado. A
  mutação só roda com os testes verdes, nos arquivos `.kf` de produção
  inteiros (em `src/main/kof/`) desse escopo, então mudar só testes não muta
  nada. Ela aceita no máximo 25 arquivos, e o KofMut recebe 85 s de orçamento
  dentro de um limite de 90 s. Um mutante sobrevivente devolve o turno com
  `arquivo:linha:coluna ERROR mutant-survived` e a substituição que
  sobreviveu. Um sobrevivente é identificado pelo local e pela substituição,
  então outro mutante que sobrevive no mesmo lugar é um achado novo. Mais de
  25 arquivos, uma execução sem tempo e uma execução sem resultado
  utilizável (`scope-too-large` ou `mutation-unavailable`) também devolvem
  uma vez e depois só reportam; nunca passam. Quando o orçamento
  acaba e o KofMut publicou um relatório desta execução, o Stop lista os
  sobreviventes já conhecidos e quantos mutantes ficaram pendentes. Se algo
  falha, o Stop devolve o turno ao agente com os achados, no máximo uma vez por
  conjunto de achados e três vezes por sessão. Um conjunto novo é devolvido
  mesmo logo depois de uma devolução, quando o Codex avisa
  `stop_hook_active`, porque uma sessão `codex exec` tem um turno só. Um
  conjunto repetido, ou um quarto na sessão, só é reportado. Cada veredicto
  fica em `.sensors/ledger/<sessão>.stop.log`, porque o Codex nem sempre
  mostra a mensagem do Stop, com `verdict=ran` ou `verdict=reused` e o tempo
  que o Stop levou (`took=`). Um veredicto verde é reaproveitado enquanto o
  HEAD, o escopo e o conteúdo de cada arquivo alterado continuam iguais,
  então o Stop depois de uma revisão de design gravada, que só escreve em
  `.sensors/`, responde na hora. Um veredicto vermelho sempre roda de novo.
  Limite conhecido: a chave não inclui versões de ferramentas, então uma
  atualização do KofMut, do Kof ou do Node entre dois Stops da mesma sessão,
  sem mudança de arquivo, reaproveita o veredicto da ferramenta antiga.
- **Revisão de design**, no fim do mesmo Stop. Quando todos os sensores
  passaram e o escopo tem arquivos de código (em `src/`, `test/`, `tests/` ou
  `scripts/`) que nenhuma revisão gravada nesta sessão cobre, o Stop devolve
  o turno com `SENSOR design: DUE` e lista esses arquivos. Ele pede mesmo
  quando o Codex avisa `stop_hook_active`, logo depois de uma devolução,
  porque uma sessão `codex exec` tem um turno só. O agente roda
  `npm run design:scope`, responde às doze perguntas de
  [`.agents/skills/design-sensor/SKILL.md`](../.agents/skills/design-sensor/SKILL.md)
  e grava a resposta com `npm run design:review -- -`. O gravador recusa uma
  revisão que pula um arquivo listado, tem mais de cinco achados, cita uma
  pergunta fora de 1 a 12, aponta um caminho que não existe ou deixa `what`,
  `why` ou `instead` curtos demais. O Stop não confere se os achados foram
  corrigidos, embora o `AGENTS.md` mande o agente corrigi-los: o Stop
  seguinte deixa o turno terminar com `design: reviewed at <hora>`, e
  `npm run design:report` mostra o relatório guardado em `.sensors/design/`.
  Código que aparece depois de uma revisão é pedido de novo, sozinho. Sem
  revisão gravada, o Stop pede no máximo duas vezes e depois termina o turno
  com um aviso de que a revisão não foi gravada, até que uma seja gravada. O
  Codex lista a skill de `.agents/skills/` sem que ninguém a indique, e a
  mensagem do Stop cita o arquivo mesmo assim.

Para ativar no Codex, são dois passos, ambos seus:

1. Marque o projeto como confiável, aceitando o pedido ao abrir o Codex ou
   rodando `codex exec --trust`. A confiança vale para o caminho do checkout
   principal. Um worktree do mesmo repositório lê o manifesto desse checkout.
2. No Codex interativo, abra `/hooks` e aprove os três hooks. Se a
   declaração de um hook mudar no `.codex/hooks.json`, ele volta como
   `modified` e precisa de nova aprovação. Mudar o conteúdo dos scripts não
   pede nova aprovação.

### No Claude Code

- Os sensores rodam depois de cada `Bash`, `Edit`, `Write` ou `NotebookEdit`.
  O achado aparece junto do resultado da ferramenta.
- Um comando `Bash` que falha dispara outro evento, o **PostToolUseFailure**.
  Os mesmos sensores rodam, e o achado chega como contexto adicional que começa
  com "The command failed, but its changes are on disk."
- Eles não pedem aprovação própria: uma sessão interativa os roda depois que
  você marca a pasta como confiável, e o `claude -p` os roda sem perguntar. O
  `/hooks` só os lista.
- O Stop também roda enquanto um comando em segundo plano está em andamento,
  então pode disputar a máquina com ele.
- Quando a sessão entra num worktree depois de iniciada, os hooks continuam
  olhando o checkout em que ela começou.
- O `.claude/settings.local.json` é para configurações pessoais, e o Git o
  ignora.

### Conferir e desligar

`npm run sensors:doctor` mostra, nas seções `Codex hooks` e `Claude Code
hooks`, o manifesto e o script de cada evento e, em `Last fired, by any agent`,
o último disparo de cada evento. O `node` em `~/.local/bin` aparece em `Codex
hooks`.

`SENSORS=git` desliga os hooks numa sessão. Para tirá-los de vez, apague o
`.codex/hooks.json` ou os `hooks` do `.claude/settings.json`. O app desktop do
Codex pode herdar um `PATH` que só tem
`~/.local/bin`, por isso `node`, `mvn` e `java` precisam ter links nessa
pasta. O link do `node` aponta para uma versão fixa do nvm e precisa ser
refeito quando a versão padrão mudar.

Limites conhecidos:
- O watcher atribui à sessão qualquer mudança no worktree enquanto ela está
  aberta, mesmo que venha de outro editor.
- Quando o mesmo teste continua vermelho depois de uma devolução, o Stop só
  reporta, e o agente pode terminar o turno.
- A revisão de design é um empurrão, não uma garantia. O gravador confere a
  forma da revisão, não a qualidade do julgamento, então um agente pode gravar
  `"findings": []` sem ler nada. Um arquivo já revisado e editado de novo
  depois não é pedido outra vez. O `npm run check`, o hook de pre-commit e a
  CI não rodam revisão de design. O Stop não vê arquivos commitados antes do
  fim do turno, por isso o `AGENTS.md` pede a revisão antes de cada commit.

## Conferir e mutar um arquivo manualmente

Execute o check JSON e a suíte completa nos dois alvos do projeto:

```bash
node scripts/kof-project.ts check --target jvm --json --kof kof
node scripts/kof-project.ts check --target js --json --kof kof
node scripts/kof-tests.mjs --target jvm
node scripts/kof-tests.mjs --target js
```

`kof-mut.json` configura o KofMut para usar as versões JVM: o check de tipos
pelo wrapper e os testes pelo `scripts/kof-tests.mjs`, com o executável `kof`
resolvido no `PATH`. Cada comando completo de check ou
teste tem timeout de 120 segundos no `kof-mut.json` (usado pelo `check` e
pelo pre-commit); o hook Stop reduz `commandTimeoutMs` para 30 segundos na sua
cópia temporária para que um mutante travado não esgote o limite de 90 s;
`budgetMs: 0` remove apenas o orçamento total da avaliação. `maxParallelMutants: 4`, o máximo do KofMut, avalia até quatro
mutantes ao mesmo tempo; evite outro trabalho pesado durante uma rodada, porque
a máquina sobrecarregada pode levar um comando a passar do timeout.
`fastJvmCommands: true` faz o KofMut colocar `-XX:TieredStopAtLevel=1` em
`JAVA_TOOL_OPTIONS` de cada comando de check e de teste, para que esses
processos JVM curtos fiquem no primeiro nível do compilador, que é mais rápido.
Os estados dos mutantes não mudam. No
[registro de aceite](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/fast-jvm-commands.md), as rodadas com
a chave levaram de 44% a 74% do tempo padrão numa máquina ocupada; a medição do
KofMut numa máquina quieta encontrou cerca de 62%. Nos 27 arquivos de
`src/main/kof/sifuture/game/` ([nota da medição](../.agent/mutation-performance.md)),
os 630 mutantes foram `Killed` com e sem a chave, nenhum mutante deu
`Timeout` só com a chave, e o mutante mais lento levou 7,1 s com a chave,
contra o timeout de 30 s usado na época (17 s sem ela). Cada log de
stderr de comando ganha o aviso `Picked up JAVA_TOOL_OPTIONS`. A chave exige um
KofMut instalado a partir do merge `1234290` (renanfranca/kof-mut#8) ou
posterior: um KofMut antigo a ignora sem erro.

`warmTestCompiler: true` faz o KofMut tentar cada mutante num caminho mais
rápido antes dos dois comandos configurados. Com `mutantSchemata` também ligado,
como aqui, ele só roda quando o schemata é desativado. Depois do baseline, o KofMut inicia
um processo compilador do Kof de longa duração por vaga paralela, até quatro
aqui, e faz um ensaio. O stdout mostra exatamente uma linha:
`warmTestCompiler=ready`, ou `warmTestCompiler=disabled: <motivo>`, e uma rodada
desativada usa os comandos configurados em todos os mutantes. O caminho rápido
só pode registrar `Killed`, com `warm test compiler` no `evidence` do mutante;
qualquer outro resultado passa por `checkCommand` e depois `testCommand`, como
antes. Um mutante morto nesse caminho não usa nenhum dos dois comandos, então um
que só o check de tipos rejeitaria pode ficar `Killed` em vez de descartado. As
suítes dividem uma JVM nesse caminho, como já acontece no
`scripts/kof-tests.mjs`. Os mutantes que não morrem também pagam pela tentativa,
então uma rodada com muitos sobreviventes, candidatos descartados ou timeouts
pode ficar mais lenta com a chave. Os processos compiladores ficam vivos durante
a rodada e usam cerca de 2,5 a 3 GiB de memória no total. Em uma rodada
indicativa de cada configuração com `BossShot.kf` e `ControlKeys.kf`, a chave
levou 40% do tempo sem ela, e os 86 mutantes foram `Killed` nas duas
([nota da medição](../.agent/mutation-performance.md#warmtestcompiler)). A chave
exige um KofMut instalado a partir do merge `33ba8b5` (renanfranca/kof-mut#20)
ou posterior, que limita o heap de cada processo compilador a 768 MiB, salvo
quando `JAVA_TOOL_OPTIONS` já define um limite. O KofMut anterior ao 0.4.0
ignora a chave sem erro, e `kof-mut --version` não mostra se um 0.4.0 tem o
limite de heap.

`mutantSchemata: true` faz o KofMut compilar o projeto uma única vez com todos os
mutantes dentro e ativar um por vez (mutant schemata). Depois do baseline, o
stdout mostra exatamente uma linha: `mutantSchemata=ready`,
`mutantSchemata=partial (excluded N file(s): <arquivos>)` ou
`mutantSchemata=disabled: <motivo>`. Quando é `ready` ou `partial`, o
`warmTestCompiler` não inicia nem imprime linha; numa rodada `partial`, os
mutantes dos arquivos deixados de fora, que o KofMut não conseguiu compilar
desse jeito, passam pelos comandos configurados. Quando é `disabled`, a rodada
recorre ao `warmTestCompiler` e depois aos comandos configurados. O `check` e o
Stop [mostram o motivo ou os arquivos](../SENSORS.md#commands). Cada mutante
roda só os testes que o alcançam e para na primeira falha. Antes de registrar
`Killed`, o KofMut confere que os testes executados passam sem a mutação. Esse caminho só pode
registrar `Killed`, com `mutant schemata` no `evidence` do mutante; qualquer
outro resultado passa por `checkCommand` e depois `testCommand`, como antes. Um
mutante morto nesse caminho não usa nenhum dos dois comandos, então um que só o
check de tipos rejeitaria pode ficar `Killed` em vez de descartado. O KofMut
recusa esse caminho quando um arquivo de teste declara ganchos (`beforeAll`,
`afterAll`, `setup`, `beforeEach`, `teardown` ou `afterEach`), que este projeto
não usa. Os números estão na
[nota da medição](../.agent/mutation-performance.md#mutantschemata). A chave
exige o KofMut 0.5.0 ou posterior, o que `kof-mut --version` mostra; um mais
antigo a ignora sem erro. Use o 0.5.1 ou posterior: o 0.5.0 não tem `partial`
nem essa conferência, e desativa o schemata em qualquer rodada que inclua
`WorldScene.kf`.

O escopo explícito atual em
[`kof-mut-scope.json`](../kof-mut-scope.json) seleciona os arquivos inteiros `Background.kf` e `Meteor.kf`. Edite esse array JSON para escolher outros
caminhos de produção `.kf`; são caminhos explícitos, sem glob. O KofMut copia
as entradas configuradas e avalia o escopo em cópias isoladas do projeto.

Execute estas receitas Bash na **raiz do checkout do SiFuture**, invocando o
executável `kof-mut` resolvido no `PATH`. O KofMut instalado só muda quando
`./install.sh` é executado de novo a partir de um checkout atualizado do KofMut;
escolher outro `kof` compatível no `PATH` não atualiza o próprio KofMut. A primeira receita guarda
stdout, stderr e o código nativo do processo em `<run_id>.exit` sob
`.agent/tmp/kof-mut-runs/`, e coloca o relatório sob
`.agent/tmp/kof-mut-reports/`. Cada chamada recebe um UUID novo. Mantenha
`run_id` no shell interativo para a inspeção posterior:

```bash
if run_id=$(node -e 'console.log(crypto.randomUUID())'); then
  (
    mkdir -p .agent/tmp/kof-mut-runs .agent/tmp/kof-mut-reports || exit 2
    exec 3> ".agent/tmp/kof-mut-runs/$run_id.stdout" || exit 2
    exec 4> ".agent/tmp/kof-mut-runs/$run_id.stderr" || exit 2
    if kof-mut run \
      --project "$PWD" \
      --files "$PWD/kof-mut-scope.json" \
      --config kof-mut.json \
      --report-dir "$PWD/.agent/tmp/kof-mut-reports" \
      --run-id "$run_id" >&3 2>&4; then
      exit_code=0
    else
      exit_code=$?
    fi
    exec 3>&- 4>&- || exit 2
    printf '%s\n' "$exit_code" > ".agent/tmp/kof-mut-runs/$run_id.exit" || exit 2
    cat ".agent/tmp/kof-mut-runs/$run_id.stdout" || exit 2
    cat ".agent/tmp/kof-mut-runs/$run_id.stderr" >&2 || exit 2
    printf 'exit=%s run_id=%s\n' "$exit_code" "$run_id" || exit 2
    exit "$exit_code"
  )
else
  (exit 2)
fi
```

Os parênteses executam `exit` em um subshell: o terminal interativo continua
disponível. Após apresentar as evidências, a receita devolve o código nativo
salvo em `.exit`, inclusive uma reprovação. Uma falha própria ao preparar,
salvar, ler ou apresentar evidência necessária devolve 2. `.exit` registra o
resultado do KofMut; ele não substitui conferir o `$?` final da receita.

Leia somente o caminho de relatório anunciado pela linha `reportPath=` desta
chamada. Decodifique o valor como JSON (ele é uma string JSON; não remova as
aspas manualmente) e então inspecione esse arquivo. Exemplo com Node e `jq`:

```bash
(
  [ -n "${run_id:-}" ] || exit 2
  exit_code=$(cat ".agent/tmp/kof-mut-runs/$run_id.exit") || exit 2
  case "$exit_code" in ''|*[!0-9]*) exit 2 ;; esac
  [ "$exit_code" -le 255 ] || exit 2
  report_path=$(node -e 'const lines=require("node:fs").readFileSync(0,"utf8").split("\n").filter((line)=>line.startsWith("reportPath=")); if(lines.length!==1) process.exit(1); const report=JSON.parse(lines[0].slice("reportPath=".length)); if(typeof report!=="string"||!report) process.exit(1); console.log(report)' \
    < ".agent/tmp/kof-mut-runs/$run_id.stdout") || exit 2
  jq -e -s --arg run_id "$run_id" \
    'select(length == 1) | .[0] | select(.runId == $run_id) | {runId, scope, baseline, counts, status}' "$report_path" || exit 2
  exit "$exit_code"
)
```

A inspeção também devolve o código nativo registrado após mostrar o relatório;
registro de saída ausente/inválido, falha na descoberta do relatório,
`runId` divergente ou falha de leitura/apresentação devolve 2. No mesmo
terminal, `printf '%s\n' "$?"` imediatamente após cada receita mostra seu
resultado. Preserve os arquivos anteriores; nenhuma receita os procura ou apaga.

Não use um caminho fixo `report.json` nem procure o relatório mais recente. O
caminho anunciado identifica esta chamada; o JSON final e o código de saída
precisam concordar. Um resultado `complete` com código 0 significa que todas
as mutações aplicáveis foram detectadas neste escopo. `complete` com código 1
significa que pelo menos uma sobreviveu e reprova a aceitação de qualidade.
`baseline_failed` ou `error` com código 2 é indisponível/reprovado;
`incomplete`, `no_scope` ou `no_mutants` com código 3 não aprova qualidade.
Só o check e o Stop aceitam um `incomplete` causado por sintaxe que o KofMut não
percorre, e eles o mostram; a regra exata está em
[SENSORS.md](../SENSORS.md#commands) (em inglês).
Analise sobreviventes pelo mérito; não invente requisito nem adicione teste
artificial apenas para eliminá-los.

Os sobreviventes anteriores em `Meteor.kf` eram mutantes equivalentes. A
refatoração removeu as construções que os geravam, em vez de anotá-los, e na
[última rodada registrada](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/fast-jvm-commands.md)
do escopo atual todos os mutantes ficaram `Killed`, com `complete` e código 0.

O `scripts/kof-tests.mjs` roda todas as suítes de `src/test/kof`, em uma única
invocação Kof no JS e em lotes na JVM, e a falha de um caso não interrompe os outros. Saída incompleta
ou contraditória não aprova a baseline nem detecta uma mutação. O [training do CLI](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/tooling/cli.md)
documenta `kof test` e `--target`; o wrapper organiza as fontes antes de chamar
essa ferramenta.

**Experimento didático preservado:** altere temporariamente `SHIP_SPEED` de
`5` para `4` em uma cópia de validação de `Rules.kf`, observe o teste de
movimento falhar e restaure `5`. Este guia não atribui uma execução nova ao
experimento. Uma mudança controlada que faz o teste falhar demonstra que ele
observa a velocidade esperada, além de simplesmente aceitar um processo sem erro.

## Raiz de fontes e workaround

Um **workaround** é um contorno provisório para uma limitação das ferramentas.
Uma **raiz de fontes** é o diretório a partir do qual pacotes e imports
localizam os arquivos. O projeto mantém aplicação em `src/main/kof`, testes
em `src/test/kof` e [kof.toml](../kof.toml) na raiz, com `name = "sifuture"`.

O [Learn Kof, Packages and Modules](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/learn/19-packages-and-modules.md#L25)
mostra imports de arquivo e diretório. A [referência de módulos](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/docs/language-reference/modules.md#L18)
define:

> Kof's "module" is the **root directory** passed to the compiler (module root),
> used to expand directory imports.

Assim, `import sifuture.*` localiza a aplicação relativa à raiz preparada do
build e do check de tipos. Como a expansão é por pasta, `import sifuture.*` não
puxa os arquivos de `sifuture/game/`; o build os recebe porque arquivos de
`sifuture/` os importam. Os testes não usam essa árvore: com `[sources]`, cada
suíte declara `package sifuture.game` e importa cada módulo das regras pelo
nome, como `import sifuture.game.Game`; `import sifuture.game.*` importaria o
próprio pacote (`PKG007`).

**WORKAROUND de organização/build:** o build e a checagem de tipos preparam uma árvore descartável fora do checkout e sem
`kof.toml` ancestral. Copiam os bytes das fontes canônicas, geram uma pequena
entrada de import e chamam o CLI oficial. O build inclui somente a aplicação,
com entrada `import sifuture.*`. O check de tipos, sem `--fixture`, escreve uma
linha `import <pacote>.*` para cada pasta de `src/main/kof` que tenha `.kf`, em
ordem alfabética (hoje `import sifuture.*` e `import sifuture.game.*`), então um
módulo de produção que nada importa também é checado. Com `--fixture`, a
fixture é a entrada inteira e `sifuture/Main.kf` fica fora da árvore: importar
um arquivo traz também os outros arquivos do pacote, e dois `main()` não
compilam (`SEM047`). A árvore é removida após o
comando, inclusive em falha. Não é preciso preparar fontes ou assets à mão.

O wrapper verifica `index.html` e `Default.mjs` antes de copiar a saída e os
assets para `--output`. Em [build](../scripts/kof-project.ts#L294):

```ts
const missing = REQUIRED_ARTIFACTS.filter((name) => !statSync(path.join(web, name), { throwIfNoEntry: false })?.isFile());
if (missing.length > 0) throw new PreparationError(`Kof build returned success without required artifacts: ${missing.join(', ')}`);
publish(web, path.resolve(output));
```

Essa verificação detecta um retorno zero sem produto de compilação. O
[training de workarounds](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/anti-patterns/runtime-workarounds.md#L9)
explica por que a preparação não é uma regra da linguagem:

> The detour is legitimate — but it is **not an idiom**.

A [investigação das fontes](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/specifications/reorganizar-fontes-e-testes-kof.md)
conserva os reproduzers executados em JVM/JS. Na distribuição daquele snapshot,
o build direto podia informar `no .kf/.kof files found`, retornar zero e não
gerar o módulo. Testes com raiz inadequada falhavam com `PKG004`; um import
não resolvido apresentava `PKG006`. Esses são resultados de ferramentas
daquela revisão, não restrições da sintaxe de pacotes.

### Diagnosticar TMPDIR

Se aparecer um erro sobre `TMPDIR` ou `kof.toml` ancestral, escolha um
diretório temporário fora de qualquer projeto Kof e repita a receita.
O [script](../scripts/kof-project.ts#L49) recusa preparação dentro do projeto
ou sob manifesto ancestral:

```ts
if (ancestors(directory).includes(realpathSync(root))) {
  throw new PreparationError('temporary source is inside the project; set TMPDIR outside the project');
}
if (ancestors(directory).some((ancestor) => existsSync(path.join(ancestor, 'kof.toml')))) {
  throw new PreparationError('temporary source has an ancestral kof.toml; set TMPDIR outside a Kof project');
}
```

Um manifesto encontrado acima da preparação pode mudar a raiz usada para
resolver os imports. Preparar em uma subpasta do checkout não oferece a
mesma condição da árvore externa.

### Evolução da issue Kof #708

A [issue #708](https://github.com/KofLang/Kof4j/issues/708) está fechada.
Seu histórico registra em `lab` as correções de `moduleRoot`, raiz de testes
e falha explícita sem fontes, seguidas da interface de duas raízes. A decisão
[D-CLI-SOURCE-ROOTS](https://github.com/KofLang/Kof4j/blob/0e6a02f23d295d89e2ce4975b6d8b177240f5222/docs/development/DECISIONS.md#L4528)
no commit `0e6a02f23d295d89e2ce4975b6d8b177240f5222` registra:

> **State:** DECIDED (maintainer) + IMPLEMENTED (30/09) — tracker `#708` (case `renanfranca`/SiFuture #2).

O [kof.toml](../kof.toml) agora declara `[sources]` com as raízes `app` e
`test`, e os testes Kof usam essa declaração. O build e a checagem de tipos
ainda passam pela árvore preparada descrita acima. Retirar o wrapper requer
verificar uma distribuição com suporte a duas raízes e validar build, testes e
entradas de navegador; verificar os artefatos produzidos continua necessário
após qualquer atualização do compilador.

## Modelo, desenho e controles

O **modelo** é o estado e as regras que mudam a cada passo. O **desenho**
consulta esse estado para apresentar a cena. Os **controles** traduzem as
entradas do jogador em comandos do modelo. Em
[Playback.kf](../src/main/kof/sifuture/Playback.kf#L30):

```kof
private drawHalfway() {
    game.step()
    var scene = sceneOf(game)
    drawing.show(halfwayScene(lastStep, scene))
    lastStep = scene
    controls.update()
}
```

Um passo lógico dura 30 ms e a página mostra uma imagem a cada 15 ms:
`halfwayScene` põe cada desenho entre as duas últimas posições, e a imagem
seguinte mostra o passo exato. Só o desenho tem a posição intermediária; as regras
nunca a veem. Desenhar novamente sem `step()` não avança a partida. `Event.key()` e `Event.target()` distinguem origem e
tecla na árvore de controles; estilos e widgets são montados uma vez e
reutilizados. A geometria atual e as regras de foco estão no
[guia de jogo](jogar.pt_BR.md); a [tipografia](../fonts/README.pt_BR.md) tem seu próprio dono.

O [training de UI](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/language/ui.md#L73)
e o [Learn Kof, UI](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/learn/35-kof-ui.md#L5)
delimitam o alvo do desenho:

> On the other targets the
> handles are no-ops — the program runs without rendering.

Na implementação JS, [kofUiCanvasNew](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/kof-compiler/src/main/java/dev/kof/compiler/js/JsRuntimeUiWidgets.java#L384)
cria a superfície:

```javascript
export function kofUiCanvasNew(w, h) {
    if (typeof document === "undefined") return -1;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
```

Esse excerto JavaScript é código do runtime Kof, não aplicação escrita à mão.
Ele exige o documento do navegador. Na implementação
[JVM](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/kof-compiler/src/main/java/dev/kof/compiler/jvm/JvmRuntimeUi.java#L472),
o mesmo construtor retorna apenas um identificador:

```java
public static int kof_ui_canvas_new(int width, int height) {
    return 1;
}
```

A [realização Native](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/kof-compiler/src/main/java/dev/kof/compiler/runtime/RuntimeUi.java#L536)
também retorna um handle sem criar superfície. A decisão
[D-UI-SCOPE](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/docs/development/DECISIONS.md#L1675)
delimita esse escopo. Compilar ou testar regras em JVM/JS não demonstra uma
janela gráfica nesses outros alvos.

## Organização do código

| Caminho | Responsabilidade |
| --- | --- |
| [Main.kf](../src/main/kof/sifuture/Main.kf) | Cria a janela e agenda o relógio. |
| [Game.kf](../src/main/kof/sifuture/game/Game.kf) | Coordena cada passo de uma partida: seu estado, colisões, fase e pontuação. |
| [Ship.kf](../src/main/kof/sifuture/game/Ship.kf) | Movimento, explosão, reinício e quadro da nave. |
| [Weapons.kf](../src/main/kof/sifuture/game/Weapons.kf) | Nível, cargas, cadência e projéteis; Lasers, Shot e demais classes cuidam de seus estados. |
| [Meteor.kf](../src/main/kof/sifuture/game/Meteor.kf) | Posições, contadores, movimentos e quadros dos meteoros. |
| [Rules.kf](../src/main/kof/sifuture/game/Rules.kf) | Limites, durações, intervalos e limite do sorteio inicial. |
| [State.kf](../src/main/kof/sifuture/game/State.kf) | Estados da partida e da nave, e direções. |
| [ScreenFlow.kf](../src/main/kof/sifuture/screens/ScreenFlow.kf) e o resto de `screens/` | A tela aberta, as seleções e as passagens entre a abertura do Kof, a história, o menu, o hangar e a partida. |
| [Match.kf](../src/main/kof/sifuture/game/Match.kf) e [Encounters.kf](../src/main/kof/sifuture/game/Encounters.kf) | Um passo da partida e do resultado, e a ordem dos contatos. |
| [Effects.kf](../src/main/kof/sifuture/game/Effects.kf) | Explosões, faíscas, tremor e clarão da partida. Nunca tocam uma regra nem o sorteio da partida. |
| [Scenes.kf](../src/main/kof/sifuture/Scenes.kf) e os arquivos `*Scene.kf` | Decidem quais desenhos cada tela mostra e onde, como listas simples de [sprites](../src/main/kof/sifuture/Scene.kf) que os testes leem. |
| [StoryScene.kf](../src/main/kof/sifuture/StoryScene.kf) e os arquivos `Story*.kf` | As cenas da história, desenhadas pelo relógio delas e nunca por uma partida. [Story.kf](../src/main/kof/sifuture/screens/Story.kf) conta os passos. |
| [GameView.kf](../src/main/kof/sifuture/GameView.kf) | Desenha uma cena no canvas. A parte fracionada de uma posição passa por `transform` porque `drawImage` com coordenadas `Double` quebra o compilador do Kof no alvo JVM. |
| [GameControls.kf](../src/main/kof/sifuture/GameControls.kf) e [ControlsGuide.kf](../src/main/kof/sifuture/ControlsGuide.kf) | Montam controles, foco e guia dentro do jogo. |
| [DragArea.kf](../src/main/kof/sifuture/DragArea.kf) | Escuta os arrastos e mostra a dica. Seu fundo fixo leva a área de arrasto até o rodapé sem aumentar a página; uma altura mínima em `vh` causava rolagem porque o Android ignora nessa unidade a barra de endereço visível. |
| [UprightNotice.kf](../src/main/kof/sifuture/UprightNotice.kf) | Cobre a página com o aparelho deitado. O Kof não tem evento de rotação; por isso, o aviso muda de tamanho por CSS, e o `transitionrun` disparado por essa mudança pausa a partida. O tamanho fica em `flex` porque o compilador do Kof recusa em `height` valores calculados com espaços. |

`game/` guarda só o que decide uma partida. O `rulesVersion` é um hash de todos os
arquivos dessa pasta, e o ranking recusa a pontuação de uma partida iniciada em outra
versão. Uma tela ou um texto guardado em `game/` custaria pontuações aos jogadores sem
mudar nenhuma regra.

### Entrada no menu e apresentação do guia

Cada chegada real ao menu cria uma nova entrada animada da nave. Ela começa
em `x = -30`, avança dez unidades por passo com propulsão e freia recuando
três até `x = 18`. A troca para o sprite normal acontece na frenagem.
Permanecer no menu ou redesenhar não reinicia a sequência; selecionar e
confirmar continua possível durante a entrada. Voltar de Controles conserva
a seleção; pausa e resultado retornam com Novo Jogo selecionado.
Em [MenuEntrance.advance](../src/main/kof/sifuture/screens/MenuEntrance.kf#L15):

```kof
if (phase == MenuEntrancePhase.Entry) {
    if (x < 80) { x = x + 10; return }
    x = x + 10
    phase = MenuEntrancePhase.Braking
}
x = x - 3
if (x <= 18) { finish() }
```

Somente a atualização avança esses valores. O [documento de tipografia](../fonts/README.pt_BR.md)
trata das fontes.

O [painel Controles](../src/main/kof/sifuture/ControlsGuide.kf#L19) substitui a
área desenhada por um guia com moldura. [LessonScene.kf](../src/main/kof/sifuture/LessonScene.kf)
decide as animações com as mesmas imagens da partida. A seção Especial precede
Mais detalhes. A janela acompanha o conteúdo, sem instrução fixa no rodapé.
Os [comandos do painel](jogar.pt_BR.md) e a [prova de apresentação](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/controls-guide.md)
ficam vinculados às mesmas regras, sem duplicar suas receitas neste guia.

### Arte e efeitos

Toda imagem de `assets/` sai dos geradores em
[scripts/art](../scripts/art/sheet.ts). Cada um desenha por código em unidades
pequenas, e uma unidade vira 4 × 4 pixels no PNG, então a imagem fica nítida em
qualquer tamanho. Para mudar a arte, edite o gerador e rode:

```bash
node scripts/art/generate.ts
```

O gerador grava as imagens, mas não apaga as que saíram da folha. Um teste de
ferramentas falha quando `assets/` e a folha diferem, e outro quando uma imagem
que o jogo cita não existe.

O mesmo comando grava [StoryLetters.kf](../src/main/kof/sifuture/StoryLetters.kf),
os lugares das peças que formam os créditos, a partir de
[credits.txt](../scripts/art/shapes/credits.txt). Para mudar o texto, a fonte ou o
tamanho dos créditos, mude também esse arquivo: `browser-story.ts` falha quando as
peças e as letras reais diferem.

O build também grava todas as imagens em um arquivo só, `pictures.pack`, com a
abertura e a logo primeiro ([picture-pack.ts](../scripts/picture-pack.ts)). Um único
pedido substitui centenas, e quem pula a abertura na hora ainda encontra a logo.

[web/page.mjs](../web/page.mjs) deixa a página com 352 pixels de largura no
celular, desempacota as imagens conforme chegam, espera as da abertura e inicia o
jogo. Sem o pacote, ele pede cada imagem. Ele também troca o nome da
raiz que o Kof cria: enquanto aquele id existe, o runtime do Kof serializa a página
inteira a cada `drawImage`, e o jogo não chega a 60 imagens por segundo. Isso é um
desvio, não um idioma; confira quando o Kof for atualizado.
[web/page.css](../web/page.css) move as estrelas em volta do jogo e transforma os ids escolhidos por
[ShakeScene.kf](../src/main/kof/sifuture/ShakeScene.kf) no clarão e no tremor da
página inteira. O canvas é mais alto que o campo: meteoros, tiros e explosões
continuam abaixo dele, enquanto o espaço termina na borda.

### Classes e estados em Kof

Uma **classe mutável** possui campos que mudam ao longo da partida. Um
**enum** representa um conjunto fechado de estados ou direções, permitindo
comparar valores do mesmo tipo. [State.kf](../src/main/kof/sifuture/game/State.kf#L3)
usa, por exemplo:

```kof
enum MatchPhase { Idle, Play, Pause, Result }
enum ShipPhase { Normal, Explosion, Restart, Hidden }
enum Direction { Left, Right, Up, Down }
```

`Ship.lastX` e `Ship.lastY` guardam a última direção pressionada como
`Direction`, escolhendo entre setas opostas. `ship.phase` é um campo explícito
da classe. O [idioma de classes](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/idioms/classes.md#L45)
ensina campos e construtor para esse estado; o
[Learn Kof 07](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/learn/07-classes-and-objects.md#L65)
explica a diferença em relação aos dados imutáveis.

Existe uma divergência documental no snapshot consultado. O
[training de tipos](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/language/types.md#L106)
ainda registra:

> Runtime representation: the constant name itself (String-backed).

A [referência de classes](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/docs/language-reference/classes.md#L149)
estabelece:

> **An enum value is a real instance (D-ENUM207, issue #207)**

[EnumIdentityE2ETest](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/kof-compiler/src/test/java/dev/kof/compiler/EnumIdentityE2ETest.java#L69)
confirma comparação entre valores do mesmo enum. As jornadas do jogo também
exercitam essas comparações em JVM e JS; o guia não ensina a descrição antiga
de strings como comportamento atual.

### Semente

Uma **semente** inicializa a sequência de números pseudoaleatórios.
`Game.start(seed)` chama `rng.seed(seed)` para repetir partidas em testes;
o jogo normal escolhe uma semente variável com `random.int(...)`.
**Experimento didático preservado:** troque a semente passada a `Game.start()`
no teste e compare as posições iniciais; repetir a mesma semente repete a
sequência. O experimento é uma orientação, sem nova execução atribuída aqui.

## Verificar o navegador

Uma **fixture** é uma entrada de teste que prepara uma situação determinística
usando modelo, desenho e controles reais.
Os botões que uma fixture acrescenta ao lado do jogo ficam em uma coluna com
`position: relative`. Sem isso, o fundo de arrasto da partida, que cobre a
página até o rodapé, recebe os cliques deles.

Instale as dependências npm fixadas, entre elas o Playwright, e o Chromium que
vem com essa versão do Playwright:

```bash
npm ci
npx playwright install chromium
```

Todas as jornadas abrem o navegador pela função `launch` de
`test/journeys/journey-browser.ts`: o Chromium do Playwright, em modo headless, sem
sessão gráfica e sem usar o Chrome do sistema. Ela também fixa a semente:
cada página recebe a mesma sequência de `crypto.getRandomValues`, de onde o
`random.int` do Kof tira a semente da partida, então a mesma partida se repete
em todas as rodadas. Cada versão do Playwright traz
uma versão própria do Chromium, então fixar o Playwright no `package.json`
fixa o navegador. Atualizá-lo pode mudar o desenho das capturas.

```bash
node test/journeys/browser.ts
node test/journeys/browser-controls.ts
node test/journeys/browser-meteor.ts
node test/journeys/browser-weapons.ts
node test/journeys/browser-stage.ts
node test/journeys/browser-subchief.ts
node test/journeys/browser-boss.ts
node test/journeys/browser-opening.ts
node test/journeys/browser-story.ts
node test/journeys/browser-ranking.ts
node test/journeys/browser-rival.ts
```

Cada script compila, serve em `127.0.0.1` numa porta livre e limpa navegador,
servidor e temporários. A aplicação e as fixtures são Kof. JavaScript e CSS da saída são gerados por Kof.
Playwright envia interações e o pngjs decodifica as capturas e os assets que as
conferências de sprites comparam.

`node test/journeys/browser.ts URL` aceita uma aplicação já servida. As jornadas
que aceitam `--kof CAMINHO` são `browser.ts`, `browser-controls.ts`,
`browser-meteor.ts`, `browser-weapons.ts` e `browser-rival.ts`.

| Percurso | Observações |
| --- | --- |
| `browser.ts` | Aplicação normal em 360/1200 px: créditos dentro da imagem, duração da história, entrada no menu, textos, guia fechado/aberto, foco, teclado, clique/toque e pausa; capturas em densidades 1/2. Para derrota, resultado e nova partida usa fixture com três colisões determinísticas. |
| `browser-controls.ts` | Contextos novos com ciclos de 30 ms: posição, sprites, arrasto por toque e mouse, dedo acima do teclado, pausa, segundo dedo no Especial, nenhuma seleção de texto, layout em 360 × 640 e 1200, nenhuma rolagem com a barra do navegador, aviso com o aparelho deitado e pausa automática, foco, clique/Tab e soltura. |
| `browser-meteor.ts` | Fixture do modelo real com um passo por clique: posição e quadros do meteoro atingido. |
| `browser-weapons.ts` | Pixels de itens, efeitos, lasers, blaster e nove quadros do especial; vida 4, indicador, pausa, teclas mantidas, recusas, cancelamento e ordens de soltura. Também abre a aplicação normal. |
| `browser-stage.ts` | Trilha, indicadores, sprites, percurso completo, resultado e redesenhos sem avanço. |
| `browser-subchief.ts` | Encontro, tiros, especial, explosão, pausa/retomada e repetição. |
| `browser-boss.ts` | Entrada, níveis, tiros, contatos, explosão, resultado e repetição. |
| `browser-opening.ts` | Abertura do Kof, links da abertura e dos créditos, toque em qualquer lugar que pula, imagens prontas antes da primeira. |
| `browser-story.ts` | As onze cenas da história: passos, frases digitadas, peças dos créditos iguais às letras reais, layout em 352 × 440, 360 × 640 e 1200, toques, teclas seguradas e pular de qualquer cena. |
| `browser-ranking.ts` | Tela Ranking, formulário e lista no resultado, links e respostas de um Worker local real. |
| `browser-rival.ts` | Rival de pontos: perseguição, cor, ultrapassagem, perda, chefe, primeiro lugar, nome longo e sem ranking. |

Esperar uma derrota espontânea não é um critério determinístico: coleta de
vida e evolução podem prolongar a tentativa. As três colisões preparadas
permitem verificar o encerramento e as duas confirmações do resultado.
Redesenhos sem avanço verificam a separação entre modelo e apresentação.

### Comparar capturas entre rodadas

As jornadas gravam capturas PNG em `.agent/tmp/` como evidência para pessoas
olharem. Elas não são teste: o que importa na tela é conferido por asserções
explícitas nas jornadas (sprites, posições, tamanhos, opacidade, textos). Não há
promessa de que duas rodadas gerem os mesmos pixels. Por exemplo, uma captura
logo depois de um evento de teclado pode ainda mostrar o quadro anterior, e um
botão tocado antes pode manter ou perder a aparência de `:hover` conforme o
tempo (issue #42).

`scripts/journey-pixels.ts` é uma ferramenta manual de diagnóstico, para quando
você quiser procurar diferenças visuais, por exemplo ao atualizar o Kof ou o
Playwright. Rode uma **rodada** (as dez jornadas, uma depois da outra) por
pasta de destino nova e compare as rodadas:

```bash
node scripts/journey-pixels.ts capture .agent/tmp/rodadas/a
node scripts/journey-pixels.ts capture .agent/tmp/rodadas/b
node scripts/journey-pixels.ts compare .agent/tmp/rodadas/a .agent/tmp/rodadas/b
```

O `capture` grava em `summary.txt` a versão do navegador, o código de saída de
cada jornada e a quantidade de capturas, guarda o log de cada jornada e copia
para `png/` só as capturas escritas naquela rodada; ele não apaga nada. O
`compare` confere os pixels RGB decodificados e o tamanho de cada captura, por
nome, e imprime, por exemplo, `runs=2 common=186 only_some=0 unstable=0`,
seguido do nome de cada captura instável (`unstable`) ou ausente de alguma
rodada (`only_some`). Ele sai com código diferente de 0 se houver alguma. Uma diferença é uma pista
para investigar, não uma falha: compare com rodadas do código sem mudança,
porque algumas capturas variam de uma rodada para outra.

Os testes das ferramentas em TypeScript verificam o comando do projeto, o
servidor do build, os lançadores dos sensores e o código de apoio das jornadas:

```bash
npm run test:tooling
```

O contrato local de infraestrutura de publicação fica no
[guia de CI](ci-e-publicacao.pt_BR.md#verificações-locais-de-infraestrutura).

## O que as verificações demonstram

Cada verificação demonstra uma coisa diferente. Os testes Kof em JVM e JS
exercitam o modelo; não demonstram UI gráfica em JVM/Native. Os percursos de
navegador exercitam o alvo JS no Chromium do Playwright; toque via CDP não
encerra o [aceite Android](jogar.pt_BR.md#android-e-limites-do-aceite). A
comparação com o vídeo histórico e a aprovação visual humana continuam
separadas da inspeção do agente e da automação.

Os registros de aceite de revisões anteriores estão preservados na tag
`agent-records-2026-12`: [controles](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/sifuture-controls.md),
[fase](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/stage-hud-result.md), [armas](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/background-items-weapons.md),
[soltura do especial](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/special-key-release.md),
[reinício de sprites](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/ship-meteor-reset.md) e
[créditos e guia](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/controls-guide.md). Cada um pertence à sua revisão. A
evidência de publicação está no [guia de CI](ci-e-publicacao.pt_BR.md#evidência-da-revisão-publicada).
