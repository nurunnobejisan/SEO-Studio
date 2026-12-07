package crawler

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/nurunnobejisan/seo-studio/services/crawler-go/internal/discovery"
)

type poolRoundTripper func(*http.Request) (*http.Response, error)

func (fn poolRoundTripper) RoundTrip(request *http.Request) (*http.Response, error) {
	return fn(request)
}

func TestPoolBoundsWorkersPagesAndDepth(t *testing.T) {
	var active atomic.Int32
	var maximum atomic.Int32
	client := &http.Client{Transport: poolRoundTripper(func(request *http.Request) (*http.Response, error) {
		if request.URL.Path == "/robots.txt" || strings.HasSuffix(request.URL.Path, ".xml") ||
			strings.HasSuffix(request.URL.Path, ".gz") {
			return poolResponse(request, http.StatusNotFound, ""), nil
		}
		current := active.Add(1)
		for {
			old := maximum.Load()
			if current <= old || maximum.CompareAndSwap(old, current) {
				break
			}
		}
		select {
		case <-request.Context().Done():
			active.Add(-1)
			return nil, request.Context().Err()
		case <-time.After(20 * time.Millisecond):
		}
		active.Add(-1)
		body := `<html><body><h1>` + request.URL.Path + `</h1>`
		if request.URL.Path == "/" {
			body += `<a href="/one">One</a><a href="/two">Two</a><a href="/three">Three</a>`
		}
		body += `</body></html>`
		return poolResponse(request, http.StatusOK, body), nil
	})}
	pool := NewPool(PoolConfig{
		Client:         client,
		Limiter:        discovery.NewHostLimiter(10_000),
		Workers:        2,
		RequestTimeout: time.Second,
	})
	maxPages, maxDepth := 3, 1
	result, err := pool.Crawl(context.Background(), CrawlRequest{
		URL:      "https://example.com/",
		MaxPages: &maxPages,
		MaxDepth: &maxDepth,
	}, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Snapshots) != 3 || !result.Truncated {
		t.Fatalf("snapshot count=%d truncated=%v", len(result.Snapshots), result.Truncated)
	}
	if got := maximum.Load(); got > 2 || got < 2 {
		t.Fatalf("maximum concurrent requests = %d, want exactly 2", got)
	}
	if result.Provenance["reservationWidgets"] != ProvenanceEstimated ||
		result.Provenance["linkStatusCode"] != ProvenanceUnavailable {
		t.Fatalf("provenance = %#v", result.Provenance)
	}
}

func TestPoolPerRequestTimeoutAndCancellation(t *testing.T) {
	client := &http.Client{Transport: poolRoundTripper(func(request *http.Request) (*http.Response, error) {
		if request.URL.Path == "/robots.txt" || strings.HasSuffix(request.URL.Path, ".xml") {
			return poolResponse(request, http.StatusNotFound, ""), nil
		}
		select {
		case <-request.Context().Done():
			return nil, request.Context().Err()
		case <-time.After(200 * time.Millisecond):
			return poolResponse(request, http.StatusOK, `<html><body>late</body></html>`), nil
		}
	})}
	pool := NewPool(PoolConfig{
		Client:         client,
		Limiter:        discovery.NewHostLimiter(10_000),
		RequestTimeout: 20 * time.Millisecond,
	})
	depth := 0
	started := time.Now()
	result, err := pool.Crawl(context.Background(), CrawlRequest{URL: "https://example.com/", MaxDepth: &depth}, nil)
	if err != nil {
		t.Fatal(err)
	}
	if elapsed := time.Since(started); elapsed >= 150*time.Millisecond {
		t.Fatalf("per-request timeout took %s", elapsed)
	}
	if len(result.Snapshots) != 0 || !strings.Contains(strings.Join(result.Warnings, " "), "deadline exceeded") {
		t.Fatalf("timeout result = %#v", result)
	}
}

func TestPoolEnforcesResponseBodyByteCap(t *testing.T) {
	client := &http.Client{Transport: poolRoundTripper(func(request *http.Request) (*http.Response, error) {
		if request.URL.Path == "/robots.txt" {
			return poolResponse(request, http.StatusNotFound, ""), nil
		}
		return poolResponse(request, http.StatusOK, strings.Repeat("x", 100)), nil
	})}
	pool := NewPool(PoolConfig{
		Client:       client,
		Limiter:      discovery.NewHostLimiter(10_000),
		MaxBodyBytes: 32,
	})
	depth := 0
	result, err := pool.Crawl(context.Background(), CrawlRequest{URL: "https://example.com/", MaxDepth: &depth}, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Snapshots) != 0 || !strings.Contains(strings.Join(result.Warnings, " "), "exceeds 32 bytes") {
		t.Fatalf("body-cap result = %#v", result)
	}
}

func TestPoolPropagatesContextCancellation(t *testing.T) {
	client := &http.Client{Transport: poolRoundTripper(func(request *http.Request) (*http.Response, error) {
		if request.URL.Path == "/robots.txt" {
			return poolResponse(request, http.StatusNotFound, ""), nil
		}
		<-request.Context().Done()
		return nil, request.Context().Err()
	})}
	pool := NewPool(PoolConfig{Client: client, Limiter: discovery.NewHostLimiter(10_000)})
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := pool.Crawl(ctx, CrawlRequest{URL: "https://example.com/"}, nil); !errors.Is(err, context.Canceled) {
		t.Fatalf("Crawl() error = %v, want context.Canceled", err)
	}
}

func TestPoolRejectsOutOfRangeLimits(t *testing.T) {
	pool := NewPool(PoolConfig{Client: &http.Client{Transport: poolRoundTripper(func(*http.Request) (*http.Response, error) {
		return nil, errors.New("unexpected request")
	})}})
	maxPages, maxDepth := hardMaxPages+1, 0
	if _, err := pool.Crawl(context.Background(), CrawlRequest{
		URL:      "https://example.com/",
		MaxPages: &maxPages,
		MaxDepth: &maxDepth,
	}, nil); err == nil {
		t.Fatal("Crawl() accepted a page limit above the hard cap")
	}
}

func poolResponse(request *http.Request, status int, body string) *http.Response {
	return &http.Response{
		StatusCode: status,
		Header:     http.Header{"Content-Type": []string{"text/html"}},
		Body:       io.NopCloser(strings.NewReader(body)),
		Request:    request,
	}
}
