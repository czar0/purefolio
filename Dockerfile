# Purefolio — self-hosted container.
# The app builds for the Cloudflare Workers runtime; wrangler runs that same
# runtime (workerd) locally, so the container behaves like the hosted app.
FROM node:22-slim AS build
WORKDIR /app
RUN npm i -g bun
COPY package.json bun.lock* ./
RUN bun install
COPY . .
RUN bun run build

FROM node:22-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/* && npm i -g wrangler@4
COPY --from=build /app/.output ./.output
ENV PORT=3000
EXPOSE 3000
CMD ["sh", "-c", "exec wrangler dev --local --config .output/server/wrangler.json --ip 0.0.0.0 --port $PORT --var COINGECKO_API_KEY:${COINGECKO_API_KEY:-} --var FIRECRAWL_API_KEY:${FIRECRAWL_API_KEY:-} --var _API_KEY:${_API_KEY:-}"]
