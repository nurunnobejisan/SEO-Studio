package crawler

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/nurunnobejisan/seo-studio/services/crawler-go/internal/contract"
)

func TestParseHTMLBuildsPageSnapshotAndInternalFrontier(t *testing.T) {
	html := `<!doctype html>
		<html lang="en"><head>
		  <title>Example Hotel</title>
		  <meta name="description" content="Stay by the sea">
		  <meta name="robots" content="index,follow">
		  <meta name="viewport" content="width=device-width">
		  <meta property="og:title" content="Example Hotel OG">
		  <meta name="twitter:card" content="summary_large_image">
		  <link rel="canonical" href="/official">
		  <link rel="alternate" hreflang="fr" href="/fr">
		  <script type="application/ld+json">{"@type":["Hotel","LodgingBusiness"],"name":"Example"}</script>
		  <script src="/static/app.js"></script>
		</head><body>
		  <h1>Welcome</h1><h2>Rooms</h2>
		  <p>Book your stay at this hotel.</p>
		  <img src="/images/lobby.webp" alt="Lobby" width="640" height="480" loading="lazy">
		  <a href="/rooms?utm_source=nav">Rooms</a>
		  <a href="https://other.example/path">External</a>
		  <a href="javascript:alert(1)">Unsafe scheme</a>
		</body></html>`

	page := parseHTML([]byte(html), "https://example.com/", "en-US", 200)
	snapshot := page.snapshot
	if snapshot.Title != "Example Hotel" || snapshot.MetaDescription != "Stay by the sea" {
		t.Fatalf("metadata = %q, %q", snapshot.Title, snapshot.MetaDescription)
	}
	if snapshot.Language == nil || *snapshot.Language != "en" || snapshot.ContentLanguage == nil {
		t.Fatalf("language fields = %#v, %#v", snapshot.Language, snapshot.ContentLanguage)
	}
	if snapshot.Canonical == nil || *snapshot.Canonical != "https://example.com/official" {
		t.Fatalf("canonical = %#v", snapshot.Canonical)
	}
	if len(snapshot.Headings) != 2 || len(snapshot.Images) != 1 || len(snapshot.Links) != 2 {
		t.Fatalf("extracted counts: headings=%d images=%d links=%d", len(snapshot.Headings), len(snapshot.Images), len(snapshot.Links))
	}
	if len(page.internalURLs) != 1 || page.internalURLs[0] != "https://example.com/rooms?utm_source=nav" {
		t.Fatalf("internal frontier = %#v", page.internalURLs)
	}
	if snapshot.WordCount == 0 || !snapshot.HasViewport || !snapshot.ReservationWidgets {
		t.Fatalf("content signals were not extracted: %#v", snapshot)
	}
	if len(snapshot.JSONLD) != 1 || len(snapshot.ScriptSrcs) != 1 {
		t.Fatalf("script data = %#v / %#v", snapshot.JSONLD, snapshot.ScriptSrcs)
	}
	if snapshot.OpenGraph.Title == nil || *snapshot.OpenGraph.Title != "Example Hotel OG" ||
		snapshot.Twitter.Card == nil || *snapshot.Twitter.Card != "summary_large_image" {
		t.Fatalf("social metadata = %#v / %#v", snapshot.OpenGraph, snapshot.Twitter)
	}

	encoded, err := json.Marshal(snapshot)
	if err != nil {
		t.Fatal(err)
	}
	decoded, err := contract.DecodeSnapshot(encoded)
	if err != nil {
		t.Fatalf("snapshot did not satisfy strict Go contract decoding: %v\n%s", err, encoded)
	}
	if decoded.URL != "https://example.com/" {
		t.Fatalf("decoded URL = %q", decoded.URL)
	}
}

func TestParseHTMLDoesNotExecuteOrExposeScriptText(t *testing.T) {
	page := parseHTML([]byte(`<html><head><title>Safe title</title></head><body>
		<p>Visible content</p><script>window.secret = "hidden";</script></body></html>`),
		"https://example.com/", "", 200)
	if !strings.Contains(page.snapshot.TextContent, "Visible content") {
		t.Fatalf("text content = %q", page.snapshot.TextContent)
	}
	if strings.Contains(page.snapshot.TextContent, "window.secret") || page.snapshot.Title != "Safe title" {
		t.Fatalf("script/title extraction was incorrect: %#v", page.snapshot)
	}
}

func TestParseHTMLInitializesRequiredCollections(t *testing.T) {
	snapshot := parseHTML([]byte(`<html><body>Only text</body></html>`), "https://example.com/", "", 204).snapshot
	if snapshot.Headings == nil || snapshot.Images == nil || snapshot.Links == nil ||
		snapshot.JSONLD == nil || snapshot.ScriptSrcs == nil {
		t.Fatalf("required collection fields must serialize as arrays: %#v", snapshot)
	}
	if snapshot.FetchStatus == nil || *snapshot.FetchStatus != 204 {
		t.Fatalf("fetch status = %#v", snapshot.FetchStatus)
	}
}
