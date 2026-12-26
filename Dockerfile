# SeatLock: one image that serves the React app, the API and Socket.IO on
# one port. Secrets are never part of the image: pass them when it starts.

# ---- Stage 1: build the React client ----
FROM node:24-slim AS client-build
WORKDIR /app/client
# Package files first: Docker reuses this layer until they change.
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# ---- Stage 2: the production server ----
FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server/server.js ./
COPY server/src ./src
COPY server/scripts ./scripts
# Only the built files from stage 1, not the client's source or node_modules.
COPY --from=client-build /app/client/dist /app/client/dist

# The files above belong to root; the app runs as the image's "node" user,
# so it can read them but not change them.
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://localhost:' + (process.env.PORT || 4000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "server.js"]
