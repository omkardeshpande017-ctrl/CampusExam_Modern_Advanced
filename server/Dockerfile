FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
RUN mkdir -p /app/storage/answer-sheets && chown -R node:node /app
EXPOSE 5001
USER node
CMD ["node", "src/server.js"]
