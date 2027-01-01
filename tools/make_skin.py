"""The figure of the wardrobe when no skin is picked: drawn here, not one of Minecraft's."""
import random, sys
from PIL import Image
random.seed(7)
im = Image.new("RGBA", (64, 64))
px = im.load()
def rect(x, y, w, h, c, noise=6):
    for i in range(x, x + w):
        for j in range(y, y + h):
            d = random.randint(-noise, noise) if noise else 0
            px[i, j] = tuple(max(0, min(255, v + d)) for v in c) + (255,)
SKIN, HAIR, HOOD, DARK, BLUE, PANTS, SHOE = (214, 168, 138), (58, 46, 52), (52, 56, 68), (38, 41, 50), (79, 140, 255), (34, 36, 46), (222, 226, 234)
rect(0, 0, 32, 16, HAIR)
rect(16, 0, 8, 8, SKIN); rect(0, 12, 8, 4, SKIN); rect(16, 12, 8, 4, SKIN); rect(8, 11, 8, 5, SKIN); rect(9, 10, 5, 1, SKIN)
for x in (9, 14): px[x, 12] = (255, 255, 255, 255)
for x in (10, 13): px[x, 12] = BLUE + (255,)
rect(11, 14, 2, 1, (176, 120, 100), 0)
rect(16, 16, 24, 16, HOOD); rect(20, 20, 8, 1, DARK); rect(23, 20, 2, 12, DARK, 2); rect(21, 24, 1, 3, BLUE, 0); rect(26, 24, 1, 3, BLUE, 0); rect(16, 30, 24, 2, DARK)
# the arch of the client's symbol on the back
for x, y in [(34, 23), (35, 22), (36, 22), (37, 23), (34, 24), (37, 24), (34, 25), (37, 25), (34, 26), (37, 26)]: px[x, y] = BLUE + (255,)
for u, v in ((40, 16), (32, 48)):
    rect(u, v, 16, 16, HOOD); rect(u, v + 7, 16, 1, BLUE, 3); rect(u, v + 13, 16, 3, SKIN); rect(u + 8, v, 4, 4, SKIN)
for u, v in ((0, 16), (16, 48)):
    rect(u, v, 16, 16, PANTS); rect(u, v + 13, 16, 3, SHOE, 4); rect(u + 8, v, 4, 4, SHOE)
im.save(sys.argv[1], optimize=True)
