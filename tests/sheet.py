import sys
from PIL import Image
names=sys.argv[2:]; cols=min(3,len(names)); rows=-(-len(names)//cols); w=int(sys.argv[1])
s=Image.new('RGB',(cols*w,rows*w))
for i,n in enumerate(names): s.paste(Image.open(f'tests/out/{n}.png').convert('RGB').resize((w,w)),((i%cols)*w,(i//cols)*w))
s.save('tests/out/sheet.png')
