"""Descarga de Poly Haven (CC0) las texturas y modelos que usa scene.py. Uso: python fetch_assets.py <carpeta>"""
import json,os,sys,hashlib,urllib.request
from concurrent.futures import ThreadPoolExecutor
out=sys.argv[1]
TEX='castle_wall_slates clay_roof_tiles_03 clay_roof_tiles_02 roof_slates_03 roof_slates_02 thatch_roof_angled medieval_wall_01 weathered_brown_planks dark_wooden_planks cobblestone_floor_08 rocky_terrain_02 sparse_grass grass_path_2 rock_face_03 coast_sand_01 marble_01'.split()
MOD='fir_sapling_medium island_tree_02 jacaranda_tree dutch_ship_medium treasure_chest wine_barrel_01 wooden_crate_01 searsia_burchellii namaqualand_boulder_02'.split()
def get(u):
    return urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'generic-client'}),timeout=120).read()
def save(job):
    f,p=job; p=os.path.join(out,p)
    if os.path.exists(p) and os.path.getsize(p)==f['size']: return
    os.makedirs(os.path.dirname(p),exist_ok=True); b=get(f['url'])
    assert hashlib.md5(b).hexdigest()==f['md5'],p
    open(p,'wb').write(b)
def files(a): return a,json.loads(get('https://api.polyhaven.com/files/'+a))
jobs=[]
with ThreadPoolExecutor(8) as ex:
    for a,j in ex.map(files,TEX):
        for k,n in (('Diffuse','diff'),('nor_gl','nor'),('Rough','rough')):
            jobs.append((j[k]['2k']['jpg'],f'tex/{a}_{n}.jpg'))
    for a,j in ex.map(files,MOD):
        b=j['blend']['1k']['blend']; jobs.append((b,f'mod/{a}/{a}.blend'))
        for rel,f in b.get('include',{}).items(): jobs.append((f,f'mod/{a}/{rel}'))
    j=files('kloofendal_48d_partly_cloudy_puresky')[1]; jobs.append((j['hdri']['4k']['hdr'],'sky.hdr'))
    list(ex.map(save,jobs))
print(len(jobs),'files',sum(j[0]['size'] for j in jobs)//2**20,'MB')
