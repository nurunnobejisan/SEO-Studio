package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/nurunnobejisan/seo-studio/services/crawler-go/internal/crawler"
	"github.com/nurunnobejisan/seo-studio/services/crawler-go/internal/server"
)

var version = "dev"

func main() {
	if err := run(); err != nil {
		log.Printf("crawler service stopped: %v", err)
		os.Exit(1)
	}
}

func run() error {
	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = "8080"
	}
	portNumber, err := strconv.Atoi(port)
	if err != nil || portNumber < 1 || portNumber > 65535 {
		return fmt.Errorf("PORT must be an integer from 1 to 65535")
	}

	service := &http.Server{
		Addr:              ":" + port,
		Handler:           server.NewHandler(server.HandlerConfig{Version: version, Token: os.Getenv("CRAWLER_GO_TOKEN"), Pool: crawler.NewPool(crawler.PoolConfig{})}),
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 20,
	}
	shutdownContext, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	serveError := make(chan error, 1)
	go func() {
		serveError <- service.ListenAndServe()
	}()

	select {
	case err := <-serveError:
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	case <-shutdownContext.Done():
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := service.Shutdown(ctx); err != nil {
			_ = service.Close()
			return fmt.Errorf("graceful server shutdown: %w", err)
		}
		err := <-serveError
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	}
}
