.PHONY: run build test fmt vet clean

BINARY := bin/lexisprint

run:
	go run ./cmd/lexisprint

build:
	go build -trimpath -ldflags="-s -w" -o $(BINARY) ./cmd/lexisprint

test:
	go test -v ./...

fmt:
	gofmt -s -w .

vet:
	go vet ./...

clean:
	rm -rf bin/
