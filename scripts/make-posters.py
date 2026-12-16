"""
Character cards -> program posters.

Turns each cut-out card (a transparent PNG, e.g. 1080 x 1350) into the program's poster:
public/programs/posters/<id>.webp, 810 x 1080 (3:4), transparent, the artwork cropped to what is
visible and centred. data/programs.js then needs `poster: true` for that program.

Run from the project folder (needs Python with Pillow: pip install pillow):
    python scripts/make-posters.py                 every card found
    python scripts/make-posters.py shark-tank      only these program ids

A card that is not in the folder yet is skipped with a note (nothing else changes).
"""
import os
import sys

from PIL import Image

SRC = "program images/char cards"
DST = "public/programs/posters"

# Card file name (without .png) -> program id in data/programs.js.
CARDS = {
    "photography": "photography",
    "face painting": "face-painting",
    "THEME DANCE": "theme-dance",
    "fashion show group": "fashion-show-group",
    "fashion show single": "fashion-show-single",
    "Reel making": "reel-making",
    "RJ hunt": "rj-hunt",
    "logo design": "logo-design",
    "Coding comp": "coding-competition",
    "E-Sports": "e-sports",
    "mini militia": "mini-militia",
    "best manager": "best-manager",
    "Business quiz": "business-quiz",
    "Corporate walk": "corporate-walk",
    "treasure hunt": "scavenger-hunt",
    # Still to come (save the PNGs under these names):
    "reverse marketing": "reverse-marketing",
    "shark tank": "shark-tank",
    "best social worker": "best-social-worker",
    "marketing game": "marketing-game",
}

W, H = 810, 1080  # the poster size every component expects (3:4)
FILL_W, FILL_H = 0.94, 0.92  # the artwork's largest share of the poster
SOLID = 64  # alpha above this counts as artwork when cropping (ignores faint haze at the edges)
QUALITY = 72  # 72 / 70 halves the files (~2 MB -> ~1 MB for 15) with no visible loss (checked 2026-12-16)
ALPHA_QUALITY = 70


def make(name, pid):
    src = os.path.join(SRC, f"{name}.png")
    if not os.path.exists(src):
        print(f"skip  {pid:20} (no '{name}.png' yet)")
        return
    im = Image.open(src).convert("RGBA")
    box = im.getchannel("A").point(lambda a: 255 if a > SOLID else 0).getbbox()
    if box:
        im = im.crop(box)
    s = min(W * FILL_W / im.width, H * FILL_H / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))  # transparent: the page shows through
    out.alpha_composite(im, ((W - im.width) // 2, (H - im.height) // 2))
    dst = os.path.join(DST, f"{pid}.webp")
    out.save(dst, "WEBP", quality=QUALITY, alpha_quality=ALPHA_QUALITY, method=6)
    print(f"made  {pid:20} {os.path.getsize(dst) // 1024} KB")


def main():
    only = set(sys.argv[1:])
    for name, pid in CARDS.items():
        if not only or pid in only:
            make(name, pid)


if __name__ == "__main__":
    main()
