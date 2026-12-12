package sync

import (
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"strings"
)

var spreadsheetIDPattern = regexp.MustCompile(`/spreadsheets/(?:u/\d+/)?d/([a-zA-Z0-9-_]+)`)

// NormalizeSheetURL converts a user-pasted Google Sheets link (such as an /edit,
// /view, /export, or /gviz/tq URL) into a canonical read-only CSV /gviz/tq endpoint.
// Only https://docs.google.com/spreadsheets/... URLs are accepted to prevent SSRF.
func NormalizeSheetURL(rawURL, sheetTab string) (string, error) {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return "", nil
	}

	u, err := url.Parse(trimmed)
	if err != nil {
		return "", errors.New("invalid Google Sheet URL")
	}
	if !strings.EqualFold(u.Scheme, "https") || !strings.EqualFold(u.Hostname(), "docs.google.com") {
		return "", errors.New("URL must start with https://docs.google.com/spreadsheets/")
	}

	matches := spreadsheetIDPattern.FindStringSubmatch(u.Path)
	if len(matches) < 2 || matches[1] == "" {
		return "", errors.New("could not find Google Spreadsheet ID in URL")
	}
	spreadsheetID := matches[1]

	tab := strings.TrimSpace(sheetTab)
	if tab == "" {
		if qTab := strings.TrimSpace(u.Query().Get("sheet")); qTab != "" {
			tab = qTab
		} else {
			tab = "Inbox"
		}
	}

	q := url.Values{}
	q.Set("tqx", "out:csv")
	q.Set("sheet", tab)
	return fmt.Sprintf("https://docs.google.com/spreadsheets/d/%s/gviz/tq?%s", spreadsheetID, q.Encode()), nil
}
