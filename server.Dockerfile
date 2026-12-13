FROM node:22-alpine
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY server ./server

RUN npm ci && npm --workspace=packages/shared run build && npm --workspace=server run build

ENV NODE_ENV=production
EXPOSE 4000
CMD ["npm", "--workspace=server", "run", "start"]
