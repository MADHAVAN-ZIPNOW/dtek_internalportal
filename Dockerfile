# Nexora Employee Portal: one image for Render (free plan). Builds the app, then on start applies the database schema and seeds demo data once.
FROM node:22-slim
# chromium + fonts: the Finance module renders invoice and report PDFs with a real browser engine (puppeteer-core), in Inter / Roboto
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates chromium fonts-inter fonts-roboto && rm -rf /var/lib/apt/lists/*
ENV CHROME_PATH=/usr/bin/chromium
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx prisma generate && npm run build
ENV NODE_ENV=production
EXPOSE 3000
CMD ["sh", "start.sh"]
