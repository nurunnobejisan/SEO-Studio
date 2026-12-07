package discovery

import (
	"bytes"
	"compress/gzip"
	"context"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestParseSitemapXMLRecognizesUrlsetsAndIndexes(t *testing.T) {
	child, err := os.ReadFile(filepath.Join("testdata", "child.xml"))
	if err != nil {
		t.Fatal(err)
	}
	urlset, err := ParseSitemapXML(child, 10)
	if err != nil {
		t.Fatal(err)
	}
	if urlset.IsIndex || len(urlset.Locations) != 4 {
		t.Fatalf("urlset = %#v", urlset)
	}

	index, err := os.ReadFile(filepath.Join("testdata", "sitemap-index.xml"))
	if err != nil {
		t.Fatal(err)
	}
	document, err := ParseSitemapXML(index, 10)
	if err != nil {
		t.Fatal(err)
	}
	if !document.IsIndex || len(document.Locations) != 3 {
		t.Fatalf("index = %#v", document)
	}
	if _, err := ParseSitemapXML(index, 2); err == nil {
		t.Fatal("parser accepted more locations than the configured cap")
	}
}

func TestDiscoverSitemapsRecursesGzipAndDeduplicates(t *testing.T) {
	fixtures := map[string][]byte{
		"/sitemap-index.xml": readFixture(t, "sitemap-index.xml"),
		"/child.xml":         readFixture(t, "child.xml"),
		"/nested-index.xml":  readFixture(t, "nested-index.xml"),
		"/menu.xml.gz":       gzipFixture(t, readFixture(t, "menu.xml")),
	}
	client := fixtureClient(fixtures)
	result, err := DiscoverSitemaps(
		context.Background(),
		client,
		"https://example.com/",
		[]string{"https://example.com/sitemap-index.xml"},
		SitemapOptions{MaxDepth: 1, MaxURLs: 3, MaxSitemaps: 10},
	)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{
		"https://example.com/rooms",
		"https://example.com/about",
		"https://example.com/dining",
	}
	if strings.Join(result.URLs, "\n") != strings.Join(want, "\n") {
		t.Fatalf("URLs = %#v, want %#v", result.URLs, want)
	}
	if !result.Truncated {
		t.Fatal("depth-limited nested sitemap should mark discovery truncated")
	}
}

func TestDiscoverSitemapsEnforcesURLCap(t *testing.T) {
	fixtures := map[string][]byte{
		"/sitemap-index.xml": readFixture(t, "sitemap-index.xml"),
		"/child.xml":         readFixture(t, "child.xml"),
		"/menu.xml.gz":       gzipFixture(t, readFixture(t, "menu.xml")),
		"/nested-index.xml":  readFixture(t, "nested-index.xml"),
	}
	result, err := DiscoverSitemaps(
		context.Background(),
		fixtureClient(fixtures),
		"https://example.com/",
		[]string{"https://example.com/sitemap-index.xml"},
		SitemapOptions{MaxDepth: 1, MaxURLs: 1, MaxSitemaps: 10},
	)
	if err != nil {
		t.Fatal(err)
	}
	if len(result.URLs) != 1 || !result.Truncated {
		t.Fatalf("result = %#v; want one URL and truncated=true", result)
	}
}

func TestNormalizeSitemapURLRemovesTrackingAndRejectsOtherHosts(t *testing.T) {
	base, err := url.Parse("https://example.com/")
	if err != nil {
		t.Fatal(err)
	}
	got, ok := NormalizeSitemapURL("/rooms/?utm_source=test&b=2&a=1#top", base, "example.com")
	if !ok || got != "https://example.com/rooms?a=1&b=2" {
		t.Fatalf("NormalizeSitemapURL() = %q, %t", got, ok)
	}
	if _, ok := NormalizeSitemapURL("https://other.example/page", base, "example.com"); ok {
		t.Fatal("accepted a cross-host sitemap location")
	}
}

func readFixture(t *testing.T, name string) []byte {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("testdata", name))
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func gzipFixture(t *testing.T, data []byte) []byte {
	t.Helper()
	var buffer bytes.Buffer
	writer := gzip.NewWriter(&buffer)
	if _, err := writer.Write(data); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	return buffer.Bytes()
}

func fixtureClient(fixtures map[string][]byte) *http.Client {
	return &http.Client{Transport: roundTripFunc(func(request *http.Request) (*http.Response, error) {
		body, ok := fixtures[request.URL.Path]
		status := http.StatusOK
		if !ok {
			status = http.StatusNotFound
		}
		return &http.Response{
			StatusCode: status,
			Header:     make(http.Header),
			Body:       io.NopCloser(bytes.NewReader(body)),
			Request:    request,
		}, nil
	})}
}
