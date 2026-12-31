# One image that serves the web app, the API and live chat.
FROM node:22-slim AS web
WORKDIR /app
COPY app/package*.json ./
COPY app/scripts ./scripts
RUN npm ci --no-audit --no-fund
COPY app ./
ARG EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID
ARG EXPO_PUBLIC_CONTACT_EMAIL
RUN npm run build:web

FROM node:22-slim
ENV NODE_ENV=production WEB_DIR=/web
WORKDIR /server
COPY server/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server/src ./src
COPY --from=web /app/dist /web
USER node
EXPOSE 4000
CMD ["node", "src/index.ts"]
