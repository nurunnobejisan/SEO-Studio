FROM golang:1.26-alpine AS builder

WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/crawler ./cmd/crawler

FROM gcr.io/distroless/static-debian12:nonroot

COPY --from=builder /out/crawler /crawler
EXPOSE 8080
USER 65532:65532
ENTRYPOINT ["/crawler"]
