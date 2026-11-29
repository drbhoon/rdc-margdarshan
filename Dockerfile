# Margdarshan on hr.rdcc.ai (the rdc-hr-platform compose service "margdarshan").
# Listens on 3000 inside the private Docker network; nginx is the only way in.
FROM node:24-bookworm-slim AS deps
# openssl: Prisma's migration engine needs it.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
# npm install, not npm ci: package-lock.json is written on Windows and lacks
# Linux-only optional packages (@emnapi/*), which npm ci refuses outright.
# It still installs the locked versions. Same as the LMS image.
RUN npm install --no-audit --no-fund

FROM deps AS build
WORKDIR /app
COPY . .
# Next bakes basePath into the bundle at build time.
ARG BASE_PATH=""
ENV BASE_PATH=$BASE_PATH
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-bookworm-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
ENV NEXT_TELEMETRY_DISABLED=1
# next.config.ts is read again when the server starts, so the prefix must be
# there at runtime too.
ARG BASE_PATH=""
ENV BASE_PATH=$BASE_PATH
COPY package.json package-lock.json ./
COPY --from=deps /app/node_modules ./node_modules
RUN npm prune --omit=dev
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.config.ts /app/next.config.ts ./
COPY --from=build /app/scripts/start.sh ./scripts/start.sh
EXPOSE 3000
CMD ["sh", "scripts/start.sh"]
