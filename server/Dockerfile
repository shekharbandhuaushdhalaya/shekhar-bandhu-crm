FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
# Business dates (financial year, ageing, day buckets) are Indian dates.
ENV TZ=Asia/Kolkata
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD wget -qO- http://127.0.0.1:5000/api/ready >/dev/null || exit 1
CMD ["node","server.js"]
