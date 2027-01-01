node run.mjs $1; python3 - <<'P'
from PIL import Image
for g in 'ab':
    im=Image.new('RGB',(1180*2+10,740*4+30))
    for i in range(8):
        im.paste(Image.open(f'out/{g}{i+1}.png'),((i%2)*1190,(i//2)*750))
    im.resize((im.width*2//3,im.height*2//3),Image.LANCZOS).save(f'out/sheet_{g}.png')
P
