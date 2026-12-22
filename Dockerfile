FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit --no-fund
FROM postgres:16-bookworm
COPY --from=build /usr/local/bin/node /usr/local/bin/node
RUN mkdir -p /backups && chown 1000:1000 /backups
ENTRYPOINT []
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY guide.mjs agents.mjs maintenance.mjs baseline.mjs migrate.mjs database.mjs server.mjs writing.mjs aggregate.mjs knowledge.mjs ai.mjs access.mjs library.mjs social.mjs storage.mjs flow.mjs convert.mjs content.mjs import-worker.mjs sample.md ./
COPY edition ./edition
COPY LICENSE THIRD_PARTY_NOTICES.txt ./
USER 1000:1000
CMD ["node","server.mjs"]

