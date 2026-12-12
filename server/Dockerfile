# Digest-pinned so a rebuild does not silently take a new base image.
# Update with: docker buildx imagetools inspect node:24-alpine --format '{{json .Manifest.Digest}}'
FROM node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4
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
