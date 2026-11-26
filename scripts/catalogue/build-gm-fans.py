"""Reproducible catalogue assembly. Reads the supplied PDF + reviewed profiles.
No inference API, generated product geometry, invented SKUs or automatic publication.
Raw OCR is an intermediate; reviewed prices/overrides are stored separately.
"""
from pathlib import Path
from collections import defaultdict
import argparse,csv,json,re,fitz
ROOT=Path(__file__).resolve().parents[2]
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--pdf',type=Path,required=True,help='Original supplied 118-page August 2026 PDF')
parser.add_argument('--ocr-dir',type=Path,required=True,help='Reviewed Tesseract TSVs and technical-rows.txt')
args=parser.parse_args();SCRATCH=args.ocr_dir;PDF=args.pdf
pdf=fitz.open(PDF)
assets=ROOT/'public/assets/gm-fans';assets.mkdir(parents=True,exist_ok=True)
profiles=[]
for line in (ROOT/'data/gm-fans-2026/profiles.txt').read_text().splitlines():
 name,page,region,cat,tech,hook,features=line.split('|');profiles.append(dict(model=name,page=int(page),region=region,category=cat,technical=tech,hook=hook,features=features.split(';')))
PARTS=[('signature',1,17,'Signature fans & air care'),('ceiling',18,44,'Ceiling fans'),('ventilation',45,59,'Ventilation & exhaust'),('pedestal-wall-table',60,80,'Pedestal, wall & table fans'),('personal-industrial',81,87,'Personal & industrial fans'),('appliances',88,103,'Irons & water heaters'),('reference',104,118,'Specifications & previews')]
def slug(s):return re.sub(r'[^a-z0-9]+','-',s.lower()).strip('-')
def region_box(region):
 x0,x1=(0,1267)if region=='B'else((0,633.5)if region[0]=='L'else(633.5,1267))
 y0,y1=(0,875.9)if len(region)==1 else((0,438)if region[1]=='T'else(438,875.9))
 return(x0,y0,x1,y1)
def words_for(p):
 box=region_box(p['region']);rows=list(csv.DictReader((SCRATCH/f"page-{p['page']:03d}.tsv").open(),delimiter='\t',quoting=csv.QUOTE_NONE))
 return [r for r in rows if r['text'].strip() and box[0]<= (int(r['left'])+int(r['width'])/2)/2 <box[2] and box[1]<=(int(r['top'])+int(r['height'])/2)/2<box[3]]
def lines_for(p):
 lines={}
 for r in words_for(p):lines.setdefault((r['block_num'],r['par_num'],r['line_num']),[]).append(r)
 return [' '.join(r['text']for r in sorted(line,key=lambda r:int(r['left'])))for line in lines.values()]
def mrps(p):
 result=[]
 for line in lines_for(p):
  for m in re.finditer(r'(?:MRP|MAP|MIRP|MIP)[\s.:]*[^\d\n]{0,6}([\d,]{3,8})',line,re.I):
   n=int(m[1].replace(',',''))
   if 500<=n<=100000:result.append(n)
 return sorted(set(result))
def get_image(p):
 page=pdf[p['page']-1];box=fitz.Rect(region_box(p['region']));choices=[]
 for im in page.get_image_info(xrefs=True):
  if min(im['width'],im['height'])<60 or max(im['width'],im['height'])<200 or not im['xref']:continue
  b=fitz.Rect(im['bbox']);centre=fitz.Point((b.x0+b.x1)/2,(b.y0+b.y1)/2)
  if not box.contains(centre):continue
  area=im['width']*im['height'];choices.append((area,im))
 if not choices:raise ValueError('No native photograph: '+p['model']+' '+str(p['page']))
 _,im=max(choices,key=lambda x:x[0]);xref=im['xref'];pix=fitz.Pixmap(pdf,xref);smask=next((x[1]for x in page.get_images(full=True)if x[0]==xref),0)
 if smask:pix=fitz.Pixmap(pix,fitz.Pixmap(pdf,smask))
 if pix.colorspace and pix.colorspace.n not in [1,3]:pix=fitz.Pixmap(fitz.csRGB,pix)
 file=assets/(p['slug']+'.png');pix.save(file)
 return dict(path='/assets/gm-fans/'+file.name,width=pix.width,height=pix.height,xref=xref,source='Supplied PDF native image',page=p['page'])
# Read the technical appendix by row and column, preserving category boundaries.
techs=defaultdict(list);section=''
for line in (SCRATCH/'technical-rows.txt').read_text().splitlines():
 if line in ['CEILING','VENT','PORTABLE']:section=line;continue
 vals=line.split(' | ')
 if len(vals)!=5:continue
 name=re.sub(r'^\d+\s+','',vals[0]);name=re.sub(r"^[‘']",'',name).strip();sweep=re.sub(r'[^0-9]','',vals[1]);power=vals[2].strip().strip(',');speed=vals[3].strip();air=vals[4].strip()
 if name in ['WALL FANS,','TABLE FANS','PERSONAL FANS','INDUSTRIAL FANS']:section=name.split()[0];continue
 if not sweep:continue
 category={'CEILING':'Ceiling fans','VENT':'Ventilation fans','PORTABLE':'Pedestal fans','WALL':'Wall fans','TABLE':'Table fans','PERSONAL':'Personal fans','INDUSTRIAL':'Industrial fans'}[section]
 techs[(category,name.lower())].append(dict(sweep=sweep,power=power,speed=speed,air=air))
def specs_for(p):
 records=[]
 key=p['technical'];size=''
 if '@'in key:key,size=key.split('@')
 for alias in key.split(',')if key else []:
  records+=techs.get((p['category'],alias.lower()),[])
 if size:records=[r for r in records if r['sweep']==size]
 specs={'Brand':'GM Modular','Model':p['model'],'Category':p['category'],'Price reference':'Manufacturer catalogue · August 2026','Catalogue page':str(p['page'])}
 if records:
  specs['Sweep / size']=' / '.join(dict.fromkeys(r['sweep']+' mm'for r in records))
  if all(r['power'].isdigit()for r in records):specs['Power (technical appendix)']=' / '.join(dict.fromkeys(r['power']+' W'for r in records))
  if all(r['speed'].isdigit()for r in records):specs['Speed (technical appendix)']=' / '.join(dict.fromkeys(r['speed']+' RPM'for r in records))
  # Air delivery is deliberately not inferred from a table with inconsistent unit headings.
  # The exact model's printed product page remains linked for confirmation.
 if any('BLDC' in f for f in p['features']):specs['Motor']='BLDC'
 return specs
for i,p in enumerate(profiles):
 p['slug']='gm-'+slug(p['model'])+'-'+slug(p['category']);p['id']=20000+i
 if p['model']=='Cosmos':p['id']=0;p['slug']='gm-cosmos-ceiling-fan-copper'
 if p['model']=='Aero 360':p['id']=1;p['slug']='gm-aero-360-ceiling-fan-gunmetal'
 p['imageAsset']=get_image(p);p['mrpCandidates']=mrps(p);p['specs']=specs_for(p)
(ROOT/'data/gm-fans-2026/assembly.json').write_text(json.dumps(profiles,indent=2,ensure_ascii=False)+'\n')
for p in profiles:print(p['model']+' | '+p['category']+' | p'+str(p['page'])+' '+p['region']+' | MRP '+str(p['mrpCandidates'])+' | '+str(p['imageAsset']['width'])+'x'+str(p['imageAsset']['height']))
