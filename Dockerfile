# --- Build Stage ---
FROM node:22-alpine AS builder

WORKDIR /usr/src/app

# Copy dependency definition files
COPY package*.json ./
COPY prisma ./prisma/

# Install all dependencies (including dev)
RUN npm ci

# Copy the rest of the application files
COPY . .

# Generate Prisma Client and compile NestJS code
RUN npx prisma generate
RUN npm run build

# Prune devDependencies to keep the production image thin
RUN npm prune --production

# --- Production Runner Stage ---
FROM node:22-alpine AS runner

WORKDIR /usr/src/app

ENV NODE_ENV=production

# Copy only the necessary build artifacts and runtime dependencies
COPY --from=builder /usr/src/app/package*.json ./
COPY --from=builder /usr/src/app/node_modules ./node_modules
COPY --from=builder /usr/src/app/dist ./dist
COPY --from=builder /usr/src/app/prisma ./prisma
COPY --from=builder /usr/src/app/.env.example ./

# Expose the API port
EXPOSE 3000

# Run using a non-root node user for container security (OWASP recommendation)
USER node

CMD ["node", "dist/main.js"]
