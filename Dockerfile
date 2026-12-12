# syntax=docker/dockerfile:1

# --- Frontend Build Stage ---
FROM node:22-alpine AS web-builder
WORKDIR /src/web

COPY web/package.json web/package-lock.json ./
RUN npm ci

COPY web/ ./
RUN npm run build

# --- Go Build Stage ---
FROM golang:1.26-alpine AS go-builder
WORKDIR /src

COPY go.mod go.sum ./
RUN go mod download

COPY cmd/ ./cmd/
COPY internal/ ./internal/
COPY web/embed.go ./web/embed.go
COPY --from=web-builder /src/web/dist ./web/dist

RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/lexisprint ./cmd/lexisprint

# --- Runtime Stage ---
FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app

COPY --from=go-builder /out/lexisprint /app/lexisprint

ENV PORT=8080
ENV SQLITE_PATH=/data/lexisprint.db
ENV APP_TIMEZONE=Asia/Ho_Chi_Minh

EXPOSE 8080
VOLUME ["/data"]

ENTRYPOINT ["/app/lexisprint"]
