package discovery

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/nurunnobejisan/seo-studio/services/crawler-go/internal/netsec"
)

const (
	defaultSitemapDepth    = 3
	defaultSitemapURLCap   = 5000
	defaultSitemapCountCap = 100
	defaultSitemapByteCap  = 5 * 1024 * 1024
)

type SitemapDocument struct {
	IsIndex   bool
	Locations []string
}

type SitemapOptions struct {
	MaxDepth    int
	MaxURLs     int
	MaxSitemaps int
	MaxBytes    int64
	UserAgent   string
	Limiter     *HostLimiter
	CrawlDelay  time.Duration
}

type SitemapResult struct {
	URLs            []string
	Warnings        []string
	SitemapsFetched int
	Truncated       bool
}

type sitemapTask struct {
	url   string
	depth int
}

func ParseSitemapXML(data []byte, maxLocations int) (SitemapDocument, error) {
	if maxLocations <= 0 {
		maxLocations = defaultSitemapURLCap
	}
	decoder := xml.NewDecoder(bytes.NewReader(data))
	decoder.Strict = true
	document := SitemapDocument{}
	rootFound := false
	for {
		token, err := decoder.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return SitemapDocument{}, fmt.Errorf("parse sitemap XML: %w", err)
		}
		switch element := token.(type) {
		case xml.StartElement:
			if !rootFound {
				rootFound = true
				switch element.Name.Local {
				case "urlset":
					document.IsIndex = false
				case "sitemapindex":
					document.IsIndex = true
				default:
					return SitemapDocument{}, fmt.Errorf("unsupported sitemap root element %q", element.Name.Local)
				}
			}
			if element.Name.Local == "loc" {
				var location string
				if err := decoder.DecodeElement(&location, &element); err != nil {
					return SitemapDocument{}, fmt.Errorf("read sitemap location: %w", err)
				}
				location = strings.TrimSpace(location)
				if location != "" {
					if len(document.Locations) >= maxLocations {
						return SitemapDocument{}, fmt.Errorf("sitemap exceeds %d locations", maxLocations)
					}
					document.Locations = append(document.Locations, location)
				}
			}
		}
	}
	if !rootFound {
		return SitemapDocument{}, errors.New("sitemap XML has no document element")
	}
	return document, nil
}

func DiscoverSitemaps(
	ctx context.Context,
	client *http.Client,
	startURL string,
	robotsSitemaps []string,
	options SitemapOptions,
) (SitemapResult, error) {
	if client == nil {
		return SitemapResult{}, errors.New("an SSRF-safe HTTP client is required")
	}
	start, err := url.Parse(startURL)
	if err != nil {
		return SitemapResult{}, fmt.Errorf("parse start URL: %w", err)
	}
	if err := netsec.ValidateURL(start); err != nil {
		return SitemapResult{}, err
	}

	options = normalizeSitemapOptions(options)
	userAgent := options.UserAgent
	if userAgent == "" {
		userAgent = DefaultUserAgent
	}
	origin := start.Scheme + "://" + start.Host
	canonicalHost := canonicalSitemapHost(start.Hostname())
	initial := append([]string(nil), robotsSitemaps...)
	initial = append(initial, origin+"/sitemap.xml", origin+"/sitemap_index.xml")

	result := SitemapResult{}
	queue := make([]sitemapTask, 0, len(initial))
	seenSitemaps := make(map[string]struct{})
	enqueue := func(raw string, depth int, base *url.URL) {
		normalized, ok := NormalizeSitemapURL(raw, base, canonicalHost)
		if !ok {
			return
		}
		if _, exists := seenSitemaps[normalized]; exists {
			return
		}
		seenSitemaps[normalized] = struct{}{}
		queue = append(queue, sitemapTask{url: normalized, depth: depth})
	}
	for _, raw := range initial {
		enqueue(raw, 0, start)
	}

	seenURLs := make(map[string]struct{})
	for len(queue) > 0 {
		if result.SitemapsFetched >= options.MaxSitemaps {
			result.Truncated = true
			break
		}
		task := queue[0]
		queue = queue[1:]
		result.SitemapsFetched++
		if options.Limiter != nil {
			parsed, parseErr := url.Parse(task.url)
			if parseErr != nil {
				result.Warnings = append(result.Warnings, fmt.Sprintf("%s: %v", task.url, parseErr))
				continue
			}
			if err := options.Limiter.Wait(ctx, parsed.Hostname(), options.CrawlDelay); err != nil {
				if ctx.Err() != nil {
					return result, ctx.Err()
				}
				result.Warnings = append(result.Warnings, fmt.Sprintf("%s: rate limit: %v", task.url, err))
				continue
			}
		}
		body, err := fetchSitemap(ctx, client, task.url, options)
		if err != nil {
			result.Warnings = append(result.Warnings, fmt.Sprintf("%s: %v", task.url, err))
			continue
		}
		document, err := ParseSitemapXML(body, options.MaxURLs+options.MaxSitemaps)
		if err != nil {
			result.Warnings = append(result.Warnings, fmt.Sprintf("%s: %v", task.url, err))
			continue
		}
		if document.IsIndex {
			if task.depth >= options.MaxDepth {
				if len(document.Locations) > 0 {
					result.Truncated = true
				}
				continue
			}
			for _, child := range document.Locations {
				enqueue(child, task.depth+1, start)
			}
			continue
		}

		for _, rawURL := range document.Locations {
			normalized, ok := NormalizeSitemapURL(rawURL, start, canonicalHost)
			if !ok {
				continue
			}
			if _, exists := seenURLs[normalized]; exists {
				continue
			}
			if len(result.URLs) >= options.MaxURLs {
				result.Truncated = true
				break
			}
			seenURLs[normalized] = struct{}{}
			result.URLs = append(result.URLs, normalized)
		}
	}
	return result, nil
}

func NormalizeSitemapURL(raw string, base *url.URL, expectedHost string) (string, bool) {
	reference, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return "", false
	}
	if base != nil {
		reference = base.ResolveReference(reference)
	}
	if err := netsec.ValidateURL(reference); err != nil {
		return "", false
	}
	if canonicalSitemapHost(reference.Hostname()) != expectedHost {
		return "", false
	}
	reference.Fragment = ""
	reference.RawFragment = ""

	query := reference.Query()
	for key := range query {
		lower := strings.ToLower(key)
		if strings.HasPrefix(lower, "utm_") || trackingParams[lower] {
			query.Del(key)
		}
	}
	reference.RawQuery = query.Encode()
	reference.ForceQuery = false
	if len(reference.Path) > 1 {
		reference.Path = strings.TrimRight(reference.Path, "/")
		reference.RawPath = ""
	}
	return reference.String(), true
}

func fetchSitemap(ctx context.Context, client *http.Client, target string, options SitemapOptions) ([]byte, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if err != nil {
		return nil, err
	}
	if err := netsec.ValidateURL(request.URL); err != nil {
		return nil, err
	}
	request.Header.Set("User-Agent", options.UserAgent)
	request.Header.Set("Accept", "application/xml,text/xml,application/gzip,*/*;q=0.8")
	response, err := client.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return nil, fmt.Errorf("HTTP %d", response.StatusCode)
	}
	compressed, err := io.ReadAll(io.LimitReader(response.Body, options.MaxBytes+1))
	if err != nil {
		return nil, fmt.Errorf("read response: %w", err)
	}
	if int64(len(compressed)) > options.MaxBytes {
		return nil, fmt.Errorf("compressed sitemap exceeds %d bytes", options.MaxBytes)
	}

	isGzip := strings.HasSuffix(strings.ToLower(request.URL.Path), ".gz") ||
		strings.EqualFold(response.Header.Get("Content-Encoding"), "gzip") ||
		(len(compressed) >= 2 && compressed[0] == 0x1f && compressed[1] == 0x8b)
	if !isGzip {
		return compressed, nil
	}
	reader, err := gzip.NewReader(bytes.NewReader(compressed))
	if err != nil {
		return nil, fmt.Errorf("open gzip sitemap: %w", err)
	}
	defer reader.Close()
	body, err := io.ReadAll(io.LimitReader(reader, options.MaxBytes+1))
	if err != nil {
		return nil, fmt.Errorf("decompress sitemap: %w", err)
	}
	if int64(len(body)) > options.MaxBytes {
		return nil, fmt.Errorf("decompressed sitemap exceeds %d bytes", options.MaxBytes)
	}
	return body, nil
}

func normalizeSitemapOptions(options SitemapOptions) SitemapOptions {
	if options.MaxDepth < 0 {
		options.MaxDepth = 0
	} else if options.MaxDepth == 0 {
		options.MaxDepth = defaultSitemapDepth
	}
	if options.MaxURLs <= 0 {
		options.MaxURLs = defaultSitemapURLCap
	}
	if options.MaxSitemaps <= 0 {
		options.MaxSitemaps = defaultSitemapCountCap
	}
	if options.MaxBytes <= 0 {
		options.MaxBytes = defaultSitemapByteCap
	}
	if options.UserAgent == "" {
		options.UserAgent = DefaultUserAgent
	}
	return options
}

func canonicalSitemapHost(host string) string {
	host = strings.ToLower(strings.TrimSuffix(host, "."))
	return strings.TrimPrefix(host, "www.")
}

var trackingParams = map[string]bool{
	"utm_source": true, "utm_medium": true, "utm_campaign": true,
	"utm_term": true, "utm_content": true, "utm_id": true,
	"gclid": true, "gclsrc": true, "dclid": true, "fbclid": true,
	"msclkid": true, "mc_cid": true, "mc_eid": true, "_ga": true,
	"_gl": true, "igshid": true,
}
