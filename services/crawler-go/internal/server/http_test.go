package server

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/nurunnobejisan/seo-studio/services/crawler-go/internal/contract"
	"github.com/nurunnobejisan/seo-studio/services/crawler-go/internal/crawler"
	"github.com/nurunnobejisan/seo-studio/services/crawler-go/internal/discovery"
)

func TestHealthzReadinessAndMethods(t *testing.T) {
	handler := NewHandler(HandlerConfig{Version: "test", Pool: testPool()})
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if response.Code != http.StatusOK || !strings.Contains(response.Body.String(), `"status":"ready"`) ||
		!strings.Contains(response.Body.String(), `"version":"test"`) {
		t.Fatalf("health response = %d %s", response.Code, response.Body.String())
	}

	response = httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodPost, "/healthz", nil))
	if response.Code != http.StatusMethodNotAllowed || response.Header().Get("Allow") != http.MethodGet {
		t.Fatalf("health method response = %d", response.Code)
	}

	response = httptest.NewRecorder()
	NewHandler(HandlerConfig{Version: "test"}).ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if response.Code != http.StatusServiceUnavailable {
		t.Fatalf("unready health response = %d, want 503", response.Code)
	}
}

func TestCrawlRequiresOptionalBearerTokenWhenConfigured(t *testing.T) {
	handler := NewHandler(HandlerConfig{Pool: testPool(), Token: "shared-secret"})
	request := httptest.NewRequest(http.MethodPost, "/crawl", strings.NewReader(`{"url":"https://example.com/"}`))
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", response.Code)
	}

	request = httptest.NewRequest(http.MethodPost, "/crawl", strings.NewReader(`{"url":"https://example.com/"}`))
	request.Header.Set("Authorization", "Bearer shared-secret")
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("authenticated status = %d: %s", response.Code, response.Body.String())
	}
}

func TestCrawlJSONReturnsStrictContractSnapshots(t *testing.T) {
	handler := NewHandler(HandlerConfig{Version: "test", Pool: testPool()})
	request := httptest.NewRequest(http.MethodPost, "/crawl", strings.NewReader(`{"url":"https://example.com/","maxPages":1,"maxDepth":0}`))
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d: %s", response.Code, response.Body.String())
	}

	var result crawler.CrawlResult
	if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if len(result.Snapshots) != 1 || result.Provenance["title"] != crawler.ProvenanceMeasured {
		t.Fatalf("crawl result = %#v", result)
	}
	encoded, err := json.Marshal(result.Snapshots[0])
	if err != nil {
		t.Fatal(err)
	}
	if _, err := contract.DecodeSnapshot(encoded); err != nil {
		t.Fatalf("response snapshot failed strict contract decode: %v", err)
	}
}

func TestCrawlNDJSONStreamsSnapshotsAndSummary(t *testing.T) {
	handler := NewHandler(HandlerConfig{Pool: testPool()})
	request := httptest.NewRequest(http.MethodPost, "/crawl", strings.NewReader(`{"url":"https://example.com/","maxPages":1,"maxDepth":0}`))
	request.Header.Set("Accept", "application/x-ndjson")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK || !strings.HasPrefix(response.Header().Get("Content-Type"), "application/x-ndjson") {
		t.Fatalf("stream response = %d %q", response.Code, response.Header().Get("Content-Type"))
	}

	lines := strings.Split(strings.TrimSpace(response.Body.String()), "\n")
	if len(lines) != 2 {
		t.Fatalf("stream lines = %d, body=%s", len(lines), response.Body.String())
	}
	var snapshotEvent, doneEvent map[string]any
	if err := json.Unmarshal([]byte(lines[0]), &snapshotEvent); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal([]byte(lines[1]), &doneEvent); err != nil {
		t.Fatal(err)
	}
	if snapshotEvent["type"] != "snapshot" || snapshotEvent["snapshot"] == nil || doneEvent["type"] != "done" {
		t.Fatalf("stream events = %#v / %#v", snapshotEvent, doneEvent)
	}
}

func TestCrawlRejectsUnknownAndUnsafeInput(t *testing.T) {
	handler := NewHandler(HandlerConfig{Pool: testPool()})
	for _, body := range []string{
		`{"url":"https://example.com/","unexpected":true}`,
		`{"url":"http://[::ffff:127.0.0.1]/"}`,
		`{"url":"https://example.com/","maxPages":101}`,
	} {
		request := httptest.NewRequest(http.MethodPost, "/crawl", strings.NewReader(body))
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != http.StatusBadRequest {
			t.Errorf("body %s: status = %d, want 400; response=%s", body, response.Code, response.Body.String())
		}
	}
}

func TestCrawlSupportsNDJSONRequestWithSingleJSONValue(t *testing.T) {
	handler := NewHandler(HandlerConfig{Pool: testPool()})
	request := httptest.NewRequest(http.MethodPost, "/crawl", strings.NewReader("{\"url\":\"https://example.com/\",\"maxPages\":1,\"maxDepth\":0}\n"))
	request.Header.Set("Content-Type", "application/x-ndjson")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d: %s", response.Code, response.Body.String())
	}
}

func TestCrawlRejectsInvalidRequestBeforeStartingNDJSONStream(t *testing.T) {
	handler := NewHandler(HandlerConfig{Pool: testPool()})
	request := httptest.NewRequest(http.MethodPost, "/crawl", strings.NewReader(`{"url":"ftp://example.com/"}`))
	request.Header.Set("Accept", "application/x-ndjson")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400: %s", response.Code, response.Body.String())
	}
}

type serverRoundTripper func(*http.Request) (*http.Response, error)

func (fn serverRoundTripper) RoundTrip(request *http.Request) (*http.Response, error) {
	return fn(request)
}

func testPool() *crawler.Pool {
	return crawler.NewPool(crawler.PoolConfig{
		Client: &http.Client{Transport: serverRoundTripper(func(request *http.Request) (*http.Response, error) {
			status := http.StatusOK
			body := `<html lang="en"><head><title>Example</title><meta name="description" content="A sample"></head><body><h1>Welcome</h1></body></html>`
			if request.URL.Path == "/robots.txt" || strings.HasSuffix(request.URL.Path, ".xml") {
				status = http.StatusNotFound
				body = ""
			}
			return &http.Response{
				StatusCode: status,
				Header:     http.Header{"Content-Type": []string{"text/html"}},
				Body:       io.NopCloser(strings.NewReader(body)),
				Request:    request,
			}, nil
		})},
		Limiter: discovery.NewHostLimiter(10_000),
	})
}
