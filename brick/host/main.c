// The Brick host: QuickJS-ng embedded, plus a small native module `brick:host`
// that owns the screen and the pad. The game is JavaScript; this file is the
// only thing that knows it is on a Brick.
//
//   paramyth <entry.js>      runs the entry as an ES module, then the job loop
//
// Rules from KNULLI-DEV-NOTES.md that shape it:
//  - a window SURFACE at the panel's own size, written by hand; never
//    SDL_Renderer (pygame.SCALED went through it and froze the device), and
//    never a window smaller than the panel (mali leaves it at 0,0 over garbage);
//  - the pad is read as a raw joystick, polled; no SDL_WaitEvent (fbdev has no
//    native wait, so SDL spins at 1 ms);
//  - SIGTERM from EmulationStation becomes SDL_QUIT, which pad() reports as -1
//    so the game can save and leave on its own terms.

#include <stdio.h>
#include <math.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <fcntl.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <linux/fb.h>
#include <sys/stat.h>
#include <errno.h>
#include <zlib.h>
#include <SDL2/SDL.h>
#include "quickjs.h"
#include "quickjs-libc.h"

#define countof(a) (sizeof(a) / sizeof((a)[0]))

static SDL_Window *win;
static SDL_Joystick *joy;
static int quitting;
static int fbfd = -1; static uint8_t *fbmem; static size_t fblen;
static struct fb_var_screeninfo fbv; static struct fb_fix_screeninfo fbf;

static double now_ms(void) {
  struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1000.0 + t.tv_nsec / 1e6;
}

// open() -> a line describing what was opened, for the log.
static JSValue h_open(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  if (win) return JS_ThrowInternalError(ctx, "already open");
  if (SDL_Init(SDL_INIT_VIDEO | SDL_INIT_JOYSTICK) < 0)
    return JS_ThrowInternalError(ctx, "SDL_Init: %s", SDL_GetError());
  SDL_DisplayMode dm = { 0 };
  int w = 1024, h = 768;
  if (SDL_GetDesktopDisplayMode(0, &dm) == 0 && dm.w > 0) { w = dm.w; h = dm.h; }
  win = SDL_CreateWindow("Paramyth", 0, 0, w, h, SDL_WINDOW_FULLSCREEN);
  if (!win) return JS_ThrowInternalError(ctx, "SDL_CreateWindow: %s", SDL_GetError());
  SDL_ShowCursor(SDL_DISABLE);
  SDL_Surface *s = SDL_GetWindowSurface(win);
  if (!s) return JS_ThrowInternalError(ctx, "SDL_GetWindowSurface: %s", SDL_GetError());
  SDL_FillRect(s, NULL, 0);
  SDL_UpdateWindowSurface(win);
  if (SDL_NumJoysticks() > 0) joy = SDL_JoystickOpen(0);
  char line[256];
  snprintf(line, sizeof line, "video %s, %dx%d %s (%d bpp), pad %s (%d buttons, %d hats)",
           SDL_GetCurrentVideoDriver(), s->w, s->h, SDL_GetPixelFormatName(s->format->format),
           s->format->BitsPerPixel, joy ? SDL_JoystickName(joy) : "none",
           joy ? SDL_JoystickNumButtons(joy) : 0, joy ? SDL_JoystickNumHats(joy) : 0);
  return JS_NewString(ctx, line);
}

static JSValue h_size(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  SDL_Surface *s = win ? SDL_GetWindowSurface(win) : NULL;
  JSValue o = JS_NewObject(ctx);
  JS_SetPropertyStr(ctx, o, "w", JS_NewInt32(ctx, s ? s->w : 0));
  JS_SetPropertyStr(ctx, o, "h", JS_NewInt32(ctx, s ? s->h : 0));
  return o;
}

// present(pixels: Uint32Array 0xRRGGBB, w, h, x0, y0, scale)
// Writes the canvas into the window surface at an exact integer scale and
// shows it. 32-bit XRGB surfaces take the fast path (one scaled row built,
// then copied `scale` times); anything else is converted per pixel.
static JSValue h_present(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  if (!win) return JS_ThrowInternalError(ctx, "not open");
  size_t off, len, bpe, abs;
  JSValue ab = JS_GetTypedArrayBuffer(ctx, argv[0], &off, &len, &bpe);
  if (JS_IsException(ab)) return ab;
  uint8_t *buf = JS_GetArrayBuffer(ctx, &abs, ab);
  JS_FreeValue(ctx, ab);
  int32_t w, h, x0, y0, k;
  if (JS_ToInt32(ctx, &w, argv[1]) || JS_ToInt32(ctx, &h, argv[2]) || JS_ToInt32(ctx, &x0, argv[3]) ||
      JS_ToInt32(ctx, &y0, argv[4]) || JS_ToInt32(ctx, &k, argv[5])) return JS_EXCEPTION;
  if (!buf || bpe != 4 || len < (size_t)w * h * 4 || k < 1) return JS_ThrowRangeError(ctx, "bad canvas");
  const uint32_t *src = (const uint32_t *)(buf + off);
  SDL_Surface *s = SDL_GetWindowSurface(win);
  if (SDL_MUSTLOCK(s)) SDL_LockSurface(s);
  const SDL_PixelFormat *f = s->format;
  int fast = f->BytesPerPixel == 4 && f->Rmask == 0xff0000 && f->Gmask == 0xff00 && f->Bmask == 0xff;
  for (int y = 0; y < h; y++) {
    int dy = y0 + y * k;
    if (dy < 0 || dy + k > s->h) continue;
    uint8_t *row = (uint8_t *)s->pixels + (size_t)dy * s->pitch;
    for (int x = 0; x < w; x++) {
      int dx = x0 + x * k;
      if (dx < 0 || dx + k > s->w) continue;
      uint32_t c = src[y * w + x];
      uint32_t p = fast ? c : SDL_MapRGB(f, (c >> 16) & 255, (c >> 8) & 255, c & 255);
      for (int i = 0; i < k; i++) {
        uint8_t *px = row + (size_t)(dx + i) * f->BytesPerPixel;
        if (f->BytesPerPixel == 4) *(uint32_t *)px = p;
        else if (f->BytesPerPixel == 2) *(uint16_t *)px = (uint16_t)p;
        else memcpy(px, &p, f->BytesPerPixel);
      }
    }
    int lo = x0 < 0 ? 0 : x0, hi = x0 + w * k > s->w ? s->w : x0 + w * k;
    for (int i = 1; i < k; i++)
      memcpy(row + (size_t)i * s->pitch + (size_t)lo * f->BytesPerPixel,
             row + (size_t)lo * f->BytesPerPixel, (size_t)(hi - lo) * f->BytesPerPixel);
  }
  if (SDL_MUSTLOCK(s)) SDL_UnlockSurface(s);
  SDL_UpdateWindowSurface(win);
  return JS_UNDEFINED;
}

// pad() -> buttons in bits 0..23, the hat in bits 24..27 (SDL: up 1, right 2,
// down 4, left 8), or -1 once a quit has been asked for (SIGTERM included).
static JSValue h_pad(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  SDL_Event e;
  while (SDL_PollEvent(&e)) if (e.type == SDL_QUIT) quitting = 1;
  if (quitting) return JS_NewInt32(ctx, -1);
  if (!joy) return JS_NewInt32(ctx, 0);
  int32_t bits = 0, n = SDL_JoystickNumButtons(joy);
  for (int i = 0; i < n && i < 24; i++) if (SDL_JoystickGetButton(joy, i)) bits |= 1 << i;
  if (SDL_JoystickNumHats(joy) > 0) bits |= (SDL_JoystickGetHat(joy, 0) & 15) << 24;
  return JS_NewInt32(ctx, bits);
}

static JSValue h_now(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  return JS_NewFloat64(ctx, now_ms());
}

static JSValue h_sleep(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  double ms;
  if (JS_ToFloat64(ctx, &ms, argv[0])) return JS_EXCEPTION;
  if (ms > 0) { struct timespec t = { (time_t)(ms / 1000), (long)((ms - (time_t)(ms / 1000) * 1000) * 1e6) }; nanosleep(&t, NULL); }
  return JS_UNDEFINED;
}

// cpu() -> milliseconds of CPU this process has used, user + system.
static JSValue h_cpu(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  struct timespec t; clock_gettime(CLOCK_PROCESS_CPUTIME_ID, &t);
  return JS_NewFloat64(ctx, t.tv_sec * 1000.0 + t.tv_nsec / 1e6);
}

static JSValue h_readText(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  const char *path = JS_ToCString(ctx, argv[0]);
  if (!path) return JS_EXCEPTION;
  size_t n; uint8_t *b = js_load_file(ctx, &n, path);
  if (!b) { JSValue e = JS_ThrowReferenceError(ctx, "cannot read %s", path); JS_FreeCString(ctx, path); return e; }
  JS_FreeCString(ctx, path);
  JSValue s = JS_NewStringLen(ctx, (const char *)b, n);
  js_free(ctx, b);
  return s;
}

static JSValue h_readBytes(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  const char *path = JS_ToCString(ctx, argv[0]);
  if (!path) return JS_EXCEPTION;
  size_t n; uint8_t *b = js_load_file(ctx, &n, path);
  if (!b) { JSValue e = JS_ThrowReferenceError(ctx, "cannot read %s", path); JS_FreeCString(ctx, path); return e; }
  JS_FreeCString(ctx, path);
  JSValue ab = JS_NewArrayBufferCopy(ctx, b, n);
  js_free(ctx, b);
  return ab;
}

// writeFile(path, text) -> true if it is safely on the card. Written beside
// the target, fsync'd, then renamed over it, so a power cut leaves either the
// old file or the new one, never half of either. Parent directories are made.
static JSValue h_writeFile(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  const char *path = JS_ToCString(ctx, argv[0]);
  if (!path) return JS_EXCEPTION;
  size_t n; const char *s = JS_ToCStringLen(ctx, &n, argv[1]);
  if (!s) { JS_FreeCString(ctx, path); return JS_EXCEPTION; }
  char dir[512], tmp[560];
  snprintf(dir, sizeof dir, "%s", path);
  for (char *q = dir + 1; *q; q++) if (*q == '/') { *q = 0; mkdir(dir, 0755); *q = '/'; }
  snprintf(tmp, sizeof tmp, "%s.tmp", path);
  int ok = 0, fd = open(tmp, O_WRONLY | O_CREAT | O_TRUNC, 0644);
  if (fd >= 0) {
    size_t done = 0;
    while (done < n) { ssize_t w = write(fd, s + done, n - done); if (w <= 0) break; done += w; }
    ok = done == n && fsync(fd) == 0;
    close(fd);
    if (ok) ok = rename(tmp, path) == 0; else unlink(tmp);
  }
  JS_FreeCString(ctx, s); JS_FreeCString(ctx, path);
  return JS_NewBool(ctx, ok);
}

// readFile(path) -> its text, or null if there is none. Unlike readText it
// does not throw: a missing save is an empty slot, not an error.
static JSValue h_readFile(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  const char *path = JS_ToCString(ctx, argv[0]);
  if (!path) return JS_EXCEPTION;
  size_t n; uint8_t *b = js_load_file(ctx, &n, path);
  JS_FreeCString(ctx, path);
  if (!b) return JS_NULL;
  JSValue v = JS_NewStringLen(ctx, (const char *)b, n);
  js_free(ctx, b);
  return v;
}

static JSValue h_removeFile(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  const char *path = JS_ToCString(ctx, argv[0]);
  if (!path) return JS_EXCEPTION;
  int ok = unlink(path) == 0 || errno == ENOENT;
  JS_FreeCString(ctx, path);
  return JS_NewBool(ctx, ok);
}

// loadCells(path, 0xLIGHT, 0xDARK, tile) -> { cols, rows, tile, data }
// Reads a pack sheet as it ships (an unmodified PNG: 8-bit RGBA, not
// interlaced) and splits it, in memory, into tile x tile cells of 0 clear,
// 1 nearer the light tone, 2 nearer the dark: what tonedSheet() does to the
// same file in the browser. The sheet itself is never altered or written.
static uint32_t be32(const uint8_t *p) { return (uint32_t)p[0] << 24 | p[1] << 16 | p[2] << 8 | p[3]; }
static JSValue h_loadCells(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  uint32_t light, dark; int32_t T;
  const char *path = JS_ToCString(ctx, argv[0]);
  if (!path) return JS_EXCEPTION;
  if (JS_ToUint32(ctx, &light, argv[1]) || JS_ToUint32(ctx, &dark, argv[2]) || JS_ToInt32(ctx, &T, argv[3])) { JS_FreeCString(ctx, path); return JS_EXCEPTION; }
  size_t n; uint8_t *f = js_load_file(ctx, &n, path);
  JS_FreeCString(ctx, path);
  if (!f) return JS_NULL;                                    // a missing sheet is not fatal: flat colour
  JSValue res = JS_NULL;
  uint8_t *idat = NULL, *raw = NULL, *out = NULL; size_t il = 0;
  uint32_t w = 0, h = 0;
  if (n < 8 || memcmp(f, "\x89PNG\r\n\x1a\n", 8)) goto done;
  for (size_t p = 8; p + 12 <= n; ) {
    uint32_t len = be32(f + p); const uint8_t *type = f + p + 4, *d = f + p + 8;
    if (p + 12 + len > n) goto done;
    if (!memcmp(type, "IHDR", 4)) { w = be32(d); h = be32(d + 4); if (d[8] != 8 || d[9] != 6 || d[12] != 0) goto done; }
    else if (!memcmp(type, "IDAT", 4)) { uint8_t *g = realloc(idat, il + len); if (!g) goto done; idat = g; memcpy(idat + il, d, len); il += len; }
    else if (!memcmp(type, "IEND", 4)) break;
    p += 12 + len;
  }
  if (!w || !h || !idat || T <= 0) goto done;
  uLongf rl = (uLongf)h * (1 + w * 4);
  raw = malloc(rl); if (!raw || uncompress(raw, &rl, idat, il) != Z_OK) goto done;
  size_t st = (size_t)w * 4;
  uint8_t *px = malloc(st * h); if (!px) goto done;
  for (uint32_t y = 0; y < h; y++) {                         // undo the PNG row filters
    const uint8_t *s = raw + (size_t)y * (st + 1) + 1; uint8_t ft = s[-1], *r = px + y * st, *u = y ? r - st : NULL;
    for (size_t i = 0; i < st; i++) {
      int a = i >= 4 ? r[i - 4] : 0, b = u ? u[i] : 0, c = (u && i >= 4) ? u[i - 4] : 0, v = s[i];
      if (ft == 1) v += a; else if (ft == 2) v += b; else if (ft == 3) v += (a + b) >> 1;
      else if (ft == 4) { int pa = abs(b - c), pb = abs(a - c), pc = abs(a + b - 2 * c); v += (pa <= pb && pa <= pc) ? a : pb <= pc ? b : c; }
      r[i] = (uint8_t)v;
    }
  }
  int cols = w / T, rows = h / T;
  out = calloc((size_t)cols * rows * T * T, 1);
  if (out) {
    int lr = light >> 16 & 255, lg = light >> 8 & 255, lb = light & 255, dr = dark >> 16 & 255, dg = dark >> 8 & 255, db = dark & 255;
    for (int cy = 0; cy < rows; cy++) for (int cx = 0; cx < cols; cx++)
      for (int y = 0; y < T; y++) for (int x = 0; x < T; x++) {
        const uint8_t *q = px + ((size_t)(cy * T + y) * w + cx * T + x) * 4;
        if (q[3] < 8) continue;
        int nl = abs(q[0] - lr) + abs(q[1] - lg) + abs(q[2] - lb), nd = abs(q[0] - dr) + abs(q[1] - dg) + abs(q[2] - db);
        out[((size_t)(cy * cols + cx) * T + y) * T + x] = nl <= nd ? 1 : 2;
      }
    res = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, res, "cols", JS_NewInt32(ctx, cols));
    JS_SetPropertyStr(ctx, res, "rows", JS_NewInt32(ctx, rows));
    JS_SetPropertyStr(ctx, res, "tile", JS_NewInt32(ctx, T));
    JSValue ab = JS_NewArrayBufferCopy(ctx, out, (size_t)cols * rows * T * T);
    JSValue global = JS_GetGlobalObject(ctx);
    JSValue ctor = JS_GetPropertyStr(ctx, global, "Uint8Array");
    JS_FreeValue(ctx, global);
    JSValue arr = JS_CallConstructor(ctx, ctor, 1, &ab);
    JS_FreeValue(ctx, ctor); JS_FreeValue(ctx, ab);
    JS_SetPropertyStr(ctx, res, "data", arr);
  }
  free(px);
done:
  free(idat); free(raw); free(out); js_free(ctx, f);
  return res;
}

static JSValue h_log(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  const char *s = JS_ToCString(ctx, argv[0]);
  if (!s) return JS_EXCEPTION;
  fprintf(stdout, "%s\n", s); fflush(stdout);
  JS_FreeCString(ctx, s);
  return JS_UNDEFINED;
}

static JSValue h_close(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  if (fbmem) { munmap(fbmem, fblen); fbmem = NULL; }
  if (fbfd >= 0) { close(fbfd); fbfd = -1; }
  if (joy) { SDL_JoystickClose(joy); joy = NULL; }
  if (win) { SDL_DestroyWindow(win); win = NULL; }
  SDL_Quit();
  return JS_UNDEFINED;
}

// --- the indexed canvas ------------------------------------------------------
// JS decides what to draw; these do the pixels. The canvas is 8-bit colour
// numbers; the palette has four rows, one per lamp band, so lighting is a
// choice of row per pixel made while scaling, not a pass of its own.

// Palette rows, one per way a world pixel can be lit (render/brick.js sets
// them from core/palette.js): 0 ember core, 1 lantern, 2 guttering edge,
// 3 beyond the lamp, 4 unlit (daylight: the tile's own colour), 5 dimmed
// behind a screen.
#define BANDS 6
enum { B_CORE, B_LANTERN, B_EDGE, B_BEYOND, B_NONE, B_DIM };
#define UI_FIRST 192                          // colour numbers from here up are interface: never lit or darkened
// Two surfaces: 0 is the screen's canvas, 1 the room (plans/large-rooms.md),
// as large as the room, drawn once and copied from at the camera each frame.
// Drawing goes to whichever is the target; showing is always surface 0.
static uint8_t *surf[2]; static int surfw[2], surfh[2], tgt;
#define cv surf[tgt]
#define cw surfw[tgt]
#define chh surfh[tgt]
static uint32_t pal[BANDS][256];
static uint32_t base[256];                                   // each colour number's own colour
static struct { int r, g, b, a, keep; } band_mix[BANDS] = {  // warmth added (a/256), then kept (keep/256)
  { 0, 0, 0, 0, 256 }, { 0, 0, 0, 0, 256 }, { 0, 0, 0, 0, 256 }, { 0, 0, 0, 0, 0 }, { 0, 0, 0, 0, 256 }, { 0, 0, 0, 0, 56 },
};
#define SPRITES 1024
static uint8_t spr[SPRITES][400];
static uint32_t *prev; static int prev_ok;          // the last frame shown, composed, for diffing
static uint8_t *prev_cv;                            // the canvas that made it
// The lamp, as the browser computes it: on a grid of LQ x LQ blocks, so its
// edges step in blocks (LIGHT_DOWNSCALE), one band per block.
#define LQ 4
static uint8_t *lgrid, *lprev; static int lgw, lgh, lamp_top, lamp_mode;

static JSValue h_canvas(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  int32_t w, h;
  if (JS_ToInt32(ctx, &w, argv[0]) || JS_ToInt32(ctx, &h, argv[1])) return JS_EXCEPTION;
  tgt = 0;
  free(surf[0]); surf[0] = calloc((size_t)w * h, 1); surfw[0] = w; surfh[0] = h;
  free(surf[1]); surf[1] = calloc((size_t)w * h, 1); surfw[1] = w; surfh[1] = h;
  free(prev); prev = calloc((size_t)w * h, 4); free(prev_cv); prev_cv = calloc((size_t)w * h, 1); prev_ok = 0;
  lgw = (w + LQ - 1) / LQ; lgh = (h + LQ - 1) / LQ;
  free(lgrid); lgrid = malloc((size_t)lgw * lgh); free(lprev); lprev = malloc((size_t)lgw * lgh);
  memset(lgrid, B_NONE, (size_t)lgw * lgh); memset(lprev, B_NONE, (size_t)lgw * lgh);
  return surf[0] && surf[1] && prev && prev_cv && lgrid && lprev ? JS_UNDEFINED : JS_ThrowOutOfMemory(ctx);
}

// --- text ---------------------------------------------------------------------------
// Fonts are baked at build time (brick/build/bake-fonts.py): fixed-width cells
// of 0/1 ink, one per codepoint, sorted. Text is drawn in one colour number.
#define FONTS 8
static struct { int w, h, base, n; uint32_t *cp; uint8_t *ink; } fonts[FONTS];

static JSValue h_font(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  int32_t id; size_t n;
  if (JS_ToInt32(ctx, &id, argv[0])) return JS_EXCEPTION;
  uint8_t *b = JS_GetUint8Array(ctx, &n, argv[1]);
  if (!b || id < 0 || id >= FONTS || n < 14 || memcmp(b, "PMF1", 4)) return JS_ThrowRangeError(ctx, "font");
  int w = b[6] | b[7] << 8, h = b[8] | b[9] << 8, base = b[10] | b[11] << 8, cnt = b[12] | b[13] << 8;
  if (n < 14 + (size_t)cnt * 4 + (size_t)cnt * w * h) return JS_ThrowRangeError(ctx, "font truncated");
  free(fonts[id].cp); free(fonts[id].ink);
  fonts[id].cp = malloc((size_t)cnt * 4); fonts[id].ink = malloc((size_t)cnt * w * h);
  memcpy(fonts[id].cp, b + 14, (size_t)cnt * 4);
  memcpy(fonts[id].ink, b + 14 + (size_t)cnt * 4, (size_t)cnt * w * h);
  fonts[id].w = w; fonts[id].h = h; fonts[id].base = base; fonts[id].n = cnt;
  JSValue o = JS_NewObject(ctx);
  JS_SetPropertyStr(ctx, o, "w", JS_NewInt32(ctx, w));
  JS_SetPropertyStr(ctx, o, "h", JS_NewInt32(ctx, h));
  JS_SetPropertyStr(ctx, o, "base", JS_NewInt32(ctx, base));
  return o;
}

static int glyph_of(int id, uint32_t c) {
  int lo = 0, hi = fonts[id].n - 1;
  while (lo <= hi) { int m = (lo + hi) / 2; if (fonts[id].cp[m] == c) return m; if (fonts[id].cp[m] < c) lo = m + 1; else hi = m - 1; }
  return c == '?' ? -1 : glyph_of(id, '?');
}

static uint32_t utf8_next(const char **s) {
  const uint8_t *p = (const uint8_t *)*s; uint32_t c = *p++;
  if (c >= 0xf0 && p[0] && p[1] && p[2]) { c = (c & 7) << 18 | (p[0] & 63) << 12 | (p[1] & 63) << 6 | (p[2] & 63); p += 3; }
  else if (c >= 0xe0 && p[0] && p[1]) { c = (c & 15) << 12 | (p[0] & 63) << 6 | (p[1] & 63); p += 2; }
  else if (c >= 0xc0 && p[0]) { c = (c & 31) << 6 | (p[0] & 63); p += 1; }
  *s = (const char *)p;
  return c;
}

// text(font, x, y, string, colour [, maxWidth]) -> width drawn, in pixels.
// y is the top of the cell. Stops at maxWidth, ending in an ellipsis.
static JSValue h_text(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  int32_t id, x, y, col, maxw = 1 << 30;
  if (JS_ToInt32(ctx, &id, argv[0]) || JS_ToInt32(ctx, &x, argv[1]) || JS_ToInt32(ctx, &y, argv[2]) ||
      JS_ToInt32(ctx, &col, argv[4])) return JS_EXCEPTION;
  if (argc > 5 && !JS_IsUndefined(argv[5]) && JS_ToInt32(ctx, &maxw, argv[5])) return JS_EXCEPTION;
  if (id < 0 || id >= FONTS || !fonts[id].n || !cv) return JS_ThrowRangeError(ctx, "no such font");
  const char *str = JS_ToCString(ctx, argv[3]);
  if (!str) return JS_EXCEPTION;
  int w = fonts[id].w, h = fonts[id].h, x0 = x;
  size_t len = 0; for (const char *q = str; *q; ) { utf8_next(&q); len++; }
  int room = maxw / w, cut = (int)len > room;
  const char *s = str;
  for (int i = 0; *s && i < (cut ? room : (int)len); i++) {
    uint32_t c = utf8_next(&s);
    if (cut && i == room - 1) c = 0x2026;
    int g = glyph_of(id, c);
    if (g >= 0) {
      const uint8_t *ink = fonts[id].ink + (size_t)g * w * h;
      for (int yy = 0; yy < h; yy++) {
        int py = y + yy; if (py < 0 || py >= chh) continue;
        for (int xx = 0; xx < w; xx++) {
          int px = x + xx; if (px < 0 || px >= cw) continue;
          if (ink[yy * w + xx]) cv[(size_t)py * cw + px] = (uint8_t)col;
        }
      }
    }
    x += w;
  }
  JS_FreeCString(ctx, str);
  return JS_NewInt32(ctx, x - x0);
}

// room(w, h): the room surface, sized to the room in pixels. target(n): where
// drawing goes, 0 the screen's canvas or 1 the room. restore(x, y, top): the
// screen's canvas from row `top` down becomes the room's window at (x, y).
static JSValue h_room(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  int32_t w, h;
  if (JS_ToInt32(ctx, &w, argv[0]) || JS_ToInt32(ctx, &h, argv[1])) return JS_EXCEPTION;
  if (w <= 0 || h <= 0) return JS_ThrowRangeError(ctx, "room size");
  if (w != surfw[1] || h != surfh[1]) {
    free(surf[1]); surf[1] = calloc((size_t)w * h, 1);
    if (!surf[1]) return JS_ThrowOutOfMemory(ctx);
    surfw[1] = w; surfh[1] = h;
  }
  return JS_UNDEFINED;
}
static JSValue h_target(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  int32_t n;
  if (JS_ToInt32(ctx, &n, argv[0])) return JS_EXCEPTION;
  tgt = n == 1 && surf[1] ? 1 : 0;
  return JS_UNDEFINED;
}
static JSValue h_restore(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  int32_t ox = 0, oy = 0, top = 0;
  if (argc > 0 && JS_ToInt32(ctx, &ox, argv[0])) return JS_EXCEPTION;
  if (argc > 1 && JS_ToInt32(ctx, &oy, argv[1])) return JS_EXCEPTION;
  if (argc > 2 && JS_ToInt32(ctx, &top, argv[2])) return JS_EXCEPTION;
  if (!surf[0] || !surf[1]) return JS_UNDEFINED;
  for (int y = top; y < surfh[0]; y++) {
    uint8_t *dst = surf[0] + (size_t)y * surfw[0];
    int ry = oy + y - top;
    if (ry < 0 || ry >= surfh[1]) { memset(dst, 0, surfw[0]); continue; }
    for (int x = 0; x < surfw[0]; x++) {
      int rx = ox + x;
      dst[x] = (rx >= 0 && rx < surfw[1]) ? surf[1][(size_t)ry * surfw[1] + rx] : 0;
    }
  }
  return JS_UNDEFINED;
}

// palette(index, 0xRRGGBB): sets the colour in every band, darkened per band.
static void mix_colour(int i) {
  uint32_t c = base[i];
  for (int b = 0; b < BANDS; b++) {
    if (i >= UI_FIRST) { pal[b][i] = c; continue; }          // interface colours ignore the lamp
    int r = ((c >> 16) & 255) + band_mix[b].r * band_mix[b].a / 256;
    int g = ((c >> 8) & 255) + band_mix[b].g * band_mix[b].a / 256;
    int l = (c & 255) + band_mix[b].b * band_mix[b].a / 256;
    if (r > 255) r = 255;
    if (g > 255) g = 255;
    if (l > 255) l = 255;
    int k = band_mix[b].keep;
    pal[b][i] = ((uint32_t)(r * k / 256) << 16) | ((uint32_t)(g * k / 256) << 8) | (uint32_t)(l * k / 256);
  }
}

static JSValue h_palette(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  int32_t i; uint32_t c;
  if (JS_ToInt32(ctx, &i, argv[0]) || JS_ToUint32(ctx, &c, argv[1])) return JS_EXCEPTION;
  if (i < 0 || i > 255) return JS_ThrowRangeError(ctx, "palette index");
  base[i] = c & 0xffffff;
  mix_colour(i);
  return JS_UNDEFINED;
}

// band(row, 0xRRGGBB warmth, warmth /256, kept /256): how a palette row lights
// a colour: the browser adds the band's warm colour ('lighter'), then darkens.
static JSValue h_band(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  int32_t b, a, keep; uint32_t w;
  if (JS_ToInt32(ctx, &b, argv[0]) || JS_ToUint32(ctx, &w, argv[1]) || JS_ToInt32(ctx, &a, argv[2]) ||
      JS_ToInt32(ctx, &keep, argv[3])) return JS_EXCEPTION;
  if (b < 0 || b >= BANDS) return JS_ThrowRangeError(ctx, "band");
  band_mix[b].r = (w >> 16) & 255; band_mix[b].g = (w >> 8) & 255; band_mix[b].b = w & 255;
  band_mix[b].a = a; band_mix[b].keep = keep;
  for (int i = 0; i < 256; i++) mix_colour(i);
  prev_ok = 0;                                                // every lit pixel may have changed
  return JS_UNDEFINED;
}

static JSValue h_fill(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  int32_t x, y, w, h, c;
  if (JS_ToInt32(ctx, &x, argv[0]) || JS_ToInt32(ctx, &y, argv[1]) || JS_ToInt32(ctx, &w, argv[2]) ||
      JS_ToInt32(ctx, &h, argv[3]) || JS_ToInt32(ctx, &c, argv[4])) return JS_EXCEPTION;
  if (x < 0) { w += x; x = 0; } if (y < 0) { h += y; y = 0; }
  if (x + w > cw) w = cw - x;
  if (y + h > chh) h = chh - y;
  for (int j = 0; j < h; j++) memset(cv + (size_t)(y + j) * cw + x, c, w > 0 ? w : 0);
  return JS_UNDEFINED;
}

// sprite(id, Uint8Array(400)): 0 clear, 1 light, 2 dark.
static JSValue h_sprite(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  int32_t id; size_t n;
  if (JS_ToInt32(ctx, &id, argv[0])) return JS_EXCEPTION;
  uint8_t *b = JS_GetUint8Array(ctx, &n, argv[1]);
  if (!b || n < 400 || id < 0 || id >= SPRITES) return JS_ThrowRangeError(ctx, "sprite");
  memcpy(spr[id], b, 400);
  return JS_UNDEFINED;
}

// blit(id, x, y, flip, light, dark)
static JSValue h_blit(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  int32_t id, x0, y0, flip, li, dk;
  if (JS_ToInt32(ctx, &id, argv[0]) || JS_ToInt32(ctx, &x0, argv[1]) || JS_ToInt32(ctx, &y0, argv[2]) ||
      JS_ToInt32(ctx, &flip, argv[3]) || JS_ToInt32(ctx, &li, argv[4]) || JS_ToInt32(ctx, &dk, argv[5])) return JS_EXCEPTION;
  if (id < 0 || id >= SPRITES) return JS_ThrowRangeError(ctx, "sprite id");
  for (int y = 0; y < 20; y++) {
    int yy = y0 + y; if (yy < 0 || yy >= chh) continue;
    for (int x = 0; x < 20; x++) {
      int xx = x0 + x; if (xx < 0 || xx >= cw) continue;
      uint8_t v = spr[id][y * 20 + (flip ? 19 - x : x)];
      if (v) cv[(size_t)yy * cw + xx] = v == 1 ? li : dk;
    }
  }
  return JS_UNDEFINED;
}

// The 4x4 ordered dither the browser uses: a pixel is drawn when its cell's
// threshold is below the level (0 none, 16 all). No alpha anywhere: effects
// fade by losing pixels, per design/palette.md.
static const uint8_t BAYER[4][4] = { { 0, 8, 2, 10 }, { 12, 4, 14, 6 }, { 3, 11, 1, 9 }, { 15, 7, 13, 5 } };

// blitEx(id, x, y, w, h, flip, light, dark, level): a sprite stretched to w x h
// by nearest neighbour (a crouch, a dash, a lean), through the dither.
static JSValue h_blitEx(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  int32_t id, x0, y0, w, h, flip, li, dk, level;
  if (JS_ToInt32(ctx, &id, argv[0]) || JS_ToInt32(ctx, &x0, argv[1]) || JS_ToInt32(ctx, &y0, argv[2]) ||
      JS_ToInt32(ctx, &w, argv[3]) || JS_ToInt32(ctx, &h, argv[4]) || JS_ToInt32(ctx, &flip, argv[5]) ||
      JS_ToInt32(ctx, &li, argv[6]) || JS_ToInt32(ctx, &dk, argv[7]) || JS_ToInt32(ctx, &level, argv[8])) return JS_EXCEPTION;
  if (id < 0 || id >= SPRITES || w <= 0 || h <= 0) return JS_UNDEFINED;
  for (int y = 0; y < h; y++) {
    int yy = y0 + y; if (yy < 0 || yy >= chh) continue;
    int sy = y * 20 / h;
    for (int x = 0; x < w; x++) {
      int xx = x0 + x; if (xx < 0 || xx >= cw) continue;
      if (BAYER[yy & 3][xx & 3] >= level) continue;
      int sx = x * 20 / w;
      uint8_t v = spr[id][sy * 20 + (flip ? 19 - sx : sx)];
      if (v) cv[(size_t)yy * cw + xx] = v == 1 ? li : dk;
    }
  }
  return JS_UNDEFINED;
}

// dither(x, y, w, h, colour, level): a rectangle through the dither.
static JSValue h_dither(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  int32_t x0, y0, w, h, c, level;
  if (JS_ToInt32(ctx, &x0, argv[0]) || JS_ToInt32(ctx, &y0, argv[1]) || JS_ToInt32(ctx, &w, argv[2]) ||
      JS_ToInt32(ctx, &h, argv[3]) || JS_ToInt32(ctx, &c, argv[4]) || JS_ToInt32(ctx, &level, argv[5])) return JS_EXCEPTION;
  for (int y = y0 < 0 ? 0 : y0; y < y0 + h && y < chh; y++)
    for (int x = x0 < 0 ? 0 : x0; x < x0 + w && x < cw; x++)
      if (BAYER[y & 3][x & 3] < level) cv[(size_t)y * cw + x] = (uint8_t)c;
  return JS_UNDEFINED;
}

// lamp(mode, cx, cy, radius, fx, fy, back, chunk, edge, top)
//   mode 0: no lamp (daylight), 1: the lamp, 2: everything dimmed (a screen is open).
//   The rest as render/canvas.js drawLight: an egg aimed along (fx, fy), back
//   the share of the radius behind you, and the outer band's per-block jitter
//   seeded by the flicker chunk, `edge` its amplitude. Rows above `top` are never lit.
static JSValue h_lamp(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  int32_t mode, chunk, top; double cx, cy, R, fx, fy, back, edge;
  if (JS_ToInt32(ctx, &mode, argv[0]) || JS_ToFloat64(ctx, &cx, argv[1]) || JS_ToFloat64(ctx, &cy, argv[2]) ||
      JS_ToFloat64(ctx, &R, argv[3]) || JS_ToFloat64(ctx, &fx, argv[4]) || JS_ToFloat64(ctx, &fy, argv[5]) ||
      JS_ToFloat64(ctx, &back, argv[6]) || JS_ToInt32(ctx, &chunk, argv[7]) || JS_ToFloat64(ctx, &edge, argv[8]) ||
      JS_ToInt32(ctx, &top, argv[9])) return JS_EXCEPTION;
  if (!lgrid) return JS_UNDEFINED;
  lamp_top = top; lamp_mode = mode;
  if (mode != 1) { memset(lgrid, mode == 2 ? B_DIM : B_NONE, (size_t)lgw * lgh); return JS_UNDEFINED; }
  const double lim[3] = { 0.52 * 0.52, 0.80 * 0.80, 1.0 };
  double qx = cx / LQ, qy = (cy - top) / LQ, Rq = R / LQ, R2 = Rq * Rq;
  if (R2 < 1) R2 = 1;
  for (int gy = 0; gy < lgh; gy++)
    for (int gx = 0; gx < lgw; gx++) {
      double dx = gx + 0.5 - qx, dy = gy + 0.5 - qy, d2 = dx * dx + dy * dy, d = sqrt(d2);
      double cosT = d > 1e-6 ? (dx * fx + dy * fy) / d : 1, sh = back + (1 - back) * (1 + cosT) / 2;
      double t2 = d2 / (R2 * sh * sh);
      uint32_t r = (uint32_t)(gx * 73856093) ^ (uint32_t)(gy * 19349663) ^ (uint32_t)(chunk * 83492791);
      r = (uint32_t)((int32_t)(r ^ (r >> 13)) * 1274126177);
      double e = 1 + ((double)((r >> 16) % 201) / 100 - 1) * edge;
      int b = t2 <= lim[0] ? B_CORE : t2 <= lim[1] ? B_LANTERN : t2 <= lim[2] * e * e ? B_EDGE : B_BEYOND;
      lgrid[gy * lgw + gx] = (uint8_t)b;
    }
  return JS_UNDEFINED;
}

// Scale the canvas k times into a 32-bit XRGB destination, choosing each
// pixel's palette row by its lamp band. With `diff`, each composed pixel is
// compared with the last frame shown and only runs that changed are written;
// the lamp moves with the Worker, but only its band edges change colour.
// Returns the number of canvas pixels written.
// The panel rectangle the last write_scaled touched, for SDL_UpdateWindowSurfaceRects.
static int bx0, by0, bx1, by1;
static long write_scaled(uint8_t *dst, int pitch, int dw, int dh, int x0, int y0, int k, int diff) {
  static uint32_t comp[4096], line[4096 * 4];
  static uint8_t band[4096];
  long wrote = 0;
  bx0 = by0 = 1 << 30; bx1 = by1 = -1;
  if (!prev_ok) diff = 0;
  for (int y = 0; y < chh; y++) {
    int dy = y0 + y * k;
    if (dy < 0 || dy + k > dh) continue;
    const uint8_t *src = cv + (size_t)y * cw;
    uint8_t *src_was = prev_cv + (size_t)y * cw;
    uint32_t *was = prev + (size_t)y * cw;
    int lit = y >= lamp_top;
    const uint8_t *grow = lit ? lgrid + (size_t)((y - lamp_top) / LQ) * lgw : NULL;
    const uint8_t *gwas = lit ? lprev + (size_t)((y - lamp_top) / LQ) * lgw : NULL;
    // Skip a row outright when its colour numbers and its lamp blocks are unchanged.
    if (diff && !memcmp(src, src_was, cw) && (!lit || !memcmp(grow, gwas, lgw))) continue;
    if (lit) for (int x = 0; x < cw; x++) band[x] = grow[x / LQ];
    else memset(band, B_NONE, cw);
    for (int x = 0; x < cw; x++) comp[x] = pal[band[x]][src[x]];
    memcpy(src_was, src, cw);
    int x = 0;
    while (x < cw) {
      if (diff && comp[x] == was[x]) { x++; continue; }
      int e = x + 1;
      if (diff) while (e < cw && comp[e] != was[e]) e++;
      else e = cw;
      int sx = x0 + x * k, n = (e - x) * k, off = 0;
      if (sx < 0) { off = -sx; sx = 0; }
      if (sx + (n - off) > dw) n = dw - sx + off;
      if (n - off > 0) {
        uint32_t *o = line;
        for (int i = x; i < e; i++) for (int r = 0; r < k; r++) *o++ = comp[i];
        for (int r = 0; r < k; r++)
          memcpy(dst + (size_t)(dy + r) * pitch + (size_t)sx * 4, line + off, (size_t)(n - off) * 4);
        if (sx < bx0) bx0 = sx;
        if (sx + n - off > bx1) bx1 = sx + n - off;
        if (dy < by0) by0 = dy;
        if (dy + k > by1) by1 = dy + k;
      }
      memcpy(was + x, comp + x, (size_t)(e - x) * 4);
      wrote += e - x;
      x = e;
    }
  }
  memcpy(lprev, lgrid, (size_t)lgw * lgh);
  prev_ok = 1;
  return wrote;
}

// show(mode, x0, y0, k) -> { write, push } in ms, and { pixels } written.
//   mode 2: as mode 1, but only the pixels that changed since the last frame.
//   mode 0: the SDL window surface, then SDL_UpdateWindowSurface.
//   mode 1: straight into the framebuffer page being shown (/dev/fb0, mmap).
static JSValue h_show(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  int32_t mode, x0, y0, k;
  if (JS_ToInt32(ctx, &mode, argv[0]) || JS_ToInt32(ctx, &x0, argv[1]) || JS_ToInt32(ctx, &y0, argv[2]) ||
      JS_ToInt32(ctx, &k, argv[3])) return JS_EXCEPTION;
  tgt = 0;                                                    // the screen is always surface 0
  if (!cv || k < 1 || cw * k > 4096) return JS_ThrowRangeError(ctx, "no canvas");
  double a = now_ms(), b, c;
  long wrote;
  if (mode == 1 || mode == 2) {
    if (fbfd < 0) {
      fbfd = open("/dev/fb0", O_RDWR);
      if (fbfd < 0 || ioctl(fbfd, FBIOGET_FSCREENINFO, &fbf) || ioctl(fbfd, FBIOGET_VSCREENINFO, &fbv))
        return JS_ThrowInternalError(ctx, "fb0: cannot open or query");
      if (fbv.bits_per_pixel != 32) return JS_ThrowInternalError(ctx, "fb0: %d bpp, not 32", fbv.bits_per_pixel);
      fblen = fbf.smem_len;
      fbmem = mmap(NULL, fblen, PROT_READ | PROT_WRITE, MAP_SHARED, fbfd, 0);
      if (fbmem == MAP_FAILED) { fbmem = NULL; return JS_ThrowInternalError(ctx, "fb0: mmap failed"); }
    }
    ioctl(fbfd, FBIOGET_VSCREENINFO, &fbv);
    size_t page = (size_t)fbv.yoffset * fbf.line_length;
    if (page + (size_t)fbv.yres * fbf.line_length > fblen) page = 0;
    wrote = write_scaled(fbmem + page, fbf.line_length, fbv.xres, fbv.yres, x0, y0, k, mode == 2);
    b = now_ms(); c = b;
  } else {
    // Through SDL's window surface: what the panel shows, whatever the driver
    // has done with its layers (after a wake from sleep, a frame written
    // straight to fb0 lands in a layer that is not displayed; 2026-11-28).
    // Mode 3 writes only the changed pixels and asks SDL to update only the
    // rectangle round them; mode 0 writes and updates everything.
    if (!win) return JS_ThrowInternalError(ctx, "not open");
    SDL_Surface *s = SDL_GetWindowSurface(win);
    if (s->format->BytesPerPixel != 4) return JS_ThrowInternalError(ctx, "surface is not 32-bit");
    if (SDL_MUSTLOCK(s)) SDL_LockSurface(s);
    wrote = write_scaled(s->pixels, s->pitch, s->w, s->h, x0, y0, k, mode == 3);
    if (SDL_MUSTLOCK(s)) SDL_UnlockSurface(s);
    b = now_ms();
    if (mode == 3) {
      if (wrote > 0) { SDL_Rect r = { bx0, by0, bx1 - bx0, by1 - by0 }; SDL_UpdateWindowSurfaceRects(win, &r, 1); }
    } else SDL_UpdateWindowSurface(win);
    c = now_ms();
  }
  JSValue o = JS_NewObject(ctx);
  JS_SetPropertyStr(ctx, o, "write", JS_NewFloat64(ctx, b - a));
  JS_SetPropertyStr(ctx, o, "push", JS_NewFloat64(ctx, c - b));
  JS_SetPropertyStr(ctx, o, "pixels", JS_NewInt64(ctx, wrote));
  return o;
}

static JSValue h_fbinfo(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
  struct fb_var_screeninfo v; struct fb_fix_screeninfo f; char line[256];
  int fd = open("/dev/fb0", O_RDONLY);
  if (fd < 0 || ioctl(fd, FBIOGET_FSCREENINFO, &f) || ioctl(fd, FBIOGET_VSCREENINFO, &v)) { if (fd >= 0) close(fd); return JS_NewString(ctx, "fb0: unavailable"); }
  close(fd);
  snprintf(line, sizeof line, "fb0 %s: %ux%u virtual %ux%u, yoffset %u, %u bpp, line %u, smem %u, R@%u G@%u B@%u",
           f.id, v.xres, v.yres, v.xres_virtual, v.yres_virtual, v.yoffset, v.bits_per_pixel, f.line_length, f.smem_len,
           v.red.offset, v.green.offset, v.blue.offset);
  return JS_NewString(ctx, line);
}

static const JSCFunctionListEntry host_funcs[] = {
  JS_CFUNC_DEF("open", 0, h_open),
  JS_CFUNC_DEF("size", 0, h_size),
  JS_CFUNC_DEF("present", 6, h_present),
  JS_CFUNC_DEF("pad", 0, h_pad),
  JS_CFUNC_DEF("now", 0, h_now),
  JS_CFUNC_DEF("sleep", 1, h_sleep),
  JS_CFUNC_DEF("cpu", 0, h_cpu),
  JS_CFUNC_DEF("readText", 1, h_readText),
  JS_CFUNC_DEF("readBytes", 1, h_readBytes),
  JS_CFUNC_DEF("loadCells", 4, h_loadCells),
  JS_CFUNC_DEF("readFile", 1, h_readFile),
  JS_CFUNC_DEF("writeFile", 2, h_writeFile),
  JS_CFUNC_DEF("removeFile", 1, h_removeFile),
  JS_CFUNC_DEF("log", 1, h_log),
  JS_CFUNC_DEF("close", 0, h_close),
  JS_CFUNC_DEF("canvas", 2, h_canvas),
  JS_CFUNC_DEF("font", 2, h_font),
  JS_CFUNC_DEF("text", 6, h_text),
  JS_CFUNC_DEF("room", 2, h_room),
  JS_CFUNC_DEF("target", 1, h_target),
  JS_CFUNC_DEF("restore", 3, h_restore),
  JS_CFUNC_DEF("palette", 2, h_palette),
  JS_CFUNC_DEF("fill", 5, h_fill),
  JS_CFUNC_DEF("sprite", 2, h_sprite),
  JS_CFUNC_DEF("blit", 6, h_blit),
  JS_CFUNC_DEF("blitEx", 9, h_blitEx),
  JS_CFUNC_DEF("dither", 6, h_dither),
  JS_CFUNC_DEF("lamp", 10, h_lamp),
  JS_CFUNC_DEF("band", 4, h_band),
  JS_CFUNC_DEF("show", 4, h_show),
  JS_CFUNC_DEF("fbinfo", 0, h_fbinfo),
};

static int host_init(JSContext *ctx, JSModuleDef *m) {
  return JS_SetModuleExportList(ctx, m, host_funcs, countof(host_funcs));
}

// While the game runs, Knulli's battery saver must not dim the panel or
// suspend under it (KNULLI-DEV-NOTES §8): a pause file says so, and it goes
// again on every way out. /var/run is tmpfs, so a crash leaves it only until
// the next boot or launch.
#define PAUSE_DIR "/var/run/battery-saver"
#define PAUSE_FILE PAUSE_DIR "/paramyth.pause"
static void unpause(void) { unlink(PAUSE_FILE); }

int main(int argc, char **argv) {
  if (argc < 2) { fprintf(stderr, "usage: %s <entry.js>\n", argv[0]); return 2; }
  if (access(PAUSE_DIR, W_OK) == 0) { FILE *pf = fopen(PAUSE_FILE, "w"); if (pf) fclose(pf); atexit(unpause); }
  JSRuntime *rt = JS_NewRuntime();
  js_std_init_handlers(rt);
  JSContext *ctx = JS_NewContext(rt);
  js_init_module_std(ctx, "qjs:std");
  js_init_module_os(ctx, "qjs:os");
  JSModuleDef *m = JS_NewCModule(ctx, "brick:host", host_init);
  JS_AddModuleExportList(ctx, m, host_funcs, countof(host_funcs));
  JS_SetModuleLoaderFunc2(rt, NULL, js_module_loader, js_module_check_attributes, NULL);
  JS_SetHostPromiseRejectionTracker(rt, js_std_promise_rejection_tracker, NULL);
  js_std_add_helpers(ctx, argc - 1, argv + 1);

  size_t n; uint8_t *buf = js_load_file(ctx, &n, argv[1]);
  if (!buf) { fprintf(stderr, "cannot read %s\n", argv[1]); return 1; }
  int rc = 0;
  JSValue val = JS_Eval(ctx, (const char *)buf, n, argv[1], JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
  js_free(ctx, buf);
  if (!JS_IsException(val)) {
    js_module_set_import_meta(ctx, val, true, true);
    val = JS_EvalFunction(ctx, val);
  }
  val = js_std_await(ctx, val);
  if (JS_IsException(val)) { js_std_dump_error(ctx); rc = 1; }
  JS_FreeValue(ctx, val);
  if (!rc && js_std_loop(ctx)) rc = 1;
  if (win) SDL_Quit();
  js_std_free_handlers(rt);
  JS_FreeContext(ctx);
  JS_FreeRuntime(rt);
  return rc;
}
