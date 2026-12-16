# AIStations: página, datos y conector en un solo contenedor. No instala nada: el proyecto no tiene dependencias.
FROM node:22-alpine

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8090 \
    AISTATIONS_DATA=/data \
    GOBERNANZA_DIR=/gobernanza

WORKDIR /app
COPY package.json index.html ./
COPY src ./src
COPY server ./server
COPY ejemplo ./ejemplo

# Los datos van en un volumen, fuera de la imagen. El proceso no es administrador.
RUN mkdir -p /data /gobernanza && chown node:node /data
USER node
VOLUME /data
EXPOSE 8090

HEALTHCHECK --interval=30s --timeout=4s --start-period=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/api/ping').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

CMD ["node", "server/server.js"]
