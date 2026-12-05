# Small production image for Google Cloud Run.
FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=8080

WORKDIR /app

# Install only production dependencies, using the lockfile for repeatable builds.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY src ./src
COPY public ./public

# Run as the unprivileged user that ships with the Node image.
USER node

EXPOSE 8080
CMD ["node", "src/index.js"]
