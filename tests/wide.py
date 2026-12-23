import sys
from PIL import Image
# usage: wide.py <width> frames... : contact sheet that keeps each frame's shape
w=int(sys.argv[1]); ims=[Image.open(f'tests/out/{n}.png').convert('RGB') for n in sys.argv[2:]]
ims=[i.resize((w,round(i.height*w/i.width))) for i in ims]; h=max(i.height for i in ims); c=min(2,len(ims))
s=Image.new('RGB',(c*w,-(-len(ims)//c)*h))
for k,i in enumerate(ims): s.paste(i,((k%c)*w,(k//c)*h))
s.save('tests/out/sheet.png')
