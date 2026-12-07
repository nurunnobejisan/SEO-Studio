package contract

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
)

// PageSnapshot mirrors contracts/page-snapshot.schema.json. Nullable fields
// without omitempty preserve explicit nulls from the shared fixture.
type PageSnapshot struct {
	URL                string               `json:"url"`
	Hostname           string               `json:"hostname"`
	Title              string               `json:"title"`
	MetaDescription    string               `json:"metaDescription"`
	Canonical          *string              `json:"canonical"`
	MetaRobots         *string              `json:"metaRobots"`
	Language           *string              `json:"language"`
	HreflangAlternates *[]HreflangAlternate `json:"hreflangAlternates,omitempty"`
	ContentLanguage    *string              `json:"contentLanguage"`
	Headings           []Heading            `json:"headings"`
	Images             []Image              `json:"images"`
	Links              []Link               `json:"links"`
	WordCount          int                  `json:"wordCount"`
	TextContent        string               `json:"textContent"`
	JSONLD             []map[string]any     `json:"jsonLd"`
	ScriptSrcs         []string             `json:"scriptSrcs"`
	OpenGraph          OpenGraph            `json:"openGraph"`
	Twitter            Twitter              `json:"twitter"`
	HasViewport        bool                 `json:"hasViewport"`
	ReservationWidgets bool                 `json:"reservationWidgets"`
	FetchStatus        *int                 `json:"fetchStatus"`
}

type HreflangAlternate struct {
	Lang string `json:"lang"`
	Href string `json:"href"`
}

type Heading struct {
	Level int    `json:"level"`
	Text  string `json:"text"`
}

type Image struct {
	Src            string   `json:"src"`
	Alt            *string  `json:"alt"`
	Width          *float64 `json:"width"`
	Height         *float64 `json:"height"`
	RenderedWidth  *float64 `json:"renderedWidth"`
	RenderedHeight *float64 `json:"renderedHeight"`
	Format         *string  `json:"format"`
	Loading        *string  `json:"loading"`
}

type Link struct {
	Href          string    `json:"href"`
	Text          *string   `json:"text,omitempty"`
	External      bool      `json:"external"`
	Rel           *string   `json:"rel"`
	StatusCode    *int      `json:"statusCode"`
	RedirectChain *[]string `json:"redirectChain,omitempty"`
}

type OpenGraph struct {
	Title       *string `json:"title"`
	Description *string `json:"description"`
	Image       *string `json:"image"`
	URL         *string `json:"url"`
	Type        *string `json:"type"`
}

type Twitter struct {
	Card        *string `json:"card"`
	Title       *string `json:"title"`
	Description *string `json:"description"`
	Image       *string `json:"image"`
}

// DecodeSnapshot rejects undeclared fields and trailing JSON values.
func DecodeSnapshot(data []byte) (PageSnapshot, error) {
	var snapshot PageSnapshot
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&snapshot); err != nil {
		return PageSnapshot{}, fmt.Errorf("decode PageSnapshot: %w", err)
	}

	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		if err == nil {
			return PageSnapshot{}, fmt.Errorf("decode PageSnapshot: multiple JSON values")
		}
		return PageSnapshot{}, fmt.Errorf("decode PageSnapshot trailing data: %w", err)
	}
	return snapshot, nil
}
