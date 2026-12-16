import sys, subprocess
from PIL import Image
ROOT='E:/The Crunchy Heart/'
# usage: install_products.py num:name:url ...
for a in sys.argv[1:]:
    n,name,url=a.split(':',2)
    raw=f'{ROOT}assets/generated/raw/v2/{n}.png'
    import time
    for k in range(8):
        if subprocess.run(['curl','-sf','-L','-o',raw,url]).returncode==0: break
        time.sleep(15)
    else: print('FAILED',n); continue
    im=Image.open(raw).convert('RGB').resize((1200,1200),Image.LANCZOS)
    im.save(f'{ROOT}client/src/assets/products/{name}.webp',quality=88,method=6)
    t=im.copy(); t.thumbnail((700,700)); t.save(f'{ROOT}assets/generated/raw/w_{n}.jpg',quality=85)
    print('ok',n,name)
