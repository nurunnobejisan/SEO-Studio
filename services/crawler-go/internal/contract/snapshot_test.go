package contract

import (
	"bytes"
	"encoding/json"
	"os"
	"reflect"
	"testing"
)

func TestSnapshotFixtureRoundTripsWithoutDroppingFields(t *testing.T) {
	fixture, err := os.ReadFile("../../../../contracts/fixtures/page-snapshot.sample.json")
	if err != nil {
		t.Fatal(err)
	}

	snapshot, err := DecodeSnapshot(fixture)
	if err != nil {
		t.Fatalf("DecodeSnapshot() error = %v", err)
	}
	encoded, err := json.Marshal(snapshot)
	if err != nil {
		t.Fatal(err)
	}

	var want, got any
	if err := json.Unmarshal(fixture, &want); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(encoded, &got); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("fixture fields changed during round-trip\nwant: %s\ngot:  %s", fixture, encoded)
	}
}

func TestDecodeSnapshotRejectsUnknownFields(t *testing.T) {
	if _, err := DecodeSnapshot([]byte(`{"url":"https://example.com","unexpected":true}`)); err == nil {
		t.Fatal("DecodeSnapshot() accepted an undeclared field")
	}
}

func TestDecodeSnapshotRejectsTrailingJSON(t *testing.T) {
	if _, err := DecodeSnapshot(bytes.Join([][]byte{
		[]byte(`{}`),
		[]byte(`{}`),
	}, []byte(" "))); err == nil {
		t.Fatal("DecodeSnapshot() accepted a second JSON value")
	}
}
