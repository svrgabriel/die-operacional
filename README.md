# DIE Operacional

Site da DIE, corporação BOPE do Legacy RP (Multi Theft Auto).

| Página | Arquivo |
|---|---|
| Página inicial, com o menu | `index.html` |
| Operacional: investigações, mapas e relatórios, com login | `operacional.html` |
| Registrar QRA, com login | `registrar-qra.html` |
| Inscrição, sem login | `inscricao.html` |
| Corregedoria, um site à parte (veja abaixo) | `corregedoria/` |
| Bot do Discord, que roda na Railway | `bot/` e `Dockerfile` |

O Operacional ficava em `index.html`. Os links de relatório antigos (`/#relatorio=...` e `/#quadro=...`) continuam valendo: a página inicial os encaminha para `operacional.html`. Não remova esse trecho. O visual da página inicial fica em `css/portal.css`.

HTML, CSS e JavaScript puros, sem instalação. No ar em https://die-bope.web.app (Firebase Hosting) e em https://svrgabriel.github.io/die-operacional/ (GitHub Pages); é preciso internet para entrar.

## Quem faz o quê

| | Conteúdo próprio | Conteúdo compartilhado | Contas |
|---|---|---|---|
| **Admin** | cria, edita e exclui; vê o dos membros, sem editar | cria, exclui e escolhe quem participa | cria, exclui, troca senha e cargo |
| **Membro** | cria, edita e exclui | vê e edita onde foi adicionado | não acessa |
| **Aluno** | não tem | só visualiza onde foi adicionado | não acessa |
| **Militar** | não tem | não acessa | não acessa |

Quem garante isso são as regras do banco (`firebase-regras.json`), não só a tela.

## Dados

- **Login:** Firebase Authentication (`js/auth.js`). As contas são criadas pelo admin no botão "Contas" (`js/contas.js`). As senhas não ficam no site nem no repositório.
- **Banco:** Realtime Database, em `die/` (`js/equipe.js`): `pessoal/` guarda o conteúdo próprio, `comp/` o compartilhado e `contas/` os cargos. As imagens ficam em `equipe/img/`.
- **Configuração:** `js/config.js` tem o endereço do banco e a chave de API da Web. Os dois são públicos por natureza; quem protege são o login e as regras.
- **Passagem do formato antigo:** na primeira entrada do admin, o que estava em `equipe/docs` é copiado para o conteúdo compartilhado, com `membrodie` adicionado. O original continua no banco, sem mudanças.

## Registrar QRA

`registrar-qra.html` (`js/registro.js`) usa as mesmas contas. Todos os cargos registram, em dois tipos: apreensão (indivíduo julgado e encarcerado) e alvo de interesse (investigação ou uso futuro; no código e no banco, `individuo`). O alvo de interesse não tem artigos nem foto do bolso. Admin e membros consultam os registros, e só o admin edita e exclui. Fotos e dados já colocados em quadros e relatórios não mudam com a edição. O militar não entra no Operacional.

No Operacional, a aba "Registrar QRA" abre essa mesma página ali dentro, e a aba "Registrados" mostra a mesma lista (`js/registrados.js`), e "+ Foto dos registrados" põe a foto do rosto em quadros, com a ficha preenchida, e em relatórios. Em "Trocar foto", no quadro, dá para colar, escolher dos registrados (com a opção de puxar nome, RG, telefone, placa e modelo para a ficha) ou enviar um arquivo. A foto é copiada: excluir o registro não a tira de lá.

Itens ilícitos, afiliação, observação e telefone (só no alvo de interesse, "000-000") são opcionais. A data vem preenchida com o dia de hoje e só é gravada quando alguém a troca; sem ela, vale o dia do registro. As regras aceitam campos novos de texto curto em `die/registros/`. A lista pesquisa em tudo, por tipo e em cada campo, com um campo de texto para cada um; o que for preenchido vale junto. As sugestões de artigos ficam em `js/artigos.js`. As regras de quais artigos não somam com os roubos ficam em `NAO_SOMAM`, no mesmo arquivo. Cada item ilícito é gravado como texto, com a quantidade na frente ("2x AK-47"). No banco, os dados ficam em `die/registros/` e as fotos em `die/registrosFotos/`. `registrar-apreensao.html` só encaminha para o endereço novo.

No alvo de interesse, "Completar informações não preenchidas" põe "N/A" no QRA e no RG vazios e uma imagem com interrogação no lugar da foto do rosto, para completar depois. As regras só aceitam RG "N/A" nesse tipo.

"Veja como criar um registro", abaixo da escolha do tipo, abre a ajuda, escrita em `registrar-qra.html`, com as fotos `img/exemplo-*.webp`. Ao mudar um campo do formulário, mude também a ajuda.

O registro que não foi enviado fica como rascunho, com fotos, no IndexedDB do navegador (`die-rascunhos`), um por conta. Ao abrir a página, dá para continuar ou descartar. Ele não passa pelo banco, então não aparece em outro computador. A edição de um registro não gera rascunho. "Limpar Campos" apaga também o rascunho e não aparece na edição.

## Integrantes

A página inicial mostra a lista de integrantes a qualquer visitante, sem login. O admin edita no Operacional, no botão "Integrantes" (`js/integrantes.js`). Fica em `die/integrantes`: cada grupo é um texto com um nome por linha. Enquanto o admin não salvar, vale a lista `PADRAO` desse arquivo.

## Inscrição

O admin cuida de tudo no Operacional, no botão "Inscrições" (`js/inscricoes.js`): monta o formulário do zero ou de um modelo salvo, abre com data e horário de encerramento (sempre no horário de Brasília), fecha antes se quiser e avalia o que chegou. O candidato usa `inscricao.html` (`js/inscricao.js`), sem conta.

- `die/inscricao` guarda o formulário e o prazo (`fecha`). As regras só entregam o formulário e só aceitam envio antes do prazo, pelo relógio do Firebase. Fechar agora é pôr o prazo no momento atual.
- `die/inscricoesModelos` guarda os modelos. Só o admin lê.
- `die/inscricoes/<protocolo>` guarda cada inscrição, com o texto da pergunta junto da resposta: mudar o formulário não altera as recebidas. Só o admin lê as respostas.
- O aviso do Discord e os contatos dos responsáveis ficam escritos em `inscricao.html`. A consulta usa a mesma lista de contatos quando a inscrição foi aprovada ou não foi encontrada.
- O protocolo tem 12 números sorteados. Com ele, qualquer pessoa lê só a situação (em análise, aprovada ou reprovada). O número também fica no navegador do candidato (`die.protocolo`).

## Mapas

A pasta `mapas/` é o marcador de perímetro, vindo do repositório [bope-marcador-de-mapas](https://github.com/svrgabriel/bope-marcador-de-mapas). Os mapas ficam salvos no banco (`js/mapas.js`). Uma imagem copiada, colada com Ctrl+V, vira um mapa novo.

## Relatórios

A aba "Relatórios" (`js/relatorios.js`) cria relatórios de operação, investigação e plano, com textos, imagens do quadro e dos mapas e vídeos do YouTube. Para passar a alguém de fora da equipe, use o link com código ou o PDF.

### Compartilhar por link

"Compartilhar por link" cria um endereço e um código. Quem abre o link digita o código e só visualiza o relatório, sem login.

- O relatório é cifrado no navegador com o código (AES-GCM, `js/compartilhar.js`). O banco recebe só o texto cifrado, nunca o código.
- O banco é um Realtime Database do Firebase (plano grátis). O endereço dele fica em `js/config.js`.
- As regras do banco estão em `firebase-regras.json` e são publicadas sozinhas (veja abaixo).
- O link mostra sempre a versão atual: o navegador de quem criou publica de novo, com o mesmo código, alguns segundos depois de cada mudança. Com o site dessa conta fechado, a mudança sai na próxima entrada.
- Um quadro dentro de um relatório acompanha a investigação: o bloco guarda o conteúdo do quadro e a imagem é desenhada na hora.

## Corregedoria

A pasta `corregedoria/` é outro site, em https://corregedoria-bope.web.app: página inicial com a tabela de advertências (`index.html`) e o sistema (`sistema.html`). Usa o mesmo banco, em `corregedoria/`, e não lê nem grava nada da DIE.

- **Contas:** separadas das da DIE. Só o admin é o mesmo, com a mesma senha. O admin cria as contas e é o único que apaga blacklist e advertências. O corregedor cuida dos registros de todos. O militar bate o próprio ponto, pede ausência e vê as próprias advertências.
- **Ausência:** mínimo de 3 dias. `situacao` só muda quando alguém responde; em `analise` há mais de 12 horas, vale como aprovada (`sitAusencia`). As regras não aceitam resposta depois disso.
- **Ponto:** `pontos/<conta>/<id>` tem início, fim e pausas, sempre com a hora do Firebase. `emServico/<conta>` aponta o ponto aberto e `ultimo/<conta>` guarda a hora do último, para a lista de quem está há 72 h sem ponto.
- **Advertências:** `advertencias/<conta>`, ou `advertencias/externo` quando o RG não é de nenhuma conta. A tabela fica em `js/infracoes.js`.
- **Tags:** pedir e aprovar é só no Discord, pelo bot, que grava em `tags/<id>` (`criado`, `nome`, `rg`, `discord`, `situacao`, `por`, `origem`). O site só mostra, e as regras não deixam ninguém gravar por ele.
- **Fotos:** `foto.html#<código>` é a página em que o recruta envia a foto, sem conta. O bot cria o código, só daquela pessoa, e recebe o envio. `fotos/<id do Discord>` é a ficha sem a imagem; `fotosImg` e `fotosNova` guardam a foto aprovada e a que está em conferência, e só são baixadas ao abrir. O navegador reduz cada foto para perto de 110 KB. Detalhes em `bot/README.md`.
- **Promoções:** `upamento.html#<código>` é a página aberta pelo link do `/upamento` ou do `/rebaixamento`, sem conta, em que se monta a lista. `upamento/<código>` é o que ela lê, `upamentoEnvio/<código>` o que ela manda, e `promocoes/` o histórico, com "Desfazer" na aba Promoções do Sistema. Detalhes em `bot/README.md`.
- **Ao vivo:** as listas do Sistema se atualizam sozinhas (`Vivo`, em `js/base.js`), sem apagar o que está sendo digitado. Cada tela abre até 3 canais com o banco, e o plano grátis aceita 100 ao mesmo tempo, somando com a DIE.
- **Imagens:** desenhadas no navegador (`js/atos.js`).
- **Ordens para o bot:** blacklist, advertência, ausência, licença, ponto, horas, reunião, desligamento e configuração passam pelo bot, que faz no Discord o mesmo que o comando (`ordem`, em `js/sistema.js`). Cada um só manda o que os seus cargos no Discord permitem. Sem o bot, a maioria ainda pode ser registrada só no site. Detalhes em `bot/README.md`.
- **Bot do Discord:** fica em `bot/`, com README próprio. Lê e grava nos mesmos lugares, com a conta `bot`. Cada registro tem `origem`: `site` ou `bot`. Militares sem conta no site ganham uma, sem senha, no primeiro uso do bot.

## Publicação

Cada mudança na `main` vai sozinha para os dois endereços. O GitHub Pages publica por conta própria; o Firebase, por `.github/workflows/site-firebase.yml`, com a mesma chave das regras do banco (veja abaixo). O resultado aparece na aba Actions. Se falhar antes do último passo, a versão anterior continua no ar.

- Os dados são os mesmos nos dois, mas o que fica no navegador não passa de um para o outro: login, rascunho de registro e protocolo salvo.
- O endereço do GitHub continua valendo por causa dos links de relatório já enviados. Não desative.
- O README, as regras, o bot e os arquivos que começam com ponto não vão para o Firebase. A pasta `corregedoria/` vai só para o endereço dela.

## Regras do banco

Quando `firebase-regras.json` muda na `main`, o GitHub publica as regras no Firebase (`.github/workflows/regras-firebase.yml`). Mude sempre o arquivo, não o console do Firebase: a próxima publicação apaga o que foi colado lá.

- A chave fica só no secret `FIREBASE_CHAVE` do repositório, nunca nos arquivos. Ela é gerada no Firebase em Configurações do projeto > Contas de serviço e dá acesso total ao banco e às contas.
- O resultado aparece na aba Actions. Se o Firebase recusar as regras, as anteriores continuam valendo.
