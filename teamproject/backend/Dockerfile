FROM node:24-alpine
WORKDIR /app

COPY teamproject/engine.mjs teamproject/arcade.css teamproject/rooms.html teamproject/rooms.css teamproject/rooms.mjs ./teamproject/
COPY teamproject/backend/server.mjs teamproject/backend/rooms.mjs teamproject/backend/schema.sql ./teamproject/backend/

RUN mkdir /data && chown node:node /data
ENV HOST=0.0.0.0 PORT=8080 DB_PATH=/data/arcade.sqlite
USER node
EXPOSE 8080
CMD ["node", "teamproject/backend/server.mjs"]
