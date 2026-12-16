FROM golang:1.22-alpine AS builder

WORKDIR /app
RUN apk add --no-cache git ca-certificates tzdata

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /app/exam-server main.go

FROM alpine:3.19

RUN apk add --no-cache ca-certificates tzdata wget su-exec
ENV TZ=Asia/Ho_Chi_Minh

RUN addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app
COPY --from=builder /app/exam-server ./exam-server
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN sed -i 's/\r$//' /usr/local/bin/docker-entrypoint.sh \
 && chmod +x /usr/local/bin/docker-entrypoint.sh \
 && mkdir -p /app/logs /app/uploads/media /app/uploads/class_files \
 && chown -R appuser:appgroup /app

EXPOSE 8081

HEALTHCHECK --interval=15s --timeout=5s --start-period=25s --retries=6 \
  CMD wget --quiet --tries=1 --spider http://127.0.0.1:8081/health || exit 1

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["./exam-server"]
