# syntax=docker/dockerfile:1

# --- Build Stage ---
FROM golang:1.24-alpine AS builder
WORKDIR /src

COPY go.mod ./
# COPY go.sum ./ (uncomment once external modules are added)
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/lexisprint ./cmd/lexisprint

# --- Runtime Stage ---
FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app

COPY --from=builder /out/lexisprint /app/lexisprint

ENV PORT=8080
ENV SQLITE_PATH=/data/lexisprint.db
ENV APP_TIMEZONE=Asia/Ho_Chi_Minh

EXPOSE 8080
VOLUME ["/data"]

ENTRYPOINT ["/app/lexisprint"]
