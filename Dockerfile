# Monte sua camisa: jogo + painel do diretor, sem dependências (Node 22 com SQLite embutido).
# O banco fica no volume /data.
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    PORT=3000 \
    DB_PATH=/data/treinos.db \
    TZ=America/Sao_Paulo
WORKDIR /app
COPY package.json server.js ./
COPY public ./public
COPY admin ./admin
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh && mkdir -p /data && chown node:node /data
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/saude').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# O entrypoint ajusta a pasta /data e roda o servidor como "node" (sem root).
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "--disable-warning=ExperimentalWarning", "server.js"]
