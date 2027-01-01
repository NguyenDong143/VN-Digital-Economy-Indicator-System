FROM node:22-alpine

WORKDIR /app

ARG NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
ARG NEXT_PUBLIC_ENABLE_DEMO_LOGIN=false
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_ENABLE_DEMO_LOGIN=$NEXT_PUBLIC_ENABLE_DEMO_LOGIN \
    NEXT_TELEMETRY_DISABLED=1

# Install dependencies in a separate layer for better cache reuse
COPY package.json package-lock.json* ./
RUN npm ci

# Copy application source and build (matches existing next.config.ts without standalone output)
COPY . .
RUN npm run build

# Create dedicated non-root runtime user and group (ISO A.8.9 / A.8.31)
RUN addgroup -S -g 10001 nextjs \
    && adduser -S -u 10001 -G nextjs nextjs \
    && chown -R nextjs:nextjs /app

ENV NODE_ENV=production

USER nextjs

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || '3000') + '/').then(r => process.exit(r.status < 500 ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "run", "start"]
