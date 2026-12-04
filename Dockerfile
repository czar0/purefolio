# Purefolio — self-hosted container.
# The app builds for the Cloudflare Workers runtime; wrangler runs that same
# runtime (workerd) locally, so the container behaves like the hosted app.
FROM node:22-alpine AS build
WORKDIR /app
RUN npm i -g bun
COPY package.json bun.lock* ./
RUN bun install
COPY . .
RUN PUREFOLIO_LOCAL_BUILD=1 bun run build

FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/.output/server ./server
COPY --from=build /app/.output/public ./public
ENV PORT=3000
EXPOSE 3000
CMD ["node", "server/index.mjs"]
