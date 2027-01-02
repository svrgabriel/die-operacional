# Bot do Discord (pasta bot/). Fica na raiz porque a Railway procura aqui e porque o bot usa os desenhos do site da Corregedoria.
FROM node:24-alpine
ENV NODE_ENV=production NODE_OPTIONS=--max-old-space-size=128
WORKDIR /app/bot
COPY bot/package.json bot/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY corregedoria/js/atos.js corregedoria/js/infracoes.js ../corregedoria/js/
COPY corregedoria/fonts ../corregedoria/fonts
COPY corregedoria/img/emblema.webp ../corregedoria/img/
COPY bot/*.mjs bot/blacklist.png ./
USER node
CMD ["node", "index.mjs"]
