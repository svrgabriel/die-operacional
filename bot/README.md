# Bot do Discord do BOPE

Node.js com discord.js. Roda na Railway, pelo `Dockerfile` da raiz do repositório, e usa os mesmos dados do site da Corregedoria.

## Comandos

Todos abrem um formulário, menos `/make`, `/comandos`, `/foto` e `/upamento`, que não têm o que perguntar. Ao criar ou mudar um comando, atualize também `LISTA`, em `index.mjs`.

| Comando | Quem usa | O que faz |
|---|---|---|
| `/configurar canais`, `cargos`, `reuniao`, `fotos`, `advertencias`, `quantidade` | administrador | escolhe os canais e cargos que o bot usa |
| `/configurar upamento` | administrador | mostra o que está escolhido, com um botão para cada formulário: canais, boletim e quem promove; o cargo de cada patente; os cargos a mais de cada patente |
| `/upamento` | cargo "Pode promover" ou "Promove e rebaixa sem limite", só no canal escolhido | dá um link de 30 minutos, de uso único, para montar a lista de promoção no site |
| `/rebaixamento` | cargo "Pode rebaixar" ou "Promove e rebaixa sem limite" | o mesmo, para descer uma ou mais patentes. Configura em `/configurar rebaixamento`; sem canal próprio, usa os do upamento |
| `/make bate-ponto` | administrador | cria o canal `bate-ponto`, ou usa o que já existe, com os botões do ponto |
| `/painel` | administrador | põe o mesmo painel em outro canal |
| `/comandos corregedoria` | qualquer pessoa do servidor | lista os comandos e quem usa cada um, só para quem pediu |
| `/tag` | qualquer pessoa do servidor | pede a tag de recruta; o comando responde com a reação ✅ ou ❌, e a pessoa recebe todos os cargos escolhidos em Recruta e perde os de "Sai quando a tag é aprovada". O pedido respondido some do canal em 5 minutos |
| `/foto` | quem tem cargo na corporação | mostra o link da pessoa para enviar a foto pelo site. Com `usuario`, o comando pede a foto de alguém |
| `/ausencia` | militar | pede ausência de 3 dias ou mais; o comando responde por botão |
| `/licenca` | comando | registra a ausência de um militar, já aprovada |
| `/advertencia leve`, `media`, `grave` | comando | aplica a advertência, entrega os cargos escolhidos em `/configurar advertencias` e posta a mensagem no canal escolhido lá; a imagem fica só no site |
| `/desligamento` | comando | posta a mensagem de desligamento e, depois da confirmação, expulsa a pessoa do servidor. Não registra no site |
| `/blacklist` | comando | inclui na lista e posta um cartão com os dados e o banner `blacklist.png` |
| `/reuniao` | cargo "Pode marcar reuniões" | posta o aviso com ✅ e ❌ e manda a lista de faltas no privado |
| `/pontos` | cargo "Vê os pontos de todos" | mostra os pontos de um militar ou de todos e o ranking da semana (de segunda a domingo) ou do mês |
| `/pontos` | cargo "Mexe nas horas do ponto" | adiciona e remove horas, e zera os pontos de todos, com confirmação |

"Comando" é o cargo escolhido em `/configurar cargos`. Administradores também contam.

## Regras

- **Ponto:** só nas calls de patrulhamento. Quem sai da call com o ponto aberto, mesmo pausado, tem 5 minutos para voltar ou fechar. Depois ele fecha sozinho, com fim na hora da saída. Se o bot estava desligado, vale a última hora em que ele estava ligado. Pelo site vale o mesmo, porque o site manda o bot fazer. Só os pontos feitos no site com o bot desligado, ou por quem ele não achou no servidor, não conferem a call.
- **Horas à mão:** cada ajuste é um registro em `pontos`, com `ajuste` em milissegundos, quem fez e o motivo. Conta no dia em que foi feito.
- **Zerar:** os pontos vão para `corregedoria/pontosArquivo`, e dá para desfazer o último zeramento. Quem está em serviço continua, contando do zero. A conta dos 3 dias sem ponto não muda.
- **72 h sem ponto:** o aviso sai com 3 dias e repete a cada dia. Conta do último ponto, da volta da última ausência ou da primeira vez que o bot viu a pessoa com o cargo de militar, o que for mais recente.
- **Ausência:** mesmas regras do site. Sem resposta em 12 horas, vale como aprovada.
- **Reunião:** 15 minutos depois do horário, o bot confere quem está na call. Entram na lista os cargos esperados e quem confirmou, menos quem marcou ❌ ou está em ausência aprovada. Apagar o aviso cancela a reunião. Se o bot volta mais de 30 minutos depois da conferência, ele avisa que não conseguiu conferir.
- **Foto do recruta:** ao aprovar a tag, o bot manda o link no privado. Com o privado fechado, marca a pessoa no canal das fotos, com um botão que mostra o link só para ela. O responsável escolhido ou o comando confere, no Discord ou no site; aprovada, a foto sai no canal das fotos com nome, RG e responsável. Um lembrete depois de 24 horas. Numa troca, a foto e a mensagem antigas só somem quando a nova é aprovada. Sem o canal das fotos escolhido, nada disso acontece.
- **Promoção:** a ordem das patentes e as siglas do apelido ficam em `PATENTES`, em `regras.mjs`; a ordem se repete em `POSTOS`, em `corregedoria/js/sistema.js`. Quem promove escolhe a nova patente, uma ou várias acima; vem sugerida a próxima. O bot tira o cargo da atual, dá o da nova e os cargos a mais de todas as do caminho, e troca a sigla do apelido, tudo em um pedido só ao Discord. Os cargos a mais se somam. Cada um só promove para patentes abaixo da sua; administradores e "Promove e rebaixa sem limite" vão até Coronel. Quem está sem patente ou com duas não sobe. Vale na hora, e o bot confere tudo de novo ao receber a lista.
- **Rebaixamento:** usa a mesma página, o mesmo código e o mesmo histórico, com `baixar: true`. Quem rebaixa escolhe a nova patente e escreve o motivo de cada pessoa. Só vale para quem está abaixo da patente de quem usa. Saem os cargos a mais das patentes perdidas que a nova ou as de baixo não entregam. Sai um comunicado por pessoa.
- **Boletim:** um para cada patente nova da lista, com todos os que chegaram a ela. Quem veio de outra patente sai em boletim separado, porque o "De" muda. O cargo marcado no fim só notifica no primeiro.
- **Desfazer promoção:** na aba Promoções do site. Devolve a patente e o apelido e tira só os cargos a mais que aquela promoção deu. Não vale se a pessoa já mudou de patente depois.
- **Link do `/upamento`:** o site não pede login, então quem tem o link promove em nome de quem usou o comando. Um link novo cancela o anterior. Se o bot reinicia no meio de uma lista, ele a encerra em até 15 minutos e diz quem ficou de fora.
- **Posto na conta do site:** a promoção atualiza as contas de militar. As de corregedor, só o admin muda.
- **Conta:** o nome, o posto e o RG vêm do apelido, `[POSTO] Nome [RG]`. Se já existe conta no site com o RG, o bot usa essa; se não, cria uma sem senha. Para essa pessoa entrar no site, o admin usa "Trocar senha" em Contas.
- **Um servidor só:** o bot atende o primeiro servidor em que entrar. Ao ser removido, a configuração é apagada e ele passa para o outro, se já tiver sido convidado.

## Ordens do site

O site da Corregedoria manda o bot fazer no servidor o mesmo que os comandos, menos a `/tag` e o `/upamento`, que tem página própria (`corregedoria/upamento.html`). Desfazer promoção é uma ordem.

- O site grava a ordem em `corregedoria/ordens/<conta>/<id>`. O bot recebe na hora, por um canal aberto com o banco, e chama a mesma função do comando em nome do membro do Discord que é dono da conta. Depois grava a `resposta`, que o site mostra.
- O dono é o membro já ligado à conta ou, se ela nunca foi ligada, o único com o RG dela no apelido. O admin do site escolhe quem é na aba Configurações.
- **Quem pode:** o que os cargos da pessoa no Discord permitem. Comando, horas e configuração exigem também uma conta de corregedor ou o admin. O bot publica isso em `corregedoria/poderes`, as regras do banco recusam ordens de quem não pode, e o bot confere de novo antes de cumprir.
- **Uma vez só:** as regras deixam pegar cada ordem uma vez. Com mais de 1 minuto, ela não é cumprida. Se o bot não pega em 8 segundos, o site retira a ordem.
- `corregedoria/servidor` (membros, calls e reuniões) e `corregedoria/servidorAdmin` (canais, cargos e configuração) são cópias do que há no Discord, para o site mostrar as escolhas. Só quem precisa consegue ler.
- Ordem nova: entra em `ORDENS`, em `site.mjs`, e nos tipos de `ordens`, em `firebase-regras.json`.

## Arquivos

- `site.mjs`: as ordens do site.
- `index.mjs`: liga o bot e distribui comandos, formulários e botões.
- `ponto.mjs`, `pedidos.mjs`, `punicoes.mjs`, `reunioes.mjs`, `config.mjs`: cada parte.
- `fotos.mjs`: as fotos dos recrutas, do link à postagem.
- `upamento.mjs`: as promoções, do link ao boletim e ao desfazer.
- `regras.mjs`: contas de datas e horas. As de ausência e ponto repetem `corregedoria/js/sistema.js`; mude nos dois.
- `horas.mjs`: o menu do `/pontos`, o ranking, os ajustes e o zeramento.
- `atos.mjs` e `imagens.mjs`: as imagens, desenhadas com o código do site (`corregedoria/js/atos.js`) em um processo à parte, para não ocupar memória o tempo todo.
- `banco.mjs`: login e acesso ao banco. O bot entra com a conta `bot`, criada pelo admin no site com acesso de corregedor. As regras do banco dão a essa conta o que o bot precisa e nada da DIE. A configuração e o que está em andamento ficam em `corregedoria/bot`.

## Variáveis, na Railway

- `DISCORD_TOKEN`: o token do bot, da página Bot do painel do Discord. A mesma página precisa ter "Server Members Intent" ligado.
- `BOT_SENHA`: a senha da conta `bot` no site da Corregedoria.

Nenhuma das duas pode ir para o repositório, que é público. Cada mudança na `main` faz a Railway publicar o bot de novo.
