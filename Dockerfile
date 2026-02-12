FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
RUN npm run build:game

EXPOSE 3000

# Build once, then watch game/ and serve webroot (serve in foreground)
CMD ["sh", "-c", "npm run build:game && (npm run dev:game &) && exec npx serve webroot -l 3000"]
