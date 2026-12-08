# Backend container: Node + Express API + SQLite migrations + WebSocket hub
FROM node:22-alpine AS backend

WORKDIR /app

RUN apk add --no-cache python3 make g++

COPY package.json package-lock.json* ./
RUN npm install --omit=dev

COPY server.ts tsconfig.json ./
COPY backend ./backend

RUN mkdir -p /app/data /app/uploads

ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

CMD ["npx", "tsx", "server.ts"]
