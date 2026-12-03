# Etapa 1: Compilación de la aplicación NestJS
FROM node:22-alpine AS builder

WORKDIR /app

# Dependencias necesarias para compilar módulos nativos (ej. bcrypt)
RUN apk add --no-cache python3 make g++

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json nest-cli.json ./
COPY src ./src

RUN npm run build && npm prune --omit=dev

# Etapa 2: Imagen de producción ligera
FROM node:22-alpine AS production

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY --from=builder --chown=node:node /app/package.json ./
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist

USER node

EXPOSE 3000

CMD ["node", "dist/main"]
