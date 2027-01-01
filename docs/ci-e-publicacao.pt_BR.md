# CI e publicação

[English](ci-e-publicacao.md) | [Português (Brasil) — pt-BR](ci-e-publicacao.pt_BR.md)

**CI** é a integração contínua: verificações automáticas aplicadas a cada
alteração recebida. A publicação entrega o site aprovado pelo fluxo.

[Voltar à apresentação do projeto](../README.pt_BR.md) ·
[Desenvolvimento local](desenvolvimento.pt_BR.md) ·
[Como jogar](jogar.pt_BR.md)

Este guia concentra distribuição, verificações, construção do site e recuperação
quando uma etapa falha. O [fluxo configurado](https://github.com/renanfranca/kof-sifuture/actions/workflows/kof-ci-and-pages.yml)
permite acompanhar as execuções no GitHub.

## Revisão e artefatos

Uma **revisão** é um estado do repositório identificado por seu commit.
**SHA** é o identificador completo desse commit usado nos registros abaixo.
Um **artefato** é um conjunto de arquivos guardado por uma execução para
outra etapa consumir ou para reproduzir a entrega. Um **job** é uma etapa do
fluxo executada pelo GitHub Actions. Um **workflow** descreve esse fluxo;
as dependências entre jobs determinam
quais resultados precisam estar aprovados antes da próxima etapa.

## Checks

Um **check** é o resultado visível de uma verificação da revisão. Neste fluxo,
os testes de regras têm um check para JVM e outro para JS.

O workflow [Kof CI and GitHub Pages](../.github/workflows/kof-ci-and-pages.yml) executa em todo **PR destinado a `main`** e todo **push em `main`**, inclusive alterações apenas em documentação ou assets. Os checks **Kof tests (jvm)** e **Kof tests (js)** executam separadamente o comando completo `node scripts/kof-tests.mjs --target ALVO`. A matriz usa `fail-fast: false`: a falha de um alvo não cancela o outro e impede build e publicação. A descoberta recursiva inclui novas suítes aninhadas. Eles rodam pelo Node.js 24 instalado pelo `actions/setup-node` travado por SHA.

O check **Ranking Worker** usa o mesmo Node.js 24 travado. Dentro de `ranking-worker/`, ele instala as dependências próprias do Worker com `npm ci`, confere os tipos e roda os testes dentro do `workerd`, o runtime que a Cloudflare usa. Não precisa da distribuição de Kof. O jogo publicado usa o Worker, então uma falha aqui impede a publicação dos dois; o build em si não espera por ele. A mutação dele roda só na verificação local.

Esse CI não executa os testes das ferramentas nem as jornadas de navegador, e não instala Playwright nem navegadores. O build do Pages usa o mesmo Node.js 24 travado.

Os testes JS usam o engine embarcado, conforme o [treinamento de alvos Kof](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/reference/targets.md#L135):

> ES Modules 2022+ via embedded GraalJS (KofJsRunner) — no Node.js

O [capítulo de testes do Learn Kof](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/learn/23-testing.md#L42) registra:

> Each test runs **in isolation** (one failing does not interrupt the others).

Essa regra trata dos casos dentro de uma invocação Kof. A matriz do workflow preserva adicionalmente a independência entre JVM e JS. Ela não demonstra o funcionamento da interface publicada no navegador.

## Uma distribuição por resolução

[`scripts/kof_ci.sh`](../scripts/kof_ci.sh) é um helper Bash com três operações. Requer Bash, `gh` autenticado, `jq`, `curl`, `sha256sum` e `tar`.

- `resolve BUNDLE SHA [VERSION_FILE]`: lê a versão fixada em [`.kof-version`](../.kof-version) (ou no argumento opcional `VERSION_FILE` / `KOF_VERSION_FILE`), percorre todas as páginas de releases de `KofLang/Kof4j`, exclui `draft: true`, consulta os assets só da release que lista o arquivo esperado e escolhe o único arquivo oficial Linux x86_64 correspondente a essa versão exata. Uma release `prerelease: true` é aceita quando sua versão exata está explicitamente fixada. Exige seu `SHA256SUMS`, exatamente uma entrada válida para o nome do arquivo, digest correto e tag resolvida até um commit, inclusive tags anotadas. Ausência, erro ou ambiguidade encerram a execução sem recorrer a outro compilador.
- `install BUNDLE DIRETORIO SHA`: valida a revisão SiFuture do manifesto, confere novamente checksum e digest, extrai em diretório novo e valida `VERSION`, `kof version` e JVM embarcada. Em Actions, grava `KOF` em `GITHUB_ENV`; localmente, retorna JSON com o caminho do launcher.
- `check-main OWNER/REPOSITORY SHA`: consulta o commit atual de `main` e retorna `fresh: true` ou `false`. Um SHA superado produz diagnóstico explícito e pula a publicação. Falha de API ou resposta inválida retorna erro; nunca autoriza deploy.

A distribuição é completa, conforme o [treinamento de instalação](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/distribution/install.md#L13):

> The official package contains: compiler, CLI, runtime, stdlib, tooling, editor
> support, embedded OpenJDK and documentation.

Por isso o CI instala o pacote oficial e exige a JVM embarcada, usando seu launcher por `KOF`. Não usa JAR avulso, compilação do checkout Kof ou cache de compilador. O job produtor transfere o arquivo original, `SHA256SUMS` e `manifest.json` em `kof-RUN_ID-TENTATIVA`. Testes e build baixam o nome recebido pelo output desse produtor e não consultam releases novamente.

O manifesto, logs e resumos registram versão, release e tag, commit completo Kof, ID/nome/URL do arquivo, SHA-256 verificado e SHA completo SiFuture. Todos os checkouts usam explicitamente `github.sha`; em PR, essa é a revisão de merge testada pelo evento. Os logs de cada alvo e do build ficam nos respectivos jobs e em artefatos separados, retidos por 30 dias.

## Atualização do site

O site oficial é **[Jogar SiFuture](https://renanfranca.github.io/kof-sifuture/)**.
Após cada merge em `main`, o workflow publica automaticamente a nova versão
neste mesmo endereço quando os testes, o build e a publicação terminam com
sucesso. A URL permanece a mesma; seu conteúdo é atualizado.

O merge produz um push em `main`, observado pelo workflow. O
[build](../.github/workflows/kof-ci-and-pages.yml#L118) exige testes aprovados:

```yaml
  build-pages:
    name: Build complete Pages site
    if: ${{ github.event_name == 'push' && github.ref == 'refs/heads/main' }}
    needs: [resolve-kof, test]
```

`needs` faz o build esperar a distribuição e ambos os alvos de teste.
A [publicação](../.github/workflows/kof-ci-and-pages.yml#L222) depende do build
e da [publicação do ranking](#publicacao-do-ranking):

```yaml
  deploy-pages:
    name: Publish current main
    if: ${{ github.event_name == 'push' && github.ref == 'refs/heads/main' }}
    needs: [build-pages, deploy-ranking]
```

Antes de publicar, [check-main](../scripts/kof_ci.sh#L185) compara a revisão:

```bash
if [[ "$current" == "$tested_sha" ]]; then
    fresh=true
    printf 'Current main: %s; publication eligible\n' "$tested_sha" >&2
else
    printf 'Superseded: tested %s; current main %s; publication skipped\n' "$tested_sha" "$current" >&2
fi
```

Somente `fresh=true` autoriza o passo de deploy. Se outro commit já avançou
`main`, a execução superada pula a publicação. Portanto, um merge inicia o
fluxo, mas não promete que toda revisão intermediária substituirá o site.

Antes da primeira publicação, habilite **Settings → Pages → Source: GitHub Actions**. O workflow usa `actions/configure-pages` com `enablement: false`: Pages desabilitado faz o deploy falhar e deve ser corrigido nas configurações do repositório. O endereço oficial é [https://renanfranca.github.io/kof-sifuture/](https://renanfranca.github.io/kof-sifuture/).

Somente push em `main`, após ambos os checks aprovados, executa o build existente em diretório novo e vazio. `actions/upload-pages-artifact` recebe a raiz da saída inteira: HTML, módulos, runtimes e assets conservam os caminhos relativos. Não há uma pasta extra `kof-sifuture` dentro do pacote; o prefixo `/kof-sifuture/` pertence à URL de Pages. O [Learn Kof JS](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/learn/37-kofjs.md#L54) descreve esse modelo:

> `kof build --target=js` generates `index.html` + modules: serve the
> folder as a static web application (any HTTP server).

Os jobs comuns têm somente `contents: read`. Apenas o deploy recebe `pages: write` e `id-token: write`, entra no ambiente `github-pages` e expõe a URL publicada. PRs não entram nesse ambiente nem produzem artefato Pages.

O deploy inteiro mantém o grupo fixo `kof-sifuture-pages`, com `cancel-in-progress: false` e `queue: max`. Dentro dele, `check-main` compara o SHA construído com o `main` atual imediatamente antes de `actions/deploy-pages`. A [documentação de concorrência](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency) explica que a fila segue a chegada à exclusividade, que pode diferir da ordem dos commits. Assim, um build antigo concluído depois ou reexecutado pula publicação. Se `main` avançar durante um deploy já iniciado, a exclusividade continua até ele terminar; a publicação nova precisa aguardar e não pode ser substituída ao final pela antiga.

<a id="publicacao-do-ranking"></a>

### Publicação do ranking

O job **Publish the Ranking Worker** roda antes da publicação do jogo, depois que
os testes, as verificações do Worker e o build do jogo passam. Ele aplica as
migrações pendentes no banco D1 da internet e então publica o Worker com a
configuração `production` do [wrangler.toml](../ranking-worker/wrangler.toml). Se
um dos passos falhar, o jogo não é publicado e o site atual continua. O job usa a
mesma regra `check-main`, então uma revisão antiga nunca substitui um Worker mais
novo. O Worker já está atualizado quando o jogo começa a ser publicado: uma mudança
nele precisa continuar funcionando com o jogo que ainda está no site.

O build do jogo recebe `--ranking --ranking-address` com o endereço público do
Worker. Para desligar o ranking no site, remova as duas opções.

O job roda no ambiente `cloudflare-ranking`, que só aceita a `main`. Ele guarda o
segredo `CLOUDFLARE_API_TOKEN`, uma chave limitada a uma conta e com permissão
para editar Workers e D1, e a variável `CLOUDFLARE_ACCOUNT_ID`. Só os dois passos
de publicação recebem a chave.

## Diagnóstico, reprodução e reexecução

Consulte primeiro **Resolve verified Kof** para erros de API, seleção, tag e integridade; depois o check do alvo para instalação/testes, **Build complete Pages site** para build e artefato, e **Publish current main** para Pages/freshness/deploy. Falhas anteriores ao deploy preservam o site existente. Falhas de deploy permanecem visíveis; não são registradas como publicação bem-sucedida.

### Reproduzir uma distribuição

Para reproduzir exatamente uma distribuição selecionada, baixe o artefato `kof-...` indicado pelo job produtor, extraia seu conteúdo para um diretório e use o SHA do manifesto:

```bash
bundle=/caminho/para/bundle
sha=$(jq -r .sifuture_sha "$bundle/manifest.json")
scratch=$(mktemp -d)
installation=$(bash scripts/kof_ci.sh install "$bundle" "$scratch/installation" "$sha")
export KOF=$(jq -r .kof <<< "$installation")
node scripts/kof-tests.mjs --target jvm
node scripts/kof-tests.mjs --target js
node scripts/kof-project.ts build --output "$scratch/site"
```

Execute esses comandos num checkout desse mesmo SHA. Alternativamente, passe `--kof "$KOF"` aos comandos existentes. Para fazer uma nova resolução local, use `bash scripts/kof_ci.sh resolve "$scratch/bundle" "$(git rev-parse HEAD)"`; o destino ainda não pode existir. A resolução local também exige acesso autenticado de leitura ao GitHub.

### Reexecutar jobs

**Re-run failed jobs** reutiliza os outputs dos produtores bem-sucedidos, inclusive o nome do bundle ou pacote Pages original; o consumidor não calcula o nome usando sua nova tentativa. **Re-run all jobs** executa uma nova resolução e repete os testes e build com ela. Se os artefatos expiraram, reexecute todos os jobs; não substitua manualmente o compilador. Reexecutar um deploy antigo não restaura um site antigo: a atualização de `main` continua sendo obrigatória.

### Verificações locais de infraestrutura

As verificações locais de infraestrutura ficam em [`tests/ci-contract.sh`](../tests/ci-contract.sh), com fixtures JSON e executáveis Bash para as APIs e downloads. O `npm run check` as executa quando muda o workflow, um script ou um arquivo delas; `bash tests/ci-contract.sh` as executa a qualquer momento e precisa de `npm install` e `jq`. Elas não fazem parte do workflow. O [registro de validação](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/kof-ci-and-pages.md) distingue simulações locais, execução real do compilador e pendências de produção.

O aceite de uma revisão publicada precisa identificar a execução, o SHA e o navegador, e verificar carregamento, módulos/runtimes, sprites, início, movimento, pausa/continuação e retorno. Registre automação e aceite manual separadamente, na descrição do pull request. Os resultados anteriores listados abaixo pertencem às revisões indicadas e não validam automaticamente uma publicação posterior.

## Evidência da revisão publicada

As publicações anteriores têm registros de aceite preservados na tag
`agent-records-2026-12`: o [registro inicial do CI](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/kof-ci-and-pages.md)
(primeira publicação, 03/10/2026), o [registro do boss](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/boss-pages-publication.md)
(06/10/2026), o [registro de créditos](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/controls-guide.md) (08/10/2026) e o
[registro de controles](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/sifuture-controls.md). Neste último, o
[workflow 37949665153](https://github.com/renanfranca/kof-sifuture/actions/runs/37949665153) publicou
`5609febbc76cc2dd5d0f52c90349dae3ef1f5057` em 09/10/2026, e o site publicado
conferiu com o artefato do CI nos 113 arquivos. Cada registro pertence à sua
revisão e conserva suas próprias lacunas.

Cada evidência tem seu alcance. Testes JS do CI usam o engine embarcado; eles
não abrem um navegador. Um HTTP 200 ou uma comparação de arquivos não prova
interação. Um percurso automatizado público não substitui aprovação visual
humana, nem aceite em Android físico.
