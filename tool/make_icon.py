#!/usr/bin/env python3
"""Draws the chitchat launcher icon and writes every density Android wants.

The mark is a speech bubble made of mesh: three nodes joined by links, sitting
inside the bubble outline. It reads as "chat" at a glance and as "these phones
are linked to each other" once you look — which is the whole app.

Kept as a script rather than checked-in art so the icon can be re-cut at any
size without hunting for a source file.
"""

import math
import os
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), "..", "android", "app", "src",
                   "main", "res")

# The app's own palette, so the icon belongs to the same object as the UI.
BG_TOP = (12, 14, 34)
BG_BOTTOM = (3, 4, 14)
VIOLET = (139, 122, 255)
CYAN = (111, 227, 255)
MINT = (95, 227, 192)
AMBER = (255, 180, 84)
WHITE = (238, 241, 250)

# Densities Android asks for, plus the Play listing size.
SIZES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}

S = 1024  # draw large, downsample for clean edges


def lerp(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def background():
    """Vertical night gradient with a soft violet glow behind the mark."""
    img = Image.new("RGB", (S, S), BG_BOTTOM)
    draw = ImageDraw.Draw(img)
    for y in range(S):
        draw.line([(0, y), (S, y)], fill=lerp(BG_TOP, BG_BOTTOM, y / S))

    glow = Image.new("RGB", (S, S), (0, 0, 0))
    ImageDraw.Draw(glow).ellipse(
        [S * 0.16, S * 0.10, S * 0.86, S * 0.80], fill=(60, 44, 150))
    glow = glow.filter(ImageFilter.GaussianBlur(S // 7))
    return Image.blend(img, Image.blend(img, glow, 0.55), 0.7)


def bubble_outline(draw, w):
    """A rounded speech bubble with a tail at the bottom left."""
    box = [S * 0.20, S * 0.20, S * 0.80, S * 0.66]
    draw.rounded_rectangle(box, radius=S * 0.15, outline=WHITE, width=w)
    # Tail: a short wedge under the left of the bubble, drawn as one stroke so
    # the corner joins cleanly instead of crossing itself.
    draw.line(
        [(S * 0.335, S * 0.650), (S * 0.315, S * 0.755), (S * 0.445, S * 0.650)],
        fill=WHITE, width=w, joint="curve")


def mark():
    """The bubble and its three linked nodes, drawn on transparency."""
    layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)

    bubble_outline(draw, w=round(S * 0.042))

    # Three nodes in a triangle inside the bubble, every pair linked.
    nodes = [
        (S * 0.355, S * 0.365, CYAN),
        (S * 0.645, S * 0.365, VIOLET),
        (S * 0.500, S * 0.545, MINT),
    ]
    for i, (x1, y1, _) in enumerate(nodes):
        for x2, y2, _ in nodes[i + 1:]:
            draw.line([(x1, y1), (x2, y2)], fill=(150, 160, 220), width=round(S * 0.020))

    for x, y, colour in nodes:
        r = S * 0.062
        draw.ellipse([x - r, y - r, x + r, y + r], fill=colour)

    return layer


def compose():
    base = background().convert("RGBA")
    art = mark()

    # A soft copy of the mark underneath makes it glow rather than sit flat.
    halo = art.filter(ImageFilter.GaussianBlur(S // 40))
    base.alpha_composite(halo)
    base.alpha_composite(art)
    return base.convert("RGB")


def rounded(img, radius_ratio=0.22):
    """Legacy launchers get a pre-rounded square."""
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, S - 1, S - 1], radius=round(S * radius_ratio), fill=255)
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def circular(img):
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, S - 1, S - 1], fill=255)
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def foreground_only():
    """Adaptive icons crop to a circle, so the mark sits in the safe middle."""
    layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    art = mark().resize((round(S * 0.62), round(S * 0.62)), Image.LANCZOS)
    layer.alpha_composite(art, (round(S * 0.19), round(S * 0.19)))
    return layer


def write(image, folder, name, size):
    path = os.path.join(OUT, folder)
    os.makedirs(path, exist_ok=True)
    image.resize((size, size), Image.LANCZOS).save(
        os.path.join(path, name + ".png"))


def main():
    full = compose()
    square = rounded(full)
    circle = circular(full)
    fg = foreground_only()

    for folder, size in SIZES.items():
        write(square, folder, "ic_launcher", size)
        write(circle, folder, "ic_launcher_round", size)
        write(fg, folder, "ic_launcher_foreground", size)

    # A big one for the Play listing and for looking at.
    square.resize((512, 512), Image.LANCZOS).save(
        os.path.join(os.path.dirname(__file__), "..", "chitchat-icon-512.png"))
    print("icons written to", os.path.normpath(OUT))


if __name__ == "__main__":
    main()
