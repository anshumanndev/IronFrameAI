FROM node:22-alpine
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY worker ./worker

RUN apk add --no-cache python3 make g++ && npm ci && npm --workspace=packages/shared run build && npm --workspace=worker run build

ENV NODE_ENV=production
CMD ["npm", "--workspace=worker", "run", "start"]
