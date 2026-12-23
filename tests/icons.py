"""The app icon at the sizes it is really seen at: full, phone, yellkell.com, tabs, and in a round mask."""
from PIL import Image, ImageDraw
s=Image.new('RGB',(900,540),'#c9a227'); a=Image.open('public/icons/icon-512.png').convert('RGB'); s.paste(a,(10,10))
def r(n,x,y,rad):
    m=Image.new('L',(n*4,n*4),0); ImageDraw.Draw(m).rounded_rectangle((0,0,n*4-1,n*4-1),rad*4,fill=255); s.paste(a.resize((n,n),3),(x,y),m.resize((n,n)))
r(180,560,20,40); r(80,760,20,18); r(48,760,120,10); r(32,830,120,6)
m=Image.new('L',(720,720),0); ImageDraw.Draw(m).ellipse((72,72,648,648),fill=255); s.paste(Image.open('public/icons/icon-512-maskable.png').convert('RGB').resize((180,180),3),(560,240),m.resize((180,180)))
s.save('tests/out/sheet.png')
