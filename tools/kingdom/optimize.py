"""Pasa los renders a WebP en src/kingdom/art. Uso: python tools/kingdom/optimize.py <salida de scene.py o cave.py>  (requiere Pillow)"""
import glob, os, sys
from PIL import Image

src = sys.argv[1]
dst = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'kingdom', 'art')
os.makedirs(dst, exist_ok=True)
total = 0
for f in sorted(glob.glob(os.path.join(src, '*.png'))):
    name = os.path.splitext(os.path.basename(f))[0]
    size = (1600, 900) if name[0] in 'sd' else (320, 320)
    out = os.path.join(dst, name + '.webp')
    Image.open(f).convert('RGB').resize(size, Image.LANCZOS).save(out, quality=80, method=6)
    total += os.path.getsize(out)
print(f'{total / 2**20:.1f} MB')
