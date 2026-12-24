"""One image from many: python3 scripts/contact-sheet.py out.jpg columns width a.jpg b.jpg ..."""
import sys
from PIL import Image
out, cols, w, files = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4:]
ims = [Image.open(f).convert('RGB') for f in files]
h = max(round(w * i.height / i.width) for i in ims)
rows = -(-len(ims) // cols)
sheet = Image.new('RGB', (cols * w, rows * h))
for n, i in enumerate(ims):
    sheet.paste(i.resize((w, round(w * i.height / i.width)), Image.LANCZOS), (n % cols * w, n // cols * h))
sheet.save(out, quality=90)
