// dlptest: minimal upload/download site for Chrome Enterprise DLP testing.
package main

import (
	"embed"
	"fmt"
	"html/template"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

//go:embed index.html
var indexHTML string

//go:embed files/*
var sampleFiles embed.FS

var (
	uploadDir = envOr("UPLOAD_DIR", "/data/uploads")
	maxUpload = int64(20 << 20) // 20 MB
	tmpl      = template.Must(template.New("index").Parse(indexHTML))
)

type fileInfo struct {
	Name string
	Size int64
	Time string
}

func main() {
	if err := os.MkdirAll(uploadDir, 0o755); err != nil {
		log.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/", index)
	mux.HandleFunc("/upload", upload)
	mux.HandleFunc("/download/", download)
	mux.HandleFunc("/uploads/", serveUpload)
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) { w.Write([]byte("ok")) })
	addr := envOr("LISTEN", ":8080")
	log.Println("listening on", addr)
	log.Fatal(http.ListenAndServe(addr, mux))
}

func index(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" {
		http.NotFound(w, r)
		return
	}
	entries, _ := os.ReadDir(uploadDir)
	var ups []fileInfo
	for _, e := range entries {
		if fi, err := e.Info(); err == nil && !fi.IsDir() {
			ups = append(ups, fileInfo{fi.Name(), fi.Size(), fi.ModTime().UTC().Format("2006-01-02 15:04")})
		}
	}
	sort.Slice(ups, func(i, j int) bool { return ups[i].Time > ups[j].Time })

	samples, _ := sampleFiles.ReadDir("files")
	var downs []string
	for _, s := range samples {
		downs = append(downs, s.Name())
	}
	w.Header().Set("Cache-Control", "no-store")
	tmpl.Execute(w, map[string]any{
		"Uploads": ups, "Samples": downs, "Msg": r.URL.Query().Get("msg"),
	})
}

func upload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "POST only", http.StatusMethodNotAllowed)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxUpload)
	f, hdr, err := r.FormFile("file")
	if err != nil {
		http.Error(w, "upload failed: "+err.Error(), http.StatusBadRequest)
		return
	}
	defer f.Close()
	name := time.Now().UTC().Format("20060102-150405") + "_" + sanitize(hdr.Filename)
	dst, err := os.Create(filepath.Join(uploadDir, name))
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer dst.Close()
	n, err := io.Copy(dst, f)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	log.Printf("upload %s (%d bytes) from %s", name, n, r.Header.Get("CF-Connecting-IP"))
	if r.Header.Get("X-Requested-With") == "fetch" {
		fmt.Fprintf(w, "ok %s %d bytes", name, n)
		return
	}
	http.Redirect(w, r, "/?msg=uploaded+"+name, http.StatusSeeOther)
}

// download serves embedded sample files; ?attach=1 forces Content-Disposition: attachment.
func download(w http.ResponseWriter, r *http.Request) {
	name := sanitize(strings.TrimPrefix(r.URL.Path, "/download/"))
	data, err := sampleFiles.ReadFile("files/" + name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	if r.URL.Query().Get("attach") == "1" {
		w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
	}
	http.ServeContent(w, r, name, time.Time{}, strings.NewReader(string(data)))
}

func serveUpload(w http.ResponseWriter, r *http.Request) {
	name := sanitize(strings.TrimPrefix(r.URL.Path, "/uploads/"))
	w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
	http.ServeFile(w, r, filepath.Join(uploadDir, name))
}

func sanitize(s string) string {
	s = filepath.Base(s)
	if s == "." || s == "/" || s == "" {
		return "file"
	}
	return strings.Map(func(r rune) rune {
		if r < 32 || strings.ContainsRune(`/\:*?"<>|`, r) {
			return '_'
		}
		return r
	}, s)
}

func envOr(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}
