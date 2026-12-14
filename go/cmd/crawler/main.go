package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"
)

type PageResult struct {
	URL        string   `json:"url"`
	StatusCode int      `json:"statusCode"`
	Depth      int      `json:"depth"`
	Links      []string `json:"links"`
	Error      string   `json:"error,omitempty"`
}

type CrawlReport struct {
	SeedURL      string       `json:"seedUrl"`
	PagesCrawled int          `json:"pagesCrawled"`
	DurationMs   int64        `json:"durationMs"`
	Pages        []PageResult `json:"pages"`
}

var hrefRegex = regexp.MustCompile(`(?i)<a\s+[^>]*href=["']([^"'#]+)["']`)

func isBlockedSSRF(rawURL string) bool {
	u, err := url.Parse(rawURL)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return true
	}
	host := strings.ToLower(u.Hostname())
	if host == "localhost" || host == "::1" || strings.HasSuffix(host, ".local") || strings.HasSuffix(host, ".internal") {
		return true
	}
	if ip := net.ParseIP(host); ip != nil {
		if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsUnspecified() {
			return true
		}
	}
	return false
}

func crawl(seed string, maxURLs int, workers int) CrawlReport {
	start := time.Now()
	seedParsed, _ := url.Parse(seed)
	origin := seedParsed.Scheme + "://" + seedParsed.Host

	type queueItem struct {
		url   string
		depth int
	}

	var mu sync.Mutex
	visited := map[string]bool{seed: true}
	queue := []queueItem{{url: seed, depth: 0}}
	results := make([]PageResult, 0, maxURLs)

	client := &http.Client{Timeout: 8 * time.Second}
	sem := make(chan struct{}, workers)
	var wg sync.WaitGroup

	for {
		mu.Lock()
		if len(queue) == 0 || len(results) >= maxURLs {
			mu.Unlock()
			break
		}
		item := queue[0]
		queue = queue[1:]
		mu.Unlock()

		if isBlockedSSRF(item.url) {
			continue
		}

		wg.Add(1)
		sem <- struct{}{}
		go func(it queueItem) {
			defer wg.Done()
			defer func() { <-sem }()

			req, _ := http.NewRequest("GET", it.url, nil)
			req.Header.Set("User-Agent", "SEO-Studio-Go-Crawler/4.0")
			resp, err := client.Do(req)
			if err != nil {
				mu.Lock()
				results = append(results, PageResult{URL: it.url, StatusCode: 0, Depth: it.depth, Error: err.Error()})
				mu.Unlock()
				return
			}
			defer resp.Body.Close()
			bodyBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
			body := string(bodyBytes)

			var internalLinks []string
			for _, m := range hrefRegex.FindAllStringSubmatch(body, -1) {
				resolved, err := seedParsed.Parse(m[1])
				if err == nil && (resolved.Scheme+"://"+resolved.Host) == origin && !isBlockedSSRF(resolved.String()) {
					resolved.Fragment = ""
					linkStr := resolved.String()
					internalLinks = append(internalLinks, linkStr)

					mu.Lock()
					if !visited[linkStr] && len(visited) < maxURLs {
						visited[linkStr] = true
						queue = append(queue, queueItem{url: linkStr, depth: it.depth + 1})
					}
					mu.Unlock()
				}
			}

			mu.Lock()
			results = append(results, PageResult{
				URL:        it.url,
				StatusCode: resp.StatusCode,
				Depth:      it.depth,
				Links:      internalLinks,
			})
			mu.Unlock()
		}(item)
		wg.Wait()
	}

	return CrawlReport{
		SeedURL:      seed,
		PagesCrawled: len(results),
		DurationMs:   time.Since(start).Milliseconds(),
		Pages:        results,
	}
}

func main() {
	seed := flag.String("url", "", "Seed URL to crawl")
	maxURLs := flag.Int("max", 250, "Maximum URLs to crawl (1-1000)")
	workers := flag.Int("workers", 4, "Concurrent workers")
	flag.Parse()

	if *seed == "" || isBlockedSSRF(*seed) {
		fmt.Fprintln(os.Stderr, `{"error":"invalid or SSRF-blocked seed URL"}`)
		os.Exit(1)
	}
	if *maxURLs < 1 {
		*maxURLs = 1
	} else if *maxURLs > 1000 {
		*maxURLs = 1000
	}

	report := crawl(*seed, *maxURLs, *workers)
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	_ = enc.Encode(report)
}
