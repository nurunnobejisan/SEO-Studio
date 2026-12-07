package crawler

import (
	"encoding/json"
	"net/url"
	"path"
	"strconv"
	"strings"

	"github.com/nurunnobejisan/seo-studio/services/crawler-go/internal/contract"
	"golang.org/x/net/html"
)

const maxSnapshotTextRunes = 60_000

type parsedPage struct {
	snapshot     contract.PageSnapshot
	internalURLs []string
}

func parseHTML(body []byte, pageURL, contentLanguage string, status int) parsedPage {
	base, err := url.Parse(pageURL)
	if err != nil {
		return parsedPage{snapshot: emptySnapshot(pageURL, status)}
	}
	document, err := html.Parse(strings.NewReader(string(body)))
	if err != nil {
		return parsedPage{snapshot: emptySnapshot(pageURL, status)}
	}
	snapshot := emptySnapshot(pageURL, status)
	if contentLanguage != "" {
		snapshot.ContentLanguage = stringPointer(contentLanguage)
	}

	var text strings.Builder
	internalURLs := make([]string, 0)
	widgets := false
	var visit func(*html.Node, bool)
	visit = func(node *html.Node, inBody bool) {
		if node.Type == html.ElementNode {
			switch strings.ToLower(node.Data) {
			case "html":
				if language := attribute(node, "lang"); language != "" {
					snapshot.Language = stringPointer(language)
				}
			case "script":
				if source := attribute(node, "src"); source != "" {
					if resolved, ok := resolveReference(base, source); ok {
						snapshot.ScriptSrcs = appendUnique(snapshot.ScriptSrcs, resolved)
					}
				} else if strings.EqualFold(attribute(node, "type"), "application/ld+json") {
					snapshot.JSONLD = appendJSONLD(snapshot.JSONLD, nodeText(node))
				}
				return
			case "style", "noscript", "svg":
				return
			case "title":
				snapshot.Title = nodeText(node)
				return
			case "meta":
				parseMeta(node, &snapshot)
			case "link":
				parseLinkMetadata(node, base, &snapshot)
			case "h1", "h2", "h3", "h4", "h5", "h6":
				level, _ := strconv.Atoi(node.Data[1:])
				if heading := nodeText(node); heading != "" {
					snapshot.Headings = append(snapshot.Headings, contract.Heading{Level: level, Text: heading})
				}
			case "img":
				if image, ok := parseImage(node, base); ok {
					snapshot.Images = append(snapshot.Images, image)
				}
			case "a":
				if link, resolved, ok := parseAnchor(node, base); ok {
					snapshot.Links = append(snapshot.Links, link)
					if !link.External {
						internalURLs = appendUnique(internalURLs, resolved)
					}
				}
			}
			if inBody && (strings.EqualFold(node.Data, "form") || strings.EqualFold(node.Data, "button")) {
				if strings.Contains(strings.ToLower(nodeText(node)), "reserv") ||
					strings.Contains(strings.ToLower(nodeText(node)), "book") {
					widgets = true
				}
			}
		}
		if node.Type == html.TextNode && inBody && strings.TrimSpace(node.Data) != "" {
			text.WriteString(node.Data)
			text.WriteByte(' ')
		}
		childInBody := inBody || node.Type == html.ElementNode && strings.EqualFold(node.Data, "body")
		for child := node.FirstChild; child != nil; child = child.NextSibling {
			visit(child, childInBody)
		}
	}
	visit(document, false)

	snapshot.TextContent = truncateRunes(strings.Join(strings.Fields(text.String()), " "), maxSnapshotTextRunes)
	snapshot.WordCount = len(strings.Fields(snapshot.TextContent))
	snapshot.ReservationWidgets = widgets ||
		strings.Contains(strings.ToLower(snapshot.TextContent), "reserve a room") ||
		strings.Contains(strings.ToLower(snapshot.TextContent), "book your stay")
	return parsedPage{snapshot: snapshot, internalURLs: internalURLs}
}

func emptySnapshot(pageURL string, status int) contract.PageSnapshot {
	parsed, _ := url.Parse(pageURL)
	hostname := ""
	if parsed != nil {
		hostname = parsed.Hostname()
	}
	return contract.PageSnapshot{
		URL:                pageURL,
		Hostname:           hostname,
		Title:              "",
		MetaDescription:    "",
		Canonical:          nil,
		MetaRobots:         nil,
		Language:           nil,
		Headings:           []contract.Heading{},
		Images:             []contract.Image{},
		Links:              []contract.Link{},
		WordCount:          0,
		TextContent:        "",
		JSONLD:             []map[string]any{},
		ScriptSrcs:         []string{},
		OpenGraph:          contract.OpenGraph{},
		Twitter:            contract.Twitter{},
		HasViewport:        false,
		ReservationWidgets: false,
		FetchStatus:        intPointer(status),
	}
}

func parseMeta(node *html.Node, snapshot *contract.PageSnapshot) {
	name := strings.ToLower(attribute(node, "name"))
	property := strings.ToLower(attribute(node, "property"))
	content := attribute(node, "content")
	switch {
	case name == "description":
		snapshot.MetaDescription = content
	case name == "robots":
		snapshot.MetaRobots = stringPointer(content)
	case name == "viewport":
		snapshot.HasViewport = true
	case strings.HasPrefix(property, "og:"):
		setOpenGraph(snapshot, strings.TrimPrefix(property, "og:"), content)
	case strings.HasPrefix(name, "twitter:"):
		setTwitter(snapshot, strings.TrimPrefix(name, "twitter:"), content)
	case strings.HasPrefix(property, "twitter:"):
		setTwitter(snapshot, strings.TrimPrefix(property, "twitter:"), content)
	}
}

func parseLinkMetadata(node *html.Node, base *url.URL, snapshot *contract.PageSnapshot) {
	rel := strings.Fields(strings.ToLower(attribute(node, "rel")))
	href := attribute(node, "href")
	if href == "" {
		return
	}
	if contains(rel, "canonical") {
		if resolved, ok := resolveReference(base, href); ok {
			snapshot.Canonical = stringPointer(resolved)
		}
	}
	if contains(rel, "alternate") {
		language := attribute(node, "hreflang")
		if language != "" {
			if resolved, ok := resolveReference(base, href); ok {
				alternates := []contract.HreflangAlternate{}
				if snapshot.HreflangAlternates != nil {
					alternates = append(alternates, (*snapshot.HreflangAlternates)...)
				}
				alternates = append(alternates, contract.HreflangAlternate{Lang: language, Href: resolved})
				snapshot.HreflangAlternates = &alternates
			}
		}
	}
}

func parseImage(node *html.Node, base *url.URL) (contract.Image, bool) {
	source, ok := resolveReference(base, attribute(node, "src"))
	if !ok {
		return contract.Image{}, false
	}
	alt, exists := attributeValue(node, "alt")
	var altValue *string
	if exists {
		altValue = stringPointer(alt)
	}
	extension := strings.TrimPrefix(strings.ToLower(path.Ext(basePath(source))), ".")
	var format *string
	if extension != "" {
		format = stringPointer(extension)
	}
	return contract.Image{
		Src:     source,
		Alt:     altValue,
		Width:   dimension(node, "width"),
		Height:  dimension(node, "height"),
		Format:  format,
		Loading: optionalAttribute(node, "loading"),
	}, true
}

func parseAnchor(node *html.Node, base *url.URL) (contract.Link, string, bool) {
	resolved, ok := resolveReference(base, attribute(node, "href"))
	if !ok {
		return contract.Link{}, "", false
	}
	target, err := url.Parse(resolved)
	if err != nil {
		return contract.Link{}, "", false
	}
	text := nodeText(node)
	external := canonicalHost(target.Hostname()) != canonicalHost(base.Hostname())
	rel := optionalAttribute(node, "rel")
	return contract.Link{
		Href:     resolved,
		Text:     stringPointer(text),
		External: external,
		Rel:      rel,
	}, resolved, true
}

func setOpenGraph(snapshot *contract.PageSnapshot, key, value string) {
	switch key {
	case "title":
		snapshot.OpenGraph.Title = stringPointer(value)
	case "description":
		snapshot.OpenGraph.Description = stringPointer(value)
	case "image":
		snapshot.OpenGraph.Image = stringPointer(value)
	case "url":
		snapshot.OpenGraph.URL = stringPointer(value)
	case "type":
		snapshot.OpenGraph.Type = stringPointer(value)
	}
}

func setTwitter(snapshot *contract.PageSnapshot, key, value string) {
	switch key {
	case "card":
		snapshot.Twitter.Card = stringPointer(value)
	case "title":
		snapshot.Twitter.Title = stringPointer(value)
	case "description":
		snapshot.Twitter.Description = stringPointer(value)
	case "image":
		snapshot.Twitter.Image = stringPointer(value)
	}
}

func appendJSONLD(nodes []map[string]any, raw string) []map[string]any {
	var value any
	decoder := json.NewDecoder(strings.NewReader(raw))
	decoder.UseNumber()
	if err := decoder.Decode(&value); err != nil {
		return nodes
	}
	switch typed := value.(type) {
	case map[string]any:
		return append(nodes, normalizeJSONLD(typed))
	case []any:
		for _, item := range typed {
			if object, ok := item.(map[string]any); ok {
				nodes = append(nodes, normalizeJSONLD(object))
			}
		}
	}
	return nodes
}

func normalizeJSONLD(object map[string]any) map[string]any {
	rawType, exists := object["@type"]
	if !exists {
		return object
	}
	switch value := rawType.(type) {
	case string:
		return object
	case []any:
		for _, item := range value {
			if _, ok := item.(string); !ok {
				delete(object, "@type")
				return object
			}
		}
		return object
	default:
		delete(object, "@type")
		return object
	}
}

func resolveReference(base *url.URL, raw string) (string, bool) {
	if strings.TrimSpace(raw) == "" {
		return "", false
	}
	reference, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return "", false
	}
	resolved := base.ResolveReference(reference)
	if resolved.Scheme != "http" && resolved.Scheme != "https" {
		return "", false
	}
	return resolved.String(), true
}

func attribute(node *html.Node, key string) string {
	value, _ := attributeValue(node, key)
	return value
}

func attributeValue(node *html.Node, key string) (string, bool) {
	for _, attribute := range node.Attr {
		if strings.EqualFold(attribute.Key, key) {
			return attribute.Val, true
		}
	}
	return "", false
}

func optionalAttribute(node *html.Node, key string) *string {
	value, exists := attributeValue(node, key)
	if !exists {
		return nil
	}
	return stringPointer(value)
}

func dimension(node *html.Node, key string) *float64 {
	raw := strings.TrimSpace(attribute(node, key))
	if raw == "" {
		return nil
	}
	value, err := strconv.ParseFloat(raw, 64)
	if err != nil || value < 0 {
		return nil
	}
	return &value
}

func nodeText(node *html.Node) string {
	var builder strings.Builder
	var visit func(*html.Node)
	visit = func(current *html.Node) {
		if current.Type == html.TextNode {
			builder.WriteString(current.Data)
			builder.WriteByte(' ')
		}
		for child := current.FirstChild; child != nil; child = child.NextSibling {
			visit(child)
		}
	}
	visit(node)
	return strings.Join(strings.Fields(builder.String()), " ")
}

func appendUnique(values []string, value string) []string {
	for _, existing := range values {
		if existing == value {
			return values
		}
	}
	return append(values, value)
}

func contains(values []string, wanted string) bool {
	for _, value := range values {
		if value == wanted {
			return true
		}
	}
	return false
}

func canonicalHost(host string) string {
	host = strings.ToLower(strings.TrimSuffix(host, "."))
	return strings.TrimPrefix(host, "www.")
}

func basePath(rawURL string) string {
	parsed, err := url.Parse(rawURL)
	if err != nil {
		return ""
	}
	return parsed.Path
}

func truncateRunes(value string, limit int) string {
	runes := []rune(value)
	if len(runes) > limit {
		return string(runes[:limit])
	}
	return value
}

func stringPointer(value string) *string { return &value }

func intPointer(value int) *int { return &value }
