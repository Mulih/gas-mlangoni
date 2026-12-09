# The API as one container. Built from this folder (backend/), so the same
# image runs on Railway today and on any other host that runs Docker later.

# Stage 1: compile TypeScript. Has the dev tools; thrown away afterwards.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json prisma7.config.ts ./
COPY prisma ./prisma
COPY src ./src
RUN npm run build

# Stage 2: what actually runs. Production packages and compiled code only.
FROM node:24-slim
# Prisma's migration engine needs OpenSSL, which the slim image leaves out
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
# The migrations and Prisma config are needed by `prisma migrate deploy`,
# which the host runs before each new version starts (railway.json)
COPY prisma7.config.ts ./
COPY prisma ./prisma
COPY --from=build /app/dist ./dist
# Don't run as root: a bug in the app can't then take over the container
USER node
EXPOSE 3000
CMD ["node", "dist/index.js"]
