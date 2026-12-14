# Isolated Backend + Playwright Chromium Container
FROM mcr.microsoft.com/playwright:v1.50.0-noble

WORKDIR /app

COPY backend/package*.json ./
RUN npm ci

COPY backend/tsconfig.json ./
COPY backend/src ./src

RUN npm run build
RUN mkdir -p /app/uploads/screenshots

EXPOSE 5000

CMD ["node", "dist/server.js"]
