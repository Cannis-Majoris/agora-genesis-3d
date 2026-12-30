FROM node:24-alpine

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build && mkdir -p /data && chown -R node:node /app /data

USER node
ENV HOST=0.0.0.0
ENV PORT=8080
ENV WORLD_DIR=/data
EXPOSE 8080
VOLUME ["/data"]

CMD ["npm", "start"]
