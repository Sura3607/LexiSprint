package sync_test

import (
	"testing"

	sheetsync "github.com/lexisprint/lexisprint/internal/sync"
)

func TestNormalizeSheetURL(t *testing.T) {
	tests := []struct {
		name    string
		raw     string
		tab     string
		want    string
		wantErr bool
	}{
		{
			name: "empty clears url",
			raw:  "   ",
			tab:  "Inbox",
			want: "",
		},
		{
			name: "standard edit link",
			raw:  "https://docs.google.com/spreadsheets/d/1JjxeEodq1MczRdn0aIOUQNjHUkQpCbtRRLZXiyTRC2Y/edit?usp=sharing",
			tab:  "Inbox",
			want: "https://docs.google.com/spreadsheets/d/1JjxeEodq1MczRdn0aIOUQNjHUkQpCbtRRLZXiyTRC2Y/gviz/tq?sheet=Inbox&tqx=out%3Acsv",
		},
		{
			name: "multi-account /u/0/ link with custom tab",
			raw:  "https://docs.google.com/spreadsheets/u/0/d/abc_123-XYZ/edit#gid=0",
			tab:  "My Vocab",
			want: "https://docs.google.com/spreadsheets/d/abc_123-XYZ/gviz/tq?sheet=My+Vocab&tqx=out%3Acsv",
		},
		{
			name: "already gviz link preserves sheet query when tab empty",
			raw:  "https://docs.google.com/spreadsheets/d/abc123/gviz/tq?tqx=out:csv&sheet=Deck1",
			tab:  "",
			want: "https://docs.google.com/spreadsheets/d/abc123/gviz/tq?sheet=Deck1&tqx=out%3Acsv",
		},
		{
			name:    "reject non-google host (SSRF guard)",
			raw:     "https://127.0.0.1/spreadsheets/d/abc123/edit",
			tab:     "Inbox",
			wantErr: true,
		},
		{
			name:    "reject http scheme",
			raw:     "http://docs.google.com/spreadsheets/d/abc123/edit",
			tab:     "Inbox",
			wantErr: true,
		},
		{
			name:    "reject missing spreadsheet id",
			raw:     "https://docs.google.com/document/d/abc123/edit",
			tab:     "Inbox",
			wantErr: true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := sheetsync.NormalizeSheetURL(tc.raw, tc.tab)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("expected error, got %q", got)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if got != tc.want {
				t.Fatalf("got %q, want %q", got, tc.want)
			}
		})
	}
}
