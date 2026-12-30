"""Draw the answer clock on a still of the question, then reveal the phrase."""
import json
import subprocess
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

background, result, payload = sys.argv[1:]
data = json.loads(payload)
canvas = Image.open(background).convert("RGB")
assert canvas.size == (1080, 1920)
font_dir = Path("/usr/share/fonts")
latin = font_dir / "truetype/dejavu/DejaVuSans-Bold.ttf"
chinese = font_dir / "opentype/noto/NotoSansCJK-Bold.ttc"
if sys.platform == "darwin":
    latin = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
    chinese = "/System/Library/Fonts/STHeiti Medium.ttc"

ink, gold, light = "#172635", "#ffcf72", "#fff5da"
pen = ImageDraw.Draw(canvas)
pen.rectangle((0, 1140, 1080, 1920), fill=ink)
pen.rounded_rectangle((440, 1170, 640, 1176), 3, fill="#516171")


def label(draw, y, text, size, color=light, han=False):
    font = ImageFont.truetype(str(chinese if han else latin), size, index=2 if han and sys.platform != "darwin" else 0)
    assert draw.textlength(text, font=font) < 940
    draw.text((515, y), text, font=font, fill=color, anchor="mm")


label(pen, 1250, data["hint"], 59)
answer = canvas.copy()
solution = ImageDraw.Draw(answer)
label(solution, 1420, data["hanzi"], 124, gold, True)
label(solution, 1550, data["pinyin"], 59)
label(pen, 1370, "Siz ayting", 44, gold)
number = ImageFont.truetype(str(latin), 66)
clock = (435, 1440, 595, 1600)
# Keep the stage visible. Only the response area changes during the pause.
with subprocess.Popen([
    "ffmpeg", "-v", "error", "-f", "rawvideo", "-s", "1080x1920", "-pix_fmt", "rgb24",
    "-r", "30", "-i", "-", "-an", "-pix_fmt", "yuv420p", "-c:v", "libx264",
    "-preset", "veryfast", "-crf", "17", result,
], stdin=subprocess.PIPE) as proc:
    for frame in range(data["frames"]):
        if frame < data["reveal"]:
            pic = canvas.copy()
            draw = ImageDraw.Draw(pic)
            remaining = data["reveal"] - frame
            draw.ellipse(clock, outline="#405364", width=10)
            draw.arc(clock, -90, -90 + remaining * 360 / data["reveal"], fill=gold, width=10)
            draw.text((515, 1518), str((remaining + 29) // 30), font=number, fill=light, anchor="mm")
        else:
            pic = answer
        proc.stdin.write(pic.tobytes())
    proc.stdin.close()
    if proc.wait():
        raise RuntimeError("practice video failed")
