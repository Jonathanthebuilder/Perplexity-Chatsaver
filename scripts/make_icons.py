from pathlib import Path

from PIL import Image, ImageDraw

SIZE = 512
SS = 4
OUT = Path(__file__).resolve().parent.parent / "src" / "assets" / "icons"
OUT.mkdir(parents=True, exist_ok=True)


def gradient(size):
    img = Image.new("RGB", (size, size))
    pixels = img.load()
    start = (109, 94, 248)
    end = (72, 61, 200)
    for y in range(size):
        for x in range(size):
            t = (x * 0.55 + y * 0.45) / max(1, size - 1)
            pixels[x, y] = tuple(round(start[i] + (end[i] - start[i]) * t) for i in range(3))
    return img


def rounded_mask(size, radius):
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def make_icon(size, supersample=SS):
    canvas_size = size * supersample
    scale = canvas_size / SIZE

    bg = gradient(canvas_size)
    mask = rounded_mask(canvas_size, int(112 * scale))
    icon = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    icon.paste(bg, (0, 0), mask)

    glyph = Image.new("L", (canvas_size, canvas_size), 0)
    draw = ImageDraw.Draw(glyph)

    def box(coords):
        return tuple(int(value * scale) for value in coords)

    draw.rounded_rectangle(box((146, 118, 238, 396)), radius=int(34 * scale), fill=255)
    draw.ellipse(box((190, 108, 402, 320)), fill=255)
    draw.ellipse(box((252, 170, 344, 258)), fill=0)

    # A small sparkle/dot to make the mark feel like a memo, not a letter logo.
    draw.ellipse(box((352, 346, 404, 398)), fill=255)

    white = Image.new("RGBA", (canvas_size, canvas_size), (255, 255, 255, 255))
    icon = Image.composite(white, icon, glyph)

    return icon.resize((size, size), Image.LANCZOS)


for target in (16, 48, 128):
    make_icon(target).save(OUT / f"{target}.png")

print(f"Wrote icons to {OUT}")
