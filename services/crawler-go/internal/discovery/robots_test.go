package discovery

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"
)

func TestParseRobotsSelectsCrawlerRulesAndDelay(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("testdata", "robots.txt"))
	if err != nil {
		t.Fatal(err)
	}
	rules := ParseRobots(string(raw), "SeoStudioCrawler/1.0")
	if rules.CrawlDelay != 250*time.Millisecond {
		t.Fatalf("crawl delay = %s, want 250ms", rules.CrawlDelay)
	}
	if len(rules.Sitemaps) != 1 || rules.Sitemaps[0] != "https://example.com/sitemap-index.xml" {
		t.Fatalf("sitemaps = %#v", rules.Sitemaps)
	}
	allowed, _ := url.Parse("https://example.com/rooms")
	blocked, _ := url.Parse("https://example.com/admin")
	if !rules.Allows(allowed) {
		t.Fatal("specific Allow rule did not override Disallow")
	}
	if rules.Allows(blocked) {
		t.Fatal("crawler-specific Disallow rule was ignored")
	}
}

func TestFetchRobotsFailsClosedOnServerError(t *testing.T) {
	client := &http.Client{Transport: roundTripFunc(func(request *http.Request) (*http.Response, error) {
		return response(request, http.StatusServiceUnavailable, nil), nil
	})}
	rules, err := FetchRobots(context.Background(), client, "https://example.com", DefaultUserAgent)
	if !errors.Is(err, ErrRobotsUnavailable) {
		t.Fatalf("FetchRobots() error = %v, want ErrRobotsUnavailable", err)
	}
	root, _ := url.Parse("https://example.com/")
	if rules.Allows(root) {
		t.Fatal("robots failure did not fail closed")
	}
}

func TestFetchRobotsTreatsNotFoundAsNoRules(t *testing.T) {
	client := &http.Client{Transport: roundTripFunc(func(request *http.Request) (*http.Response, error) {
		return response(request, http.StatusNotFound, nil), nil
	})}
	rules, err := FetchRobots(context.Background(), client, "https://example.com", DefaultUserAgent)
	if err != nil {
		t.Fatalf("FetchRobots() error = %v", err)
	}
	root, _ := url.Parse("https://example.com/")
	if !rules.Allows(root) {
		t.Fatal("missing robots.txt should leave URLs available")
	}
}

func TestHostLimiterUsesPerHostSlotsAndHonorsContext(t *testing.T) {
	limiter := newHostLimiter(30 * time.Millisecond)
	ctx := context.Background()
	if err := limiter.Wait(ctx, "example.com", 0); err != nil {
		t.Fatal(err)
	}

	started := time.Now()
	if err := limiter.Wait(ctx, "other.example", 0); err != nil {
		t.Fatal(err)
	}
	if elapsed := time.Since(started); elapsed >= 20*time.Millisecond {
		t.Fatalf("independent host was delayed for %s", elapsed)
	}

	started = time.Now()
	if err := limiter.Wait(ctx, "example.com", 0); err != nil {
		t.Fatal(err)
	}
	if elapsed := time.Since(started); elapsed < 20*time.Millisecond {
		t.Fatalf("same-host request was not throttled: %s", elapsed)
	}

	if err := limiter.Wait(ctx, "example.com", 40*time.Millisecond); err != nil {
		t.Fatal(err)
	}
	cancelled, cancel := context.WithTimeout(ctx, 5*time.Millisecond)
	defer cancel()
	if err := limiter.Wait(cancelled, "example.com", 0); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("Wait() error = %v, want context deadline", err)
	}
}

func TestHostLimiterConcurrentAccessIsSafe(t *testing.T) {
	limiter := newHostLimiter(0)
	var wait sync.WaitGroup
	for range 50 {
		wait.Add(1)
		go func() {
			defer wait.Done()
			if err := limiter.Wait(context.Background(), "example.com", 0); err != nil {
				t.Errorf("Wait() error = %v", err)
			}
		}()
	}
	wait.Wait()
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (fn roundTripFunc) RoundTrip(request *http.Request) (*http.Response, error) {
	return fn(request)
}

func response(request *http.Request, status int, body []byte) *http.Response {
	return &http.Response{
		StatusCode: status,
		Header:     make(http.Header),
		Body:       io.NopCloser(bytes.NewReader(body)),
		Request:    request,
	}
}
