package discovery

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/nurunnobejisan/seo-studio/services/crawler-go/internal/netsec"
)

const (
	DefaultUserAgent    = "SeoStudioCrawler/1.0 (+https://seo-studio-one.vercel.app)"
	maxRobotsBytes      = 512 * 1024
	maxCrawlDelay       = time.Hour
	defaultRequestsRate = 2
)

var ErrRobotsUnavailable = errors.New("robots.txt unavailable; crawl disallowed")

type RobotsRules struct {
	Allow      []string
	Disallow   []string
	Sitemaps   []string
	CrawlDelay time.Duration
}

type robotsGroup struct {
	agents     []string
	allow      []string
	disallow   []string
	crawlDelay time.Duration
	directives bool
}

func ParseRobots(raw, userAgent string) RobotsRules {
	rules, err := parseRobots(strings.NewReader(raw), userAgent)
	if err != nil {
		return disallowAll()
	}
	return rules
}

func parseRobots(reader io.Reader, userAgent string) (RobotsRules, error) {
	var groups []robotsGroup
	var sitemaps []string
	var current *robotsGroup

	limited := &io.LimitedReader{R: reader, N: maxRobotsBytes + 1}
	scanner := bufio.NewScanner(limited)
	scanner.Buffer(make([]byte, 4096), maxRobotsBytes+1)
	for scanner.Scan() {
		rawLine := scanner.Text()
		line, _, _ := strings.Cut(rawLine, "#")
		line = strings.TrimSpace(line)
		if line == "" {
			current = nil
			continue
		}
		directive, value, found := strings.Cut(line, ":")
		if !found {
			continue
		}
		directive = strings.ToLower(strings.TrimSpace(directive))
		value = strings.TrimSpace(value)
		switch directive {
		case "user-agent":
			if current == nil || current.directives {
				groups = append(groups, robotsGroup{})
				current = &groups[len(groups)-1]
			}
			if value != "" {
				current.agents = append(current.agents, strings.ToLower(value))
			}
		case "sitemap":
			if value != "" && !containsExact(sitemaps, value) {
				sitemaps = append(sitemaps, value)
			}
		case "allow", "disallow":
			if current == nil || value == "" {
				continue
			}
			current.directives = true
			if directive == "allow" {
				current.allow = append(current.allow, value)
			} else {
				current.disallow = append(current.disallow, value)
			}
		case "crawl-delay":
			if current == nil {
				continue
			}
			if delay, ok := parseCrawlDelay(value); ok {
				current.crawlDelay = delay
				current.directives = true
			}
		}
		if err := scanner.Err(); err != nil {
			return disallowAll(), fmt.Errorf("read robots.txt: %w", err)
		}
		if limited.N == 0 {
			return disallowAll(), fmt.Errorf("robots.txt exceeds %d bytes", maxRobotsBytes)
		}
	}

	token := strings.ToLower(strings.TrimSpace(userAgent))
	if token == "" {
		token = strings.ToLower(DefaultUserAgent)
	}
	var specific, wildcard []robotsGroup
	for _, group := range groups {
		for _, agent := range group.agents {
			if agent == "*" {
				wildcard = append(wildcard, group)
			} else if strings.Contains(token, agent) {
				specific = append(specific, group)
				break
			}
		}
	}
	selected := specific
	if len(selected) == 0 {
		selected = wildcard
	}

	rules := RobotsRules{Sitemaps: sitemaps}
	for _, group := range selected {
		rules.Allow = append(rules.Allow, group.allow...)
		rules.Disallow = append(rules.Disallow, group.disallow...)
		if group.crawlDelay > rules.CrawlDelay {
			rules.CrawlDelay = group.crawlDelay
		}
	}
	return rules, nil
}

func (rules RobotsRules) Allows(target *url.URL) bool {
	if target == nil {
		return false
	}
	path := target.EscapedPath()
	if path == "" {
		path = "/"
	}
	if target.RawQuery != "" {
		path += "?" + target.RawQuery
	}

	bestLength := -1
	allowed := true
	for _, rule := range rules.Disallow {
		if matched, length := matchRobotsRule(path, rule); matched && length > bestLength {
			bestLength = length
			allowed = false
		}
	}
	for _, rule := range rules.Allow {
		if matched, length := matchRobotsRule(path, rule); matched && length >= bestLength {
			bestLength = length
			allowed = true
		}
	}
	return allowed
}

func FetchRobots(ctx context.Context, client *http.Client, origin, userAgent string) (RobotsRules, error) {
	if client == nil {
		return disallowAll(), fmt.Errorf("%w: an SSRF-safe HTTP client is required", ErrRobotsUnavailable)
	}
	parsed, err := url.Parse(origin)
	if err != nil || !parsed.IsAbs() || parsed.Hostname() == "" {
		return disallowAll(), fmt.Errorf("invalid robots origin %q", origin)
	}
	parsed.Path = "/robots.txt"
	parsed.RawPath = ""
	parsed.RawQuery = ""
	parsed.Fragment = ""
	if err := netsec.ValidateURL(parsed); err != nil {
		return disallowAll(), err
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, parsed.String(), nil)
	if err != nil {
		return disallowAll(), err
	}
	if userAgent == "" {
		userAgent = DefaultUserAgent
	}
	request.Header.Set("User-Agent", userAgent)
	response, err := client.Do(request)
	if err != nil {
		return disallowAll(), fmt.Errorf("%w: %v", ErrRobotsUnavailable, err)
	}
	defer response.Body.Close()

	if response.StatusCode == http.StatusNotFound {
		return RobotsRules{}, nil
	}
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return disallowAll(), fmt.Errorf("%w: HTTP %d", ErrRobotsUnavailable, response.StatusCode)
	}
	rules, err := parseRobots(response.Body, userAgent)
	if err != nil {
		return disallowAll(), fmt.Errorf("%w: %v", ErrRobotsUnavailable, err)
	}
	return rules, nil
}

func disallowAll() RobotsRules {
	return RobotsRules{Disallow: []string{"/"}}
}

func parseCrawlDelay(raw string) (time.Duration, bool) {
	seconds, err := strconv.ParseFloat(strings.TrimSpace(raw), 64)
	if err != nil || math.IsNaN(seconds) || math.IsInf(seconds, 0) || seconds < 0 {
		return 0, false
	}
	if seconds >= maxCrawlDelay.Seconds() {
		return maxCrawlDelay, true
	}
	delay := time.Duration(seconds * float64(time.Second))
	return delay, true
}

func matchRobotsRule(path, rule string) (bool, int) {
	rule = strings.TrimSpace(rule)
	if rule == "" {
		return false, 0
	}
	anchoredEnd := strings.HasSuffix(rule, "$")
	pattern := strings.TrimSuffix(rule, "$")
	var expression strings.Builder
	expression.WriteByte('^')
	for _, char := range pattern {
		if char == '*' {
			expression.WriteString(".*")
		} else {
			expression.WriteString(regexpQuote(char))
		}
	}
	if anchoredEnd {
		expression.WriteByte('$')
	}
	matched, err := regexp.MatchString(expression.String(), path)
	if err != nil {
		return false, 0
	}
	return matched, len(pattern)
}

func regexpQuote(char rune) string {
	if strings.ContainsRune(`.+?^${}()|[]\`, char) {
		return `\` + string(char)
	}
	return string(char)
}

func containsExact(values []string, value string) bool {
	for _, candidate := range values {
		if candidate == value {
			return true
		}
	}
	return false
}

type HostLimiter struct {
	mu       sync.Mutex
	interval time.Duration
	next     map[string]time.Time
}

func NewHostLimiter(maxRequestsPerSecond int) *HostLimiter {
	if maxRequestsPerSecond <= 0 {
		maxRequestsPerSecond = defaultRequestsRate
	}
	return newHostLimiter(time.Second / time.Duration(maxRequestsPerSecond))
}

func newHostLimiter(interval time.Duration) *HostLimiter {
	return &HostLimiter{interval: interval, next: make(map[string]time.Time)}
}

func (limiter *HostLimiter) Wait(ctx context.Context, host string, crawlDelay time.Duration) error {
	host = strings.ToLower(strings.TrimSuffix(strings.TrimSpace(host), "."))
	if host == "" {
		return errors.New("host is required for crawl rate limiting")
	}
	interval := limiter.interval
	if crawlDelay > interval {
		interval = crawlDelay
	}

	now := time.Now()
	limiter.mu.Lock()
	start := now
	if available := limiter.next[host]; available.After(start) {
		start = available
	}
	limiter.next[host] = start.Add(interval)
	limiter.mu.Unlock()

	delay := time.Until(start)
	if delay <= 0 {
		return ctx.Err()
	}
	timer := time.NewTimer(delay)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}
