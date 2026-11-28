# syntax=docker/dockerfile:1
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build && npm prune --omit=dev --ignore-scripts

FROM node:24-alpine
ENV NODE_ENV=production WEIGHIN_DB=/data/weighin.db WEIGHIN_PORT=7744
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/skills ./skills
COPY LICENSE NOTICE ./
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 7744
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:7744/api/health || exit 1
CMD ["node", "dist/cli/index.js", "serve"]
