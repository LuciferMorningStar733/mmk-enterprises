"""Build source-backed products and reference crops from the supplied GM PDF."""
import fitz,json,re,sys,shutil,collections
from pathlib import Path
from PIL import Image
PDF=Path(sys.argv[1]);ROWS=Path(sys.argv[2]);ROOT=Path(sys.argv[3]);doc=fitz.open(PDF)
rows=json.loads(ROWS.read_text());assets=ROOT/'public/assets/gmagic';assets.mkdir(parents=True,exist_ok=True)
for obsolete in assets.glob('*.webp'):obsolete.unlink()
source=ROOT/'public/catalogues';source.mkdir(exist_ok=True);shutil.copyfile(PDF,source/'gmagic-oct-2026.pdf')
for row in rows:
 compact=re.sub(r'\s+','',row['code'])
 row['code']=re.sub(r'^(GM|WR|AE)',r'\1 ',compact)
 row['hsn']=re.sub(r'\s+','',row['hsn'])
 row['section']=row['section'].replace(' | WHITE | WHITE',' | WHITE')
def category(row):
 d=row['description'].lower();s=row['section'].lower()
 if row['page'] in [10,11,12] or 'round plates' in s or 'round plate' in d or 'gang box' in d and not 'switch' in d:return 'Plates & boxes'
 if 'doorbell' in d or row['page'] in [21,22]:return 'Doorbells'
 if 'night lamp' in d or 'night lamps' in s or 'edge glow' in s:return 'Night lamps'
 if 'mosquito' in d or 'starter' in d or 'pvc' in d:return 'Electrical accessories'
 if 'dimmer' in d or 'regulator' in d:return 'Dimmers & regulators'
 if 'telephone' in d or 'computer jack' in d or 'antenna' in d or ('telephone' in s and 'jack' in d):return 'Data & TV'
 if 'socket combined' in d:return 'Sockets'
 if 'fuse' in d:return 'Electrical accessories'
 if 'holder' in d or 'ceiling rose' in d or 'ceiling rose' in s:return 'Lamp holders'
 if 'plug top' in d or 'round top' in d:return 'Plug tops'
 if 'extension cord' in d or 'parallel wire' in d:return 'Wires'
 if 'power strip' in d or 'spike guard' in d or 'flex box' in d or 'extension' in d:return 'Extension boards'
 if 'charger' in d or 'adaptor' in d or 'adapter' in d or 'multi-plug' in d:return 'Adapters'
 if 'socket' in d and not ('switch' in d and 'socket combined' not in d):return 'Sockets'
 if 'switch' in d or 'bell push' in d or 'indicator' in d:return 'Switches'
 return 'Electrical accessories'
def series(row):
 if row['page'] in [26,27]:return 'G-Home'
 if row['page'] in [29,30,31]:return 'G-Era'
 if row['page'] in [8,9,10,11,12]:return 'G-Met' if 'G-MET' in row['section'] else 'G-Wood' if 'G-WOOD' in row['section'] else 'G-Magic'
 if row['page']==16:return 'Cuba'
 return 'GM Essentials'
page_cache={}
def page_assets(pageNo):
 if pageNo in page_cache:return page_cache[pageNo]
 page=doc[pageNo-1];ws=page.get_text('words');labels=[]
 for w in ws:
  if not(w[0]<265 or w[0]>1100) or not 120<w[1]<850:continue
  compact=re.sub(r'\s+','',w[4]);code=None;box=fitz.Rect(w[:4])
  m=re.fullmatch(r'(GM|WR|AE)(\d{4})',compact)
  if m:code=m[1]+' '+m[2]
  elif compact in ['GM','WR','AE']:
   other=sorted([x for x in ws if abs(x[1]-w[1])<2 and w[2]-1<=x[0]<w[2]+42],key=lambda x:x[0]);digits=''
   for x in other:
    if re.fullmatch(r'\d+',x[4]):digits+=x[4];box|=fitz.Rect(x[:4])
    else:break
    if len(digits)>=4:break
   if len(digits)==4:code=compact+' '+digits
  if code:labels.append({'code':code,'rect':box,'cx':(box.x0+box.x1)/2})
 imgs=[]
 for b in page.get_text('dict')['blocks']:
  if b['type']==1:
   box=fitz.Rect(b['bbox']);cx=(box.x0+box.x1)/2
   if (cx<265 or cx>1100) and 115<box.y0<835 and box.width>18 and box.height>18 and box.width*box.height>500:imgs.append(box)
 page_cache[pageNo]=(labels,imgs);return labels,imgs
photo_log=[]
def photo(row,model):
 page=doc[row['page']-1];labels,imgs=page_assets(row['page']);matches=[x for x in labels if x['code']==row['code']]
 if not matches:
  # Source uses GM model labels for two AE extension-cord codes.
  number=re.search(r'\d+',row['code']).group();matches=[x for x in labels if x['code'].endswith(' '+number)]
 clip=None;method='label';chosen=None
 for lab in matches:
  candidates=[box for box in imgs if box.x0-12<=lab['cx']<=box.x1+12 and max(box.y0-lab['rect'].y1,lab['rect'].y0-box.y1,0)<85]
  if candidates:
   box=min(candidates,key=lambda b:max(b.y0-lab['rect'].y1,lab['rect'].y0-b.y1,0)+abs((b.y0+b.y1)/2-(lab['rect'].y0+lab['rect'].y1)/2)*.025+abs((b.x0+b.x1)/2-lab['cx'])*.02)
   # Some PDF photos are composited from overlapping raster layers.
   box=fitz.Rect(box)
   for layer in imgs:
    overlap=box&layer
    if not overlap.is_empty and overlap.get_area()>.55*min(box.get_area(),layer.get_area()):box|=layer
   # A raster strip may contain four distinct switches. Split it at the matching printed labels.
   peers=[x for x in labels if abs(x['rect'].y0-lab['rect'].y0)<4 and box.x0-8<x['cx']<box.x1+8]
   clip=fitz.Rect(box)
   for peer in peers:
    if peer['cx']<lab['cx']-5:clip.x0=max(clip.x0,(peer['cx']+lab['cx'])/2)
    elif peer['cx']>lab['cx']+5:clip.x1=min(clip.x1,(peer['cx']+lab['cx'])/2)
   if lab['rect'].y0>box.y0+box.height*.7:
    previous=[x for x in labels if clip.x0<x['cx']<clip.x1 and box.y0<x['rect'].y0<lab['rect'].y0-15]
    if previous:clip.y0=max(clip.y0,max(x['rect'].y1 for x in previous)+3)
    clip.y1=min(clip.y1,lab['rect'].y0-2)
   chosen=lab;break
 if clip is None and matches:
  lab=matches[0];chosen=lab;method='label-region'
  clip=fitz.Rect(max(1100 if lab['cx']>1100 else 108,lab['cx']-44),max(120,lab['rect'].y0-88),min(1250 if lab['cx']>1100 else 262,lab['cx']+44),lab['rect'].y0-2)
 if clip is None and row['page'] in [10,11,12]:
  # Plate photographs illustrate the named range, rather than every module/finish.
  side=[b for b in imgs if ((b.x0+b.x1)/2>1100)==bool(row['column']) and row['sectionStart']-15<(b.y0+b.y1)/2<row['sectionEnd']+10]
  if side:
   clip=min(side,key=lambda b:abs((b.y0+b.y1)/2-(row['sectionStart']+22)));method='range-reference'
 if clip is None:
  # Honest source excerpt for unillustrated or unlabelled items. Avoid assigning another product's photo.
  method='source-excerpt';shift=row['column']*452.5
  clip=fitz.Rect(265+shift,row['y']-4,642+shift,min(row['y']+66,837))
 if clip.width<8 or clip.height<8:
  method='label-region'
  lab=chosen or matches[0]
  clip=fitz.Rect(max(1100 if lab['cx']>1100 else 108,lab['cx']-40),max(120,lab['rect'].y0-65),min(1250 if lab['cx']>1100 else 262,lab['cx']+40),lab['rect'].y0-2)
 clip.x0-=1;clip.y0-=1;clip.x1+=1;clip.y1+=1
 pix=page.get_pixmap(matrix=fitz.Matrix(4,4),clip=clip,alpha=False)
 im=Image.frombytes('RGB',(pix.width,pix.height),pix.samples);im.thumbnail((700,700))
 path=assets/(model+'.webp');im.save(path,'WEBP',quality=90,method=6)
 photo_log.append(dict(model=model,code=row['code'],page=row['page'],method=method,clip=list(clip)))
 return '/assets/gmagic/'+model+'.webp',method
models=collections.OrderedDict()
for row in rows:models.setdefault(row['code'],[]).append(row)
products=[];used_ids=set()
for number,(code,items) in enumerate(models.items()):
 row=items[0];slug=code.lower().replace(' ','-');range_=series(row);cat=category(row)
 baseName=row['name'] or row['description']
 if row['page'] in [10,11,12]:
  baseName=row['section'].split(' | ')[0].title().replace('Plates','Plate')
  if 'G-Met' in range_ or 'G-Wood' in range_:baseName=row['name']
 elif row['page'] in [8,9,26,27,29,30,31]:
  header=row['section'].split(' | ')[0]
  if cat=='Switches':
   sub=next((x.title() for x in ['VEDA','VAYU','VYOMA','ERION','EVON','EVA','CERA','CIVIA','ECCO'] if x in row['section']),'')
   rating=re.search(r'\d+\s*(?:AX|A)\b',header)
   baseName=' '.join(x for x in [sub,rating[0] if rating else '',baseName] if x)
  baseName=range_+' '+baseName
 # Finishes are variants, not repeated product cards.
 if len(items)>1:baseName=re.sub(r'\s*-\s*(?:Grey|White|Blue|Green|Black|Ivory)$','',baseName,flags=re.I)
 name=baseName+' · '+code
 image,method=photo(row,slug)
 variants=[]
 for item in items:
  if item['page'] in [10,11,12] and 'COVER PLATES' in item['section']:
   label=re.split(r'\*Suitable',item['description'])[0].strip()
  else:
   finish=item['section'].split(' | ')[-1] if ' | ' in item['section'] and item['section'].split(' | ')[-1] in ['SNOW WHITE','GRAPHITE GREY','WHITE','IVORY'] else None
   color=re.search(r'\s-\s(White|Grey|Blue|Green|Black|Ivory)\b',item['description'],re.I)
   label=finish.title() if finish else color[1].title() if color else 'As listed'
   if len(items)>1 and label=='As listed':label=item['description'][:65]
  variants.append(dict(id=item['newCode'],label=(label+' · '+item['newCode'])[:100],price=item['price'] or 0,sku=item['newCode'],description=item['description']))
 firstPrice=items[0]['price'];pending=any(i['price'] is None for i in items)
 specs={'Product code':code,'Collection':range_,'Catalogue section':row['section'].split(' | ')[0].title(),'HSN':row['hsn'],'Price reference':'Manufacturer MRP · October 2026','Catalogue page':str(row['page'])}
 if re.fullmatch(r'\d+/\d+',row['pack']):specs['Std. / master pack']=row['pack']
 description=(row['description'] if row['page'] not in [10,11,12] else 'GM '+baseName+'. Choose the catalogue finish below.')
 if len(items)>1:description+=' Select the exact listed finish or configuration. Refer to the source catalogue for the selected code.'
 product=dict(id=1000+number,name=name,brand='GM Modular',category=cat,slug=slug,price=firstPrice or 0,priceType='catalogue-mrp',pricePending=pending,stock=20,stockConfirmed=False,approvedForSale=False,archived=False,image=image,images=[image],variants=variants,specs=specs,description=description,range=range_,catalogueCode=code,sourcePdf='/catalogues/gmagic-oct-2026.pdf',sourcePage=row['page'],sourceNote='Imported from the supplied GM October 2026 price list, PDF page '+str(row['page'])+'. Listed MRP is not a confirmed MMK selling price; stock is unconfirmed.',imageNote=('Catalogue range reference; confirm exact layout and finish in source PDF.' if method=='range-reference' else 'Catalogue reference image; selected finish may differ.') if method!='source-excerpt' else 'Catalogue excerpt. A separate product photograph was not available.',url='')
 if pending:product['sourceNote']+=' The printed MRP is ambiguous; request the correct price before ordering.'
 products.append(product)
existing=json.loads((ROOT/'catalogue.json').read_text());existing=[p for p in existing if not p.get('sourcePdf')]
(ROOT/'catalogue.json').write_text(json.dumps(existing+products,indent=2,ensure_ascii=False)+'\n')
(ROOT/'data').mkdir(exist_ok=True)
(ROOT/'data/gmagic-source-rows.json').write_text(json.dumps(rows,indent=2,ensure_ascii=False)+'\n')
(ROOT/'data/gmagic-import-report.json').write_text(json.dumps({'skuCount':len(rows),'productCount':len(products),'categories':dict(collections.Counter(p['category'] for p in products)),'photoMethods':dict(collections.Counter(p['method'] for p in photo_log)),'ambiguousMrp':[r['newCode'] for r in rows if r['price'] is None],'photos':photo_log},indent=2)+'\n')
print(len(products),'models;',len(rows),'SKUs;',len(existing+products),'total products')
print(collections.Counter(p['category'] for p in products));print(collections.Counter(p['method'] for p in photo_log))
