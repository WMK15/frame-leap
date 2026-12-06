FROM node:22-bookworm-slim

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
ARG NEXT_PUBLIC_FRAME_LEAP_MODE=online
RUN NEXT_PUBLIC_FRAME_LEAP_MODE="$NEXT_PUBLIC_FRAME_LEAP_MODE" npm run build

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

CMD ["node", "--import", "tsx", "server.ts", "--production"]
