# Bot pessoal: Node puro, sem dependência externa. Roda como usuário sem privilégio, dados no volume /dados.
FROM node:22-alpine
WORKDIR /app
COPY src ./src
COPY scripts ./scripts
RUN mkdir -p /dados && chown node:node /dados
USER node
ENV PASTA_DADOS=/dados
EXPOSE 8787
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:8787/saude >/dev/null || exit 1
CMD ["node", "src/index.mjs"]
