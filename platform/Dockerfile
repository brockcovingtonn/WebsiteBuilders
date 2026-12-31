FROM node:24-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=4000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/drizzle ./drizzle
USER node
EXPOSE 4000
# Leaves room for the rest of the process on a 512 MB machine.
# HOSTNAME is set here because some hosts replace it with the machine's name.
CMD ["sh", "-c", "HOSTNAME=0.0.0.0 exec node --max-old-space-size=384 server.js"]
