FROM node:20-alpine AS base
WORKDIR /app

COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

RUN npm install --workspace=@sanmartin/shared --workspace=@sanmartin/api

COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

RUN npm run build -w @sanmartin/shared && npm run build -w @sanmartin/api

ENV NODE_ENV=production
EXPOSE 4000
CMD ["node", "apps/api/dist/server.js"]
