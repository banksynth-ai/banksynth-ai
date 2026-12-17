# Console React (M4) : build Vite puis service statique par nginx.
# nginx relaie /api/* vers l'API FastAPI (M3), donc pas de CORS à gérer.
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install --no-audit --no-fund
COPY . .
ARG VITE_DEMO=true
ENV VITE_DEMO=$VITE_DEMO
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
