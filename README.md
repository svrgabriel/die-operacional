# DIE Operacional

Quadro de investigações da DIE, para uma corporação BOPE de MTA (roleplay).

HTML, CSS e JavaScript puros, sem instalação: abra o `index.html` no navegador.

- As contas e as investigações ficam no `localStorage` de cada navegador. Para passar uma investigação a outra pessoa, use "Exportar" e "Importar".
- `js/auth.js` guarda só o hash (PBKDF2 com sal) das senhas iniciais. O login roda no navegador: organiza o acesso, mas não protege dados sigilosos.

## Mapas

A pasta `mapas/` é o marcador de perímetro, vindo do repositório [bope-marcador-de-mapas](https://github.com/svrgabriel/bope-marcador-de-mapas). Ele abre pela aba "Mapas", depois do login. Os mapas não ficam salvos: baixe a imagem antes de sair.

## Relatórios

A aba "Relatórios" (`js/relatorios.js`) cria relatórios de operação, investigação e plano, com textos, imagens do quadro e dos mapas e vídeos do YouTube. Eles ficam no IndexedDB de cada navegador. Para passar adiante, use "Exportar" ou o PDF.

### Compartilhar por link

"Compartilhar por link" cria um endereço e um código. Quem abre o link digita o código e só visualiza o relatório, sem login.

- O relatório é cifrado no navegador com o código (AES-GCM, `js/compartilhar.js`). O banco recebe só o texto cifrado, nunca o código.
- O banco é um Realtime Database do Firebase (plano grátis). O endereço dele fica em `js/config.js`; vazio, o botão não aparece.
- As regras do banco estão em `firebase-regras.json`. Cole em Realtime Database > Regras.
- O link mostra a versão do momento em que foi criado ou atualizado. Só o navegador que criou o link consegue atualizar ou desligar.
