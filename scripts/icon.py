from PIL import Image,ImageDraw
from pathlib import Path
folder=Path("src-tauri/icons")
folder.mkdir(exist_ok=True)
im=Image.new("RGBA",(256,256))
draw=ImageDraw.Draw(im)
draw.rounded_rectangle((0,0,255,255),radius=60,fill="#141422")
draw.polygon([(38,211),(38,45),(81,45),(173,143),(173,45),(218,45),(218,211),(175,211),(83,113),(83,211)],fill="#a294ff")
draw.polygon([(103,45),(150,45),(150,94)],fill="#69baff")
draw.polygon([(106,162),(153,211),(106,211)],fill="#69baff")
im.save(folder/"icon.png")
im.save(folder/"icon.ico")
