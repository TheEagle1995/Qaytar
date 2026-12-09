"""Android ikonka va splash rasmlarini yaratadi: python3 scripts/gen-icons.py (mobile/ ichidan)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

RES = Path(__file__).resolve().parent.parent / "android/app/src/main/res"
GREEN = (15, 81, 50, 255)
LIGHT = (140, 220, 160, 255)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def glyph(size: int, scale: float, color=(255, 255, 255, 255)) -> Image.Image:
    """Shaffof fonda ♻ belgisi (adaptive icon foreground uchun markazdagi 66% xavfsiz zona)."""
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(FONT, int(size * scale))
    box = d.textbbox((0, 0), "♻", font=f)
    w, h = box[2] - box[0], box[3] - box[1]
    d.text(((size - w) / 2 - box[0], (size - h) / 2 - box[1]), "♻", font=f, fill=color)
    return im


def legacy(size: int, round_: bool) -> Image.Image:
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if round_:
        d.ellipse([0, 0, size - 1, size - 1], fill=GREEN)
    else:
        d.rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * 0.22), fill=GREEN)
    im.alpha_composite(glyph(size, 0.62))
    return im


DENS = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
for name, k in DENS.items():
    d = RES / f"mipmap-{name}"
    legacy(int(48 * k), False).save(d / "ic_launcher.png")
    legacy(int(48 * k), True).save(d / "ic_launcher_round.png")
    glyph(int(108 * k), 0.42).save(d / "ic_launcher_foreground.png")

(RES / "values/ic_launcher_background.xml").write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0F5132</color>\n</resources>\n'
)

for p in RES.glob("drawable*/splash.png"):
    w, h = Image.open(p).size
    im = Image.new("RGBA", (w, h), GREEN)
    s = int(min(w, h) * 0.5)
    g = glyph(s, 0.7)
    im.alpha_composite(g, ((w - s) // 2, (h - s) // 2 - int(h * 0.04)))
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(FONT, int(min(w, h) * 0.09))
    box = d.textbbox((0, 0), "Qaytar", font=f)
    d.text(((w - (box[2] - box[0])) / 2, (h + s) / 2 - int(h * 0.02)), "Qaytar", font=f, fill=(255, 255, 255, 255))
    im.convert("RGB").save(p)
print("icons + splash generated")
