FROM node:22-alpine AS build
WORKDIR /app/web

COPY web/package.json web/package-lock.json ./
RUN npm ci

COPY web/ ./
RUN npm run build

FROM node:22-alpine AS final
WORKDIR /app/web

ENV NODE_ENV=production \
    TZ=America/Sao_Paulo

# proxy_pool.py / fetch scripts remain runnable inside the image.
RUN apk add --no-cache python3 tzdata

COPY --from=build /app/web ./

EXPOSE 3000
ENTRYPOINT ["npm", "run", "start"]