FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json* ./
COPY packages/shared/package.json ./packages/shared/
COPY backend/package.json ./backend/

RUN npm ci --omit=dev --workspace=@payroll/shared --workspace=@payroll/api --include-workspace-root

COPY packages/shared ./packages/shared
COPY backend ./backend

EXPOSE 4000
CMD ["node", "backend/src/server.js"]
