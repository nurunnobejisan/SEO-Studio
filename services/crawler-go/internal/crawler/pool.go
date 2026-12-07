package crawler

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/nurunnobejisan/seo-studio/services/crawler-go/internal/contract"
	"github.com/nurunnobejisan/seo-studio/services/crawler-go/internal/discovery"
	"github.com/nurunnobejisan/seo-studio/services/crawler-go/internal/netsec"
)

const (
	defaultWorkers       = 4
	maxWorkers           = 8
	defaultMaxPages      = 25
	hardMaxPages         = 100
	defaultMaxDepth      = 3
	hardMaxDepth         = 5
	defaultPageTimeout   = 10 * time.Second
	defaultBodyByteLimit = 2_000_000
)

var ErrInvalidRequest = errors.New("invalid crawl request")

type CrawlRequest struct {
	URL      string `json:"url"`
	MaxPages *int   `json:"maxPages,omitempty"`
	MaxDepth *int   `json:"maxDepth,omitempty"`
}

type Provenance string

const (
	ProvenanceMeasured    Provenance = "measured"
	ProvenanceEstimated   Provenance = "estimated"
	ProvenanceUnavailable Provenance = "unavailable"
)

type CrawlResult struct {
	Snapshots  []contract.PageSnapshot `json:"snapshots"`
	Provenance map[string]Provenance   `json:"provenance"`
	Warnings   []string                `json:"warnings"`
	Truncated  bool                    `json:"truncated"`
}

type SnapshotEvent struct {
	Snapshot   contract.PageSnapshot `json:"snapshot"`
	Provenance map[string]Provenance `json:"provenance"`
}

type PoolConfig struct {
	Client         *http.Client
	Limiter        *discovery.HostLimiter
	Workers        int
	RequestTimeout time.Duration
	MaxBodyBytes   int64
}

type Pool struct {
	client         *http.Client
	limiter        *discovery.HostLimiter
	workers        int
	requestTimeout time.Duration
	maxBodyBytes   int64
}

type crawlJob struct {
	url   string
	depth int
}

type pageResult struct {
	job     crawlJob
	page    parsedPage
	warning string
	err     error
}

func NewPool(config PoolConfig) *Pool {
	if config.RequestTimeout <= 0 {
		config.RequestTimeout = defaultPageTimeout
	}
	if config.Client == nil {
		config.Client = netsec.NewHTTPClient(config.RequestTimeout, netsec.DefaultMaxRedirects)
	}
	if config.Limiter == nil {
		config.Limiter = discovery.NewHostLimiter(2)
	}
	if config.Workers <= 0 {
		config.Workers = defaultWorkers
	}
	if config.Workers > maxWorkers {
		config.Workers = maxWorkers
	}
	if config.MaxBodyBytes <= 0 {
		config.MaxBodyBytes = defaultBodyByteLimit
	}
	return &Pool{
		client:         config.Client,
		limiter:        config.Limiter,
		workers:        config.Workers,
		requestTimeout: config.RequestTimeout,
		maxBodyBytes:   config.MaxBodyBytes,
	}
}

func ValidateCrawlRequest(input CrawlRequest) error {
	_, _, _, err := normalizeCrawlRequest(input)
	return err
}

func normalizeCrawlRequest(input CrawlRequest) (*url.URL, int, int, error) {
	start, err := url.Parse(strings.TrimSpace(input.URL))
	if err != nil {
		return nil, 0, 0, fmt.Errorf("%w: invalid crawl URL: %v", ErrInvalidRequest, err)
	}
	if err := netsec.ValidateURL(start); err != nil {
		return nil, 0, 0, fmt.Errorf("%w: %v", ErrInvalidRequest, err)
	}
	startURL, ok := discovery.NormalizeSitemapURL(start.String(), start, canonicalHost(start.Hostname()))
	if !ok {
		return nil, 0, 0, fmt.Errorf("%w: crawl URL could not be normalized", ErrInvalidRequest)
	}
	start, err = url.Parse(startURL)
	if err != nil {
		return nil, 0, 0, fmt.Errorf("%w: normalized crawl URL is invalid", ErrInvalidRequest)
	}

	maxPages := defaultMaxPages
	if input.MaxPages != nil {
		maxPages = *input.MaxPages
	}
	if maxPages < 1 || maxPages > hardMaxPages {
		return nil, 0, 0, fmt.Errorf("%w: maxPages must be between 1 and %d", ErrInvalidRequest, hardMaxPages)
	}
	maxDepth := defaultMaxDepth
	if input.MaxDepth != nil {
		maxDepth = *input.MaxDepth
	}
	if maxDepth < 0 || maxDepth > hardMaxDepth {
		return nil, 0, 0, fmt.Errorf("%w: maxDepth must be between 0 and %d", ErrInvalidRequest, hardMaxDepth)
	}
	return start, maxPages, maxDepth, nil
}

func (pool *Pool) Crawl(
	ctx context.Context,
	input CrawlRequest,
	onSnapshot func(SnapshotEvent) error,
) (CrawlResult, error) {
	result := CrawlResult{
		Snapshots:  []contract.PageSnapshot{},
		Provenance: snapshotProvenance(),
		Warnings:   []string{},
	}
	start, maxPages, maxDepth, err := normalizeCrawlRequest(input)
	if err != nil {
		return result, err
	}

	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	if err := pool.limiter.Wait(ctx, start.Hostname(), 0); err != nil {
		return result, err
	}
	robots, robotsErr := discovery.FetchRobots(ctx, pool.client, start.Scheme+"://"+start.Host, discovery.DefaultUserAgent)
	if ctx.Err() != nil {
		return result, ctx.Err()
	}
	if robotsErr != nil {
		result.Warnings = append(result.Warnings, robotsErr.Error())
	}
	sitemap := discovery.SitemapResult{}
	if robotsErr == nil && maxDepth > 0 {
		var sitemapErr error
		sitemap, sitemapErr = discovery.DiscoverSitemaps(ctx, pool.client, start.String(), robots.Sitemaps, discovery.SitemapOptions{
			MaxDepth:   3,
			MaxURLs:    hardMaxPages * 10,
			Limiter:    pool.limiter,
			CrawlDelay: robots.CrawlDelay,
		})
		if sitemapErr != nil {
			if ctx.Err() != nil {
				return result, ctx.Err()
			}
			result.Warnings = append(result.Warnings, sitemapErr.Error())
		} else {
			result.Warnings = append(result.Warnings, sitemap.Warnings...)
			result.Truncated = sitemap.Truncated
		}
	}

	frontier := make([]crawlJob, 0, maxPages)
	queued := make(map[string]struct{}, maxPages)
	seed := func(raw string, depth int) {
		normalized, valid := discovery.NormalizeSitemapURL(raw, start, canonicalHost(start.Hostname()))
		if !valid {
			return
		}
		if _, exists := queued[normalized]; exists {
			return
		}
		if depth > maxDepth || len(queued) >= maxPages {
			result.Truncated = true
			return
		}
		target, parseErr := url.Parse(normalized)
		if parseErr != nil || !robots.Allows(target) {
			return
		}
		queued[normalized] = struct{}{}
		frontier = append(frontier, crawlJob{url: normalized, depth: depth})
	}
	seed(start.String(), 0)
	if maxDepth > 0 {
		for _, pageURL := range sitemap.URLs {
			seed(pageURL, 1)
		}
	}
	if sitemap.Truncated {
		result.Truncated = true
	}
	if len(frontier) == 0 {
		return result, nil
	}

	jobs := make(chan crawlJob)
	results := make(chan pageResult, pool.workers)
	var workers sync.WaitGroup
	for range pool.workers {
		workers.Add(1)
		go func() {
			defer workers.Done()
			for {
				select {
				case <-ctx.Done():
					return
				case job, open := <-jobs:
					if !open {
						return
					}
					results <- pool.fetchPage(ctx, job, robots.CrawlDelay)
				}
			}
		}()
	}

	inFlight := 0
	scheduled := 0
	var terminalErr error
	for len(frontier) > 0 || inFlight > 0 {
		if terminalErr != nil {
			break
		}
		for len(frontier) > 0 && inFlight < pool.workers && scheduled < maxPages {
			job := frontier[0]
			frontier = frontier[1:]
			select {
			case jobs <- job:
				inFlight++
				scheduled++
			case <-ctx.Done():
				terminalErr = ctx.Err()
			}
			if terminalErr != nil {
				break
			}
		}
		if scheduled >= maxPages && len(frontier) > 0 {
			result.Truncated = true
		}
		if terminalErr != nil || inFlight == 0 {
			break
		}

		select {
		case <-ctx.Done():
			terminalErr = ctx.Err()
		case page := <-results:
			if ctx.Err() != nil {
				terminalErr = ctx.Err()
				break
			}
			inFlight--
			if page.err != nil {
				result.Warnings = append(result.Warnings, fmt.Sprintf("%s: %v", page.job.url, page.err))
				continue
			}
			if page.warning != "" {
				result.Warnings = append(result.Warnings, fmt.Sprintf("%s: %s", page.job.url, page.warning))
			}
			result.Snapshots = append(result.Snapshots, page.page.snapshot)
			if onSnapshot != nil {
				if err := onSnapshot(SnapshotEvent{
					Snapshot:   page.page.snapshot,
					Provenance: snapshotProvenance(),
				}); err != nil {
					terminalErr = fmt.Errorf("stream crawl snapshot: %w", err)
					cancel()
					continue
				}
			}
			if page.job.depth >= maxDepth {
				if len(page.page.internalURLs) > 0 {
					result.Truncated = true
				}
				continue
			}
			for _, link := range page.page.internalURLs {
				seed(link, page.job.depth+1)
			}
		}
	}

	close(jobs)
	cancel()
	workers.Wait()
	if terminalErr != nil {
		return result, terminalErr
	}
	return result, nil
}

func (pool *Pool) fetchPage(ctx context.Context, job crawlJob, crawlDelay time.Duration) pageResult {
	pageCtx, cancel := context.WithTimeout(ctx, pool.requestTimeout)
	defer cancel()
	parsedURL, err := url.Parse(job.url)
	if err != nil {
		return pageResult{job: job, err: err}
	}
	if err := pool.limiter.Wait(pageCtx, parsedURL.Hostname(), crawlDelay); err != nil {
		return pageResult{job: job, err: err}
	}
	request, err := http.NewRequestWithContext(pageCtx, http.MethodGet, job.url, nil)
	if err != nil {
		return pageResult{job: job, err: err}
	}
	request.Header.Set("User-Agent", discovery.DefaultUserAgent)
	request.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
	response, err := pool.client.Do(request)
	if err != nil {
		return pageResult{job: job, err: err}
	}
	defer response.Body.Close()
	finalURL := job.url
	if response.Request != nil && response.Request.URL != nil {
		finalURL = response.Request.URL.String()
	}
	final, err := url.Parse(finalURL)
	if err != nil || canonicalHost(final.Hostname()) != canonicalHost(parsedURL.Hostname()) {
		return pageResult{job: job, err: errors.New("redirect left the crawl host")}
	}
	body, err := io.ReadAll(io.LimitReader(response.Body, pool.maxBodyBytes+1))
	if err != nil {
		return pageResult{job: job, err: fmt.Errorf("read response body: %w", err)}
	}
	if int64(len(body)) > pool.maxBodyBytes {
		return pageResult{job: job, err: fmt.Errorf("response body exceeds %d bytes", pool.maxBodyBytes)}
	}

	contentType := strings.ToLower(response.Header.Get("Content-Type"))
	if contentType != "" && !strings.Contains(contentType, "text/html") &&
		!strings.Contains(contentType, "application/xhtml+xml") {
		return pageResult{
			job:     job,
			page:    parsedPage{snapshot: emptySnapshot(finalURL, response.StatusCode)},
			warning: "non-HTML content type; returned an empty measured snapshot",
		}
	}
	return pageResult{
		job:  job,
		page: parseHTML(body, finalURL, response.Header.Get("Content-Language"), response.StatusCode),
	}
}

func snapshotProvenance() map[string]Provenance {
	return map[string]Provenance{
		"url":                     ProvenanceMeasured,
		"hostname":                ProvenanceMeasured,
		"title":                   ProvenanceMeasured,
		"metaDescription":         ProvenanceMeasured,
		"canonical":               ProvenanceMeasured,
		"metaRobots":              ProvenanceMeasured,
		"language":                ProvenanceMeasured,
		"headings":                ProvenanceMeasured,
		"images":                  ProvenanceMeasured,
		"links":                   ProvenanceMeasured,
		"wordCount":               ProvenanceMeasured,
		"textContent":             ProvenanceMeasured,
		"jsonLd":                  ProvenanceMeasured,
		"scriptSrcs":              ProvenanceMeasured,
		"openGraph":               ProvenanceMeasured,
		"twitter":                 ProvenanceMeasured,
		"hasViewport":             ProvenanceMeasured,
		"reservationWidgets":      ProvenanceEstimated,
		"renderedImageDimensions": ProvenanceUnavailable,
		"linkStatusCode":          ProvenanceUnavailable,
		"fetchStatus":             ProvenanceMeasured,
	}
}
