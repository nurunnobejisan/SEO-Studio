package netsec

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

type staticResolver []netip.Addr

func (r staticResolver) LookupNetIP(context.Context, string, string) ([]netip.Addr, error) {
	return []netip.Addr(r), nil
}

type resolverFunc func(context.Context, string) ([]netip.Addr, error)

func (f resolverFunc) LookupNetIP(ctx context.Context, _, host string) ([]netip.Addr, error) {
	return f(ctx, host)
}

func TestValidateIPBlocksPrivateReservedAndMappedRanges(t *testing.T) {
	blocked := []string{
		"0.0.0.0",
		"10.1.2.3",
		"100.64.0.1",
		"127.0.0.1",
		"169.254.169.254",
		"172.16.0.1",
		"192.168.1.1",
		"224.0.0.1",
		"240.0.0.1",
		"::",
		"::1",
		"fe80::1",
		"fc00::1",
		"fd00:ec2::254",
		"ff02::1",
		"::ffff:127.0.0.1",
		"::ffff:169.254.169.254",
		"::ffff:93.184.216.34",
	}
	for _, raw := range blocked {
		t.Run(raw, func(t *testing.T) {
			ip, err := netip.ParseAddr(raw)
			if err != nil {
				t.Fatal(err)
			}
			if err := validateIP(raw, ip); err == nil {
				t.Fatalf("validateIP(%q) unexpectedly allowed a blocked address", raw)
			}
		})
	}
}

func TestValidateIPAllowsPublicIPv4AndIPv6(t *testing.T) {
	for _, raw := range []string{"93.184.216.34", "2606:2800:220:1:248:1893:25c8:1946"} {
		t.Run(raw, func(t *testing.T) {
			ip, err := netip.ParseAddr(raw)
			if err != nil {
				t.Fatal(err)
			}
			if err := validateIP(raw, ip); err != nil {
				t.Fatalf("validateIP(%q) error = %v", raw, err)
			}
		})
	}
}

func TestValidateURLRestrictsSchemeCredentialsAndHostedAPIs(t *testing.T) {
	for _, raw := range []string{
		"ftp://example.com/",
		"https://user:pass@example.com/",
		"https://api.openai.com/v1/",
		"https://www.googleapis.com/",
		"http://printer.local/",
	} {
		t.Run(raw, func(t *testing.T) {
			target, err := url.Parse(raw)
			if err != nil {
				t.Fatal(err)
			}
			if err := ValidateURL(target); err == nil {
				t.Fatalf("ValidateURL(%q) unexpectedly succeeded", raw)
			}
		})
	}
}

func TestSafeDialRejectsAnyPrivateDNSAnswerBeforeConnecting(t *testing.T) {
	var dialCalls atomic.Int32
	resolver := staticResolver{
		netip.MustParseAddr("93.184.216.34"),
		netip.MustParseAddr("127.0.0.1"),
	}
	dial := func(context.Context, string, string) (net.Conn, error) {
		dialCalls.Add(1)
		return nil, errors.New("must not connect")
	}

	_, err := safeDialContext(context.Background(), "tcp", "target.example:443", resolver, dial)
	if err == nil {
		t.Fatal("safeDialContext() accepted a mixed public/private DNS response")
	}
	if got := dialCalls.Load(); got != 0 {
		t.Fatalf("dial called %d times before DNS policy rejection", got)
	}
}

func TestSafeDialPinsItsValidatedDNSAnswer(t *testing.T) {
	var lookups atomic.Int32
	resolver := resolverFunc(func(context.Context, string) ([]netip.Addr, error) {
		if lookups.Add(1) == 1 {
			return []netip.Addr{netip.MustParseAddr("93.184.216.34")}, nil
		}
		return []netip.Addr{netip.MustParseAddr("127.0.0.1")}, nil
	})
	var dialAddress string
	dial := func(_ context.Context, _, address string) (net.Conn, error) {
		dialAddress = address
		return nil, errors.New("stop after observing the pinned target")
	}

	_, _ = safeDialContext(context.Background(), "tcp", "target.example:443", resolver, dial)
	if got := lookups.Load(); got != 1 {
		t.Fatalf("DNS lookups = %d, want one pinned lookup", got)
	}
	if dialAddress != "93.184.216.34:443" {
		t.Fatalf("dial address = %q, want validated public IP", dialAddress)
	}
}

func TestSafeClientAllowsMockedPublicDNSAndTestServer(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("ok"))
	}))
	defer server.Close()
	_, serverPort, err := net.SplitHostPort(strings.TrimPrefix(server.URL, "http://"))
	if err != nil {
		t.Fatal(err)
	}

	client := clientForServer(t, server.URL, DefaultMaxRedirects)

	response, err := client.Get("http://public.example:" + serverPort + "/")
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", response.StatusCode)
	}
}

func TestRedirectToPrivateIPIsRejectedBeforeSecondRequest(t *testing.T) {
	var requests atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		requests.Add(1)
		w.Header().Set("Location", "http://[::ffff:127.0.0.1]/admin")
		w.WriteHeader(http.StatusFound)
	}))
	defer server.Close()

	client := clientForServer(t, server.URL, DefaultMaxRedirects)
	_, err := client.Get(publicURLForServer(t, server.URL))
	if err == nil {
		t.Fatal("client followed redirect to mapped loopback address")
	}
	if got := requests.Load(); got != 1 {
		t.Fatalf("server requests = %d, want only the initial redirect response", got)
	}
}

func TestRedirectLimitIsEnforced(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Location", r.URL.Path+"next")
		w.WriteHeader(http.StatusFound)
	}))
	defer server.Close()

	client := clientForServer(t, server.URL, 2)
	_, err := client.Get(publicURLForServer(t, server.URL))
	if !errors.Is(err, ErrTooManyRedirects) {
		t.Fatalf("error = %v, want ErrTooManyRedirects", err)
	}
}

func TestControlHookRejectsMappedAddress(t *testing.T) {
	err := validateControlAddress("tcp6", "[::ffff:127.0.0.1]:80", nil)
	if err == nil {
		t.Fatal("Control hook accepted mapped loopback")
	}
}

func TestControlHookAllowsPublicAddress(t *testing.T) {
	if err := validateControlAddress("tcp", "93.184.216.34:443", nil); err != nil {
		t.Fatalf("Control hook rejected public address: %v", err)
	}
}

func clientForServer(t *testing.T, serverURL string, redirects int) *http.Client {
	t.Helper()
	serverHost, _, err := net.SplitHostPort(strings.TrimPrefix(serverURL, "http://"))
	if err != nil {
		t.Fatal(err)
	}
	resolver := resolverFunc(func(context.Context, string) ([]netip.Addr, error) {
		return []netip.Addr{netip.MustParseAddr("93.184.216.34")}, nil
	})
	client := newHTTPClient(clientOptions{
		resolver: resolver,
		timeout:  time.Second,
		redirect: redirects,
		dial: func(ctx context.Context, network, address string) (net.Conn, error) {
			host, port, err := net.SplitHostPort(address)
			if err != nil {
				return nil, err
			}
			if host != "93.184.216.34" {
				return nil, errors.New("safe dial did not pin the mocked public DNS result")
			}
			return (&net.Dialer{}).DialContext(ctx, network, net.JoinHostPort(serverHost, port))
		},
	})
	t.Cleanup(client.CloseIdleConnections)
	return client
}

func publicURLForServer(t *testing.T, serverURL string) string {
	t.Helper()
	_, port, err := net.SplitHostPort(strings.TrimPrefix(serverURL, "http://"))
	if err != nil {
		t.Fatal(err)
	}
	return "http://public.example:" + port + "/"
}
