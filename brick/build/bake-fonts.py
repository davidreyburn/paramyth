#!/usr/bin/env python3
# Bakes DejaVu Sans Mono into the Brick's bitmap font format, without
# anti-aliasing: Brick Radio's look, which David approved on the device.
#
#   python3 bake-fonts.py <out dir>      (run in the build container)
#
# Sizes are WORLD pixels; the Brick draws them at 3x. Radio's approved sizes,
# in panel pixels, were 60 title, 42 body, 32 status, 28 labels:
#   20 -> 60, 14 -> 42, 11 -> 33, 10 -> 30. (9 had 7-pixel capitals: A a lump, M a blob.)
#
# A .font file, little-endian:
#   "PMF1", u16 size, u16 cell w, u16 cell h, u16 baseline, u16 count,
#   count x u32 codepoint (ascending), then count x (w*h) bytes, 1 = ink.

import os, struct, sys
from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1] if len(sys.argv) > 1 else 'out/fonts'
FACES = {
    'regular': '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
    'bold': '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',
}
SIZES = {'label': (10, 'regular'), 'status': (11, 'regular'), 'body': (14, 'regular'), 'title': (20, 'bold')}

# ASCII, Latin-1, and what the game's text actually uses beyond them: the em
# dash and curly quote, the middle dot and arrows of the hints, and the mark
# sigils (core: thorn, omega, xi, section, delta, psi, sun, slashed O).
CODES = sorted(set(range(0x20, 0x7f)) | set(range(0xa0, 0x100)) | {
    0x2014, 0x2013, 0x2018, 0x2019, 0x201c, 0x201d, 0x2026, 0x2022,
    0x2190, 0x2191, 0x2192, 0x2193, 0x0394, 0x039e, 0x03a8, 0x03a9,
})

os.makedirs(OUT, exist_ok=True)
for name, (size, face) in SIZES.items():
    font = ImageFont.truetype(FACES[face], size)
    ascent, descent = font.getmetrics()
    w = round(font.getlength('M'))
    h = ascent + descent
    glyphs = []
    for cp in CODES:
        img = Image.new('1', (w, h), 0)
        d = ImageDraw.Draw(img)
        d.fontmode = '1'                       # no anti-aliasing
        d.text((0, 0), chr(cp), font=font, fill=1)
        glyphs.append(bytes(1 if img.getpixel((x, y)) else 0 for y in range(h) for x in range(w)))
    with open(os.path.join(OUT, f'{name}.font'), 'wb') as f:
        f.write(b'PMF1' + struct.pack('<HHHHH', size, w, h, ascent, len(CODES)))
        f.write(struct.pack(f'<{len(CODES)}I', *CODES))
        for g in glyphs: f.write(g)
    print(f'{name}: {size}px, cell {w}x{h}, {len(CODES)} glyphs')
