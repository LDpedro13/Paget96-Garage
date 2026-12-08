/*
 * How many pictures an app may hold (gfx.c image_room) on Mesa's surfaceless EGL: a whole turn of a car in many angles
 * fits (GFX_IMG_MAX), the next one is refused and says why, one dropped makes room, and all apps together stay under
 * GFX_IMG_ALL.
 *   EGL_PLATFORM=surfaceless build/host/test_pictures
 */
#include <EGL/egl.h>
#include <GLES2/gl2.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "gfx.h"

static int fails;
#define CHECK(cond, what) do { if (cond) printf("ok   %s\n", what); else { printf("FAIL %s\n", what); fails++; } } while (0)

int main(void) {
    EGLDisplay d = eglGetDisplay(EGL_DEFAULT_DISPLAY);
    EGLint ca[] = { EGL_SURFACE_TYPE, EGL_PBUFFER_BIT, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES2_BIT, EGL_NONE }, n;
    EGLint xa[] = { EGL_CONTEXT_CLIENT_VERSION, 2, EGL_NONE }, pa[] = { EGL_WIDTH, 16, EGL_HEIGHT, 16, EGL_NONE };
    EGLConfig cfg;
    if (!eglInitialize(d, NULL, NULL) || !eglChooseConfig(d, ca, &cfg, 1, &n) || n < 1) { puts("FAIL no EGL"); return 1; }
    eglBindAPI(EGL_OPENGL_ES_API);
    EGLContext ctx = eglCreateContext(d, cfg, EGL_NO_CONTEXT, xa);
    EGLSurface pb = eglCreatePbufferSurface(d, cfg, pa);
    if (!eglMakeCurrent(d, pb, pb, ctx) || gfx_init() < 0) { puts("FAIL no GL context"); return 1; }

    uint8_t *px = calloc(1, 1024 * 1024 * 4);
    gfx_client a, b; memset(&a, 0, sizeof a); memset(&b, 0, sizeof b); a.name = "a"; b.name = "b";
    uint32_t id = 1;
    while (id <= GFX_IMG_MAX && gfx_image_def(&a, id, 8, 8, px) == 0) id++;
    CHECK(id == GFX_IMG_MAX + 1 && a.nimage == GFX_IMG_MAX && GFX_IMG_MAX >= 300, "an app holds GFX_IMG_MAX pictures");
    CHECK(gfx_image_def(&a, id, 8, 8, px) < 0 && strstr(gfx_error(), "at most"), "the next one is refused, with the reason");
    gfx_image_drop(&a, 1);
    CHECK(gfx_image_def(&a, id, 8, 8, px) == 0, "one dropped makes room");
    gfx_client_free(&a); memset(&a, 0, sizeof a); a.name = "a";

    /* by bytes: 4 MB a picture; one app stops at GFX_IMG_BYTES, two at GFX_IMG_ALL */
    int na = 0, nb = 0;
    while (na < 100 && gfx_image_def(&a, 1 + na, 1024, 1024, px) == 0) na++;
    while (nb < 100 && gfx_image_def(&b, 1 + nb, 1024, 1024, px) == 0) nb++;
    CHECK(na == (int)(GFX_IMG_BYTES >> 22), "an app's pictures stop at GFX_IMG_BYTES");
    CHECK(na + nb == (int)(GFX_IMG_ALL >> 22), "all apps' pictures stop at GFX_IMG_ALL");
    gfx_client_free(&a);
    CHECK(gfx_image_def(&b, 200, 1024, 1024, px) == 0, "an app that leaves gives its room back");
    gfx_client_free(&b); free(px);
    puts(fails ? "test_pictures: FAILED" : "test_pictures: all passed");
    return fails != 0;
}
