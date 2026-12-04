# Etapa 1: Construcción de aplicación NestJS
FROM node:22-alpine AS builder
WORKDIR /app

# Dependencias necesarias para compilar módulos nativos (ej. bcrypt)
RUN apk add --no-cache python3 make g++ openssl

COPY package*.json ./
COPY prisma ./prisma
ENV DATABASE_URL="postgresql://postgres:postgrespassword@localhost:5432/transporte_colombia?schema=public"
ENV DIRECT_URL="postgresql://postgres:postgrespassword@localhost:5432/transporte_colombia?schema=public"
RUN npm ci

COPY tsconfig.json nest-cli.json ./
COPY src ./src
RUN npm run prisma:generate && npm run build && npm prune --omit=dev --ignore-scripts

# Etapa 2: Imagen liviana de producción
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY --from=builder --chown=node:node /app/package.json ./
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/src/generated/prisma ./dist/generated/prisma

USER node

EXPOSE 3000
CMD ["node", "dist/main"]
