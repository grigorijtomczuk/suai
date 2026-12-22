FROM node:22-bookworm-slim
WORKDIR /kvartal
COPY app/package*.json app/
RUN cd app && npm ci --omit=dev
COPY app/src app/src
COPY app/public app/public
COPY app/delivery app/delivery
COPY db/schema db/schema
COPY db/seed db/seed
COPY db/synchronization db/synchronization
CMD ["node","app/src/server.mjs"]
