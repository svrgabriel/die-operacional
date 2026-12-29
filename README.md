# DIE Operacional

Quadro de investigações da DIE, para uma corporação BOPE de MTA (roleplay).

HTML, CSS e JavaScript puros, sem instalação. No ar pelo GitHub Pages; é preciso internet para entrar.

## Dados da equipe

Investigações, relatórios e ícones enviados são os mesmos para todos e mudam ao vivo.

- **Login:** contas `admin` e `membrodie` no Firebase Authentication (`js/auth.js`). As senhas não ficam no site nem no repositório. Só o admin exclui investigações e relatórios.
- **Banco:** Realtime Database, em `equipe/` (`js/equipe.js`). As regras estão em `firebase-regras.json`: só essas duas contas leem e escrevem.
- **Configuração:** `js/config.js` tem o endereço do banco e a chave de API da Web. Os dois são públicos por natureza; quem protege são o login e as regras.
- **Primeiro envio:** na primeira entrada, o admin manda para o banco o que estava salvo no navegador dele. O original continua guardado naquele navegador.

## Mapas

A pasta `mapas/` é o marcador de perímetro, vindo do repositório [bope-marcador-de-mapas](https://github.com/svrgabriel/bope-marcador-de-mapas). Ele abre pela aba "Mapas", depois do login. Os mapas não ficam salvos: baixe a imagem antes de sair.

## Relatórios

A aba "Relatórios" (`js/relatorios.js`) cria relatórios de operação, investigação e plano, com textos, imagens do quadro e dos mapas e vídeos do YouTube. Para passar a alguém de fora da equipe, use o link com código ou o PDF.

### Compartilhar por link

"Compartilhar por link" cria um endereço e um código. Quem abre o link digita o código e só visualiza o relatório, sem login.

- O relatório é cifrado no navegador com o código (AES-GCM, `js/compartilhar.js`). O banco recebe só o texto cifrado, nunca o código.
- O banco é um Realtime Database do Firebase (plano grátis). O endereço dele fica em `js/config.js`.
- As regras do banco estão em `firebase-regras.json`. Cole em Realtime Database > Regras.
- O link mostra a versão do momento em que foi criado ou atualizado. Qualquer membro da equipe consegue atualizar ou desligar.
