package server

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"

	"github.com/nurunnobejisan/seo-studio/services/crawler-go/internal/contract"
	"github.com/nurunnobejisan/seo-studio/services/crawler-go/internal/crawler"
)

const maxRequestBodyBytes = 1 << 20

type HandlerConfig struct {
	Version string
	Token   string
	Pool    *crawler.Pool
}

type handler struct {
	version string
	token   string
	pool    *crawler.Pool
}

type streamEvent struct {
	Type       string                        `json:"type"`
	Snapshot   *contract.PageSnapshot        `json:"snapshot,omitempty"`
	Provenance map[string]crawler.Provenance `json:"provenance,omitempty"`
	Warnings   []string                      `json:"warnings,omitempty"`
	Truncated  bool                          `json:"truncated,omitempty"`
	Count      int                           `json:"count,omitempty"`
	Error      string                        `json:"error,omitempty"`
}

func NewHandler(config HandlerConfig) http.Handler {
	version := strings.TrimSpace(config.Version)
	if version == "" {
		version = "dev"
	}
	return &handler{version: version, token: config.Token, pool: config.Pool}
}

func (service *handler) ServeHTTP(writer http.ResponseWriter, request *http.Request) {
	switch request.URL.Path {
	case "/healthz":
		service.health(writer, request)
	case "/crawl":
		service.crawl(writer, request)
	default:
		http.NotFound(writer, request)
	}
}

func (service *handler) health(writer http.ResponseWriter, request *http.Request) {
	if request.Method != http.MethodGet {
		writer.Header().Set("Allow", http.MethodGet)
		http.Error(writer, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if service.pool == nil {
		writeJSON(writer, http.StatusServiceUnavailable, map[string]string{"status": "not_ready", "version": service.version})
		return
	}
	writeJSON(writer, http.StatusOK, map[string]string{"status": "ready", "version": service.version})
}

func (service *handler) crawl(writer http.ResponseWriter, request *http.Request) {
	if request.Method != http.MethodPost {
		writer.Header().Set("Allow", http.MethodPost)
		http.Error(writer, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if service.pool == nil {
		http.Error(writer, "crawler is not ready", http.StatusServiceUnavailable)
		return
	}
	if !service.authorized(request) {
		writer.Header().Set("WWW-Authenticate", `Bearer realm="crawler"`)
		http.Error(writer, "unauthorized", http.StatusUnauthorized)
		return
	}

	input, err := decodeCrawlRequest(writer, request)
	if err != nil {
		http.Error(writer, err.Error(), http.StatusBadRequest)
		return
	}
	if err := crawler.ValidateCrawlRequest(input); err != nil {
		http.Error(writer, err.Error(), http.StatusBadRequest)
		return
	}
	if acceptsNDJSON(request.Header.Get("Accept")) {
		service.stream(writer, request, input)
		return
	}

	result, err := service.pool.Crawl(request.Context(), input, nil)
	if err != nil {
		http.Error(writer, err.Error(), crawlErrorStatus(err))
		return
	}
	writeJSON(writer, http.StatusOK, result)
}

func (service *handler) stream(writer http.ResponseWriter, request *http.Request, input crawler.CrawlRequest) {
	writer.Header().Set("Content-Type", "application/x-ndjson; charset=utf-8")
	writer.Header().Set("Cache-Control", "no-store")
	writer.WriteHeader(http.StatusOK)
	encoder := json.NewEncoder(writer)
	flusher, canFlush := writer.(http.Flusher)
	if !canFlush {
		_ = encoder.Encode(streamEvent{Type: "error", Error: "streaming is not supported"})
		return
	}

	result, err := service.pool.Crawl(request.Context(), input, func(event crawler.SnapshotEvent) error {
		if err := encoder.Encode(streamEvent{
			Type:       "snapshot",
			Snapshot:   &event.Snapshot,
			Provenance: event.Provenance,
		}); err != nil {
			return err
		}
		flusher.Flush()
		return nil
	})
	if err != nil {
		if request.Context().Err() != nil {
			return
		}
		_ = encoder.Encode(streamEvent{Type: "error", Error: err.Error()})
		flusher.Flush()
		return
	}
	_ = encoder.Encode(streamEvent{
		Type:       "done",
		Provenance: result.Provenance,
		Warnings:   result.Warnings,
		Truncated:  result.Truncated,
		Count:      len(result.Snapshots),
	})
	flusher.Flush()
}

func (service *handler) authorized(request *http.Request) bool {
	if service.token == "" {
		return true
	}
	const prefix = "Bearer "
	authorization := request.Header.Get("Authorization")
	if !strings.HasPrefix(authorization, prefix) {
		return false
	}
	provided := strings.TrimPrefix(authorization, prefix)
	return subtle.ConstantTimeCompare([]byte(provided), []byte(service.token)) == 1
}

func decodeCrawlRequest(writer http.ResponseWriter, request *http.Request) (crawler.CrawlRequest, error) {
	request.Body = http.MaxBytesReader(writer, request.Body, maxRequestBodyBytes)
	decoder := json.NewDecoder(request.Body)
	decoder.DisallowUnknownFields()
	var input crawler.CrawlRequest
	if err := decoder.Decode(&input); err != nil {
		return crawler.CrawlRequest{}, fmt.Errorf("invalid crawl request JSON: %w", err)
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		if err == nil {
			return crawler.CrawlRequest{}, errors.New("crawl request must contain exactly one JSON object")
		}
		return crawler.CrawlRequest{}, fmt.Errorf("invalid trailing crawl request data: %w", err)
	}
	return input, nil
}

func acceptsNDJSON(accept string) bool {
	for _, entry := range strings.Split(accept, ",") {
		if mediaType := strings.TrimSpace(strings.SplitN(entry, ";", 2)[0]); strings.EqualFold(mediaType, "application/x-ndjson") {
			return true
		}
	}
	return false
}

func crawlErrorStatus(err error) int {
	if errors.Is(err, crawler.ErrInvalidRequest) {
		return http.StatusBadRequest
	}
	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
		return http.StatusGatewayTimeout
	}
	return http.StatusBadGateway
}

func writeJSON(writer http.ResponseWriter, status int, value any) {
	writer.Header().Set("Content-Type", "application/json; charset=utf-8")
	writer.Header().Set("Cache-Control", "no-store")
	writer.WriteHeader(status)
	_ = json.NewEncoder(writer).Encode(value)
}
