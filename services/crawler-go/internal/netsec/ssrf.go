package netsec

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"syscall"
	"time"
)

const DefaultMaxRedirects = 5

var (
	ErrUnsupportedScheme = errors.New("crawler only permits http and https URLs")
	ErrTooManyRedirects  = errors.New("crawler redirect limit exceeded")

	blockedIPv4Prefixes = parsePrefixes(
		"0.0.0.0/8",
		"10.0.0.0/8",
		"100.64.0.0/10",
		"127.0.0.0/8",
		"169.254.0.0/16",
		"172.16.0.0/12",
		"192.0.0.0/24",
		"192.0.2.0/24",
		"192.168.0.0/16",
		"198.18.0.0/15",
		"198.51.100.0/24",
		"203.0.113.0/24",
		"224.0.0.0/4",
		"240.0.0.0/4",
	)
	blockedIPv6Prefixes = parsePrefixes(
		"::/128",
		"::1/128",
		"64:ff9b::/96",
		"2001::/23",
		"2001:db8::/32",
		"2002::/16",
		"fc00::/7",
		"fe80::/10",
		"ff00::/8",
	)
)

type UnsafeAddressError struct {
	Host   string
	IP     netip.Addr
	Reason string
}

func (e *UnsafeAddressError) Error() string {
	return fmt.Sprintf("outbound address for %q is blocked: %s (%s)", e.Host, e.Reason, e.IP)
}

type Resolver interface {
	LookupNetIP(context.Context, string, string) ([]netip.Addr, error)
}

type dialContextFunc func(context.Context, string, string) (net.Conn, error)

type clientOptions struct {
	resolver Resolver
	dial     dialContextFunc
	timeout  time.Duration
	redirect int
}

func NewHTTPClient(timeout time.Duration, maxRedirects int) *http.Client {
	return newHTTPClient(clientOptions{timeout: timeout, redirect: maxRedirects})
}

func newHTTPClient(options clientOptions) *http.Client {
	resolver := options.resolver
	if resolver == nil {
		resolver = net.DefaultResolver
	}
	timeout := options.timeout
	if timeout <= 0 {
		timeout = 10 * time.Second
	}
	redirectLimit := options.redirect
	if redirectLimit <= 0 {
		redirectLimit = DefaultMaxRedirects
	}

	dial := options.dial
	if dial == nil {
		dialer := &net.Dialer{
			Timeout:   timeout,
			KeepAlive: 30 * time.Second,
			Control:   validateControlAddress,
		}
		dial = dialer.DialContext
	}

	transport := &http.Transport{
		Proxy: nil,
		DialContext: func(ctx context.Context, network, address string) (net.Conn, error) {
			return safeDialContext(ctx, network, address, resolver, dial)
		},
		ForceAttemptHTTP2: true,
	}

	return &http.Client{
		Transport: transport,
		Timeout:   timeout,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) > redirectLimit {
				return ErrTooManyRedirects
			}
			if err := ValidateURL(req.URL); err != nil {
				return err
			}
			return validateResolvedHost(req.Context(), resolver, req.URL.Hostname())
		},
	}
}

func ValidateURL(target *url.URL) error {
	if target == nil || !target.IsAbs() || target.Hostname() == "" {
		return errors.New("a valid absolute target URL is required")
	}
	if target.Scheme != "http" && target.Scheme != "https" {
		return ErrUnsupportedScheme
	}
	if target.User != nil {
		return errors.New("outbound URLs must not embed credentials")
	}

	return validateHost(target.Hostname())
}

func validateHost(rawHost string) error {
	host := normalizeHost(rawHost)
	if isForbiddenEgressHost(host) {
		return fmt.Errorf("outbound host is a hosted LLM/SEO API and is never allowed: %s", host)
	}
	if host == "localhost" || strings.HasSuffix(host, ".local") || strings.HasSuffix(host, ".internal") {
		return fmt.Errorf("local or internal hostnames are not allowed: %s", host)
	}
	if ip, err := netip.ParseAddr(host); err == nil {
		return validateIP(host, ip)
	}
	return nil
}

func validateIP(host string, ip netip.Addr) error {
	if ip.Zone() != "" {
		ip = ip.WithZone("")
	}
	if ip.Is4In6() {
		return &UnsafeAddressError{Host: host, IP: ip, Reason: "IPv4-mapped IPv6 addresses are not allowed"}
	}

	var blocked []netip.Prefix
	if ip.Is4() {
		blocked = blockedIPv4Prefixes
	} else if ip.Is6() {
		blocked = blockedIPv6Prefixes
	} else {
		return &UnsafeAddressError{Host: host, IP: ip, Reason: "invalid IP address"}
	}
	for _, prefix := range blocked {
		if prefix.Contains(ip) {
			return &UnsafeAddressError{Host: host, IP: ip, Reason: "private or reserved network"}
		}
	}
	if !ip.IsGlobalUnicast() || ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast() ||
		ip.IsLinkLocalMulticast() || ip.IsMulticast() || ip.IsUnspecified() {
		return &UnsafeAddressError{Host: host, IP: ip, Reason: "non-public address"}
	}
	return nil
}

func validateResolvedHost(ctx context.Context, resolver Resolver, host string) error {
	_, err := resolveSafeAddresses(ctx, resolver, host)
	return err
}

func resolveSafeAddresses(ctx context.Context, resolver Resolver, host string) ([]netip.Addr, error) {
	if err := validateHost(host); err != nil {
		return nil, err
	}
	if ip, err := netip.ParseAddr(strings.Trim(host, "[]")); err == nil {
		if err := validateIP(host, ip); err != nil {
			return nil, err
		}
		ip = ip.Unmap()
		return []netip.Addr{ip}, nil
	}
	addresses, err := resolver.LookupNetIP(ctx, "ip", host)
	if err != nil {
		return nil, fmt.Errorf("resolve outbound hostname %q: %w", host, err)
	}
	if len(addresses) == 0 {
		return nil, fmt.Errorf("hostname %q resolved to no addresses", host)
	}
	for _, address := range addresses {
		if err := validateIP(host, address); err != nil {
			return nil, err
		}
	}
	return addresses, nil
}

func safeDialContext(
	ctx context.Context,
	network string,
	address string,
	resolver Resolver,
	dial dialContextFunc,
) (net.Conn, error) {
	host, port, err := net.SplitHostPort(address)
	if err != nil {
		return nil, fmt.Errorf("parse outbound socket address: %w", err)
	}
	addresses, err := resolveSafeAddresses(ctx, resolver, host)
	if err != nil {
		return nil, err
	}

	var dialErrors []error
	for _, ip := range addresses {
		ip = ip.Unmap()
		if network == "tcp4" && !ip.Is4() || network == "tcp6" && !ip.Is6() {
			continue
		}
		target := net.JoinHostPort(ip.String(), port)
		conn, dialErr := dial(ctx, network, target)
		if dialErr == nil {
			return conn, nil
		}
		dialErrors = append(dialErrors, dialErr)
	}
	if len(dialErrors) == 0 {
		return nil, fmt.Errorf("hostname %q has no addresses for network %s", host, network)
	}
	return nil, errors.Join(dialErrors...)
}

func validateControlAddress(network string, address string, _ syscall.RawConn) error {
	host, _, err := net.SplitHostPort(address)
	if err != nil {
		return fmt.Errorf("parse connected socket address: %w", err)
	}
	ip, err := netip.ParseAddr(strings.Trim(host, "[]"))
	if err != nil {
		return fmt.Errorf("socket address is not an IP literal: %q", host)
	}
	if err := validateIP(host, ip); err != nil {
		return err
	}
	return nil
}

func isForbiddenEgressHost(host string) bool {
	for _, forbidden := range []string{
		"api.openai.com",
		"api.anthropic.com",
		"api.groq.com",
		"openrouter.ai",
		"googleapis.com",
		"api.perplexity.ai",
		"api.semrush.com",
		"api.visibilitysuite.ai",
		"text.pollinations.ai",
		"api.pollinations.ai",
	} {
		if host == forbidden || strings.HasSuffix(host, "."+forbidden) {
			return true
		}
	}
	return false
}

func normalizeHost(host string) string {
	host = strings.TrimSuffix(strings.ToLower(strings.Trim(host, "[]")), ".")
	return strings.TrimPrefix(host, "www.")
}

func parsePrefixes(values ...string) []netip.Prefix {
	prefixes := make([]netip.Prefix, 0, len(values))
	for _, value := range values {
		prefixes = append(prefixes, netip.MustParsePrefix(value))
	}
	return prefixes
}
