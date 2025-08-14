#Build stage
FROM node:22-alpine AS build

WORKDIR /app

COPY package*.json tsconfig.json ./
RUN npm install

COPY . .
RUN npm run build

#Prod stage
FROM node:22-alpine AS production
WORKDIR /app


COPY package*.json ./
RUN npm install --only=production

COPY --from=build /app/dist ./dist

EXPOSE 8000

CMD ["node", "dist/index.js"]
