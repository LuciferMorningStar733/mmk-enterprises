"""Import the user-supplied October 2026 GM price list, preserving row/page evidence."""
import fitz,json,re,sys
from pathlib import Path
PDF=Path(sys.argv[1]);OUT=Path(sys.argv[2]);OUT.mkdir(parents=True,exist_ok=True)
doc=fitz.open(PDF);rows=[];issues=[]
PAGES=[8,9,10,11,12,14,16,17,19,20,21,22,24,26,27,29,30,31]
def text_words(words):
 lines=[]
 for w in sorted(words,key=lambda w:(round(w[1]/3),w[0])):
  if not lines or abs(w[1]-lines[-1][0])>3:lines.append([w[1],[]])
  lines[-1][1].append(w)
 return ' '.join(' '.join(w[4] for w in sorted(line[1],key=lambda x:x[0])) for line in lines).strip()
def clean(s):return re.sub(r'\s+',' ',s).replace('ﬁ','fi').replace('ﬂ','fl').strip(' *')
for pageNo in PAGES:
 page=doc[pageNo-1];words=page.get_text('words');spans=[s for b in page.get_text('dict')['blocks'] for l in b.get('lines',[]) for s in l['spans']]
 for col in [0,1]:
  shift=col*452.5
  heads=[]
  for span in spans:
   x0,y0,x1,y1=span['bbox'];color=span['color']
   if span['text'].strip()=='NEW':continue
   if (240+shift<x0<650+shift and 125<y0<835 and min((color>>16)&255,(color>>8)&255,color&255)>235):
    if heads and abs(heads[-1]['y']-y0)<3:heads[-1]['text']+=' | '+clean(span['text'])
    else:heads.append({'y':y0,'text':clean(span['text'])})
  # Merge independently ordered header spans by baseline.
  merged=[]
  for h in sorted(heads,key=lambda h:h['y']):
   if merged and abs(merged[-1]['y']-h['y'])<3:merged[-1]['text']+=' | '+h['text']
   else:merged.append(h.copy())
  heads=merged
  codes=sorted([w for w in words if 265+shift<w[0]<285+shift and 140<w[1]<835 and re.match(r'^\d{2}(?:GM|AE)[A-Z0-9]+$',w[4])],key=lambda w:w[1])
  unique=[]
  for w in codes:
   if not any(w[4]==u[4] and abs(w[1]-u[1])<2 for u in unique):unique.append(w)
  codes=unique
  for i,w in enumerate(codes):
   y=w[1];head=next((h for h in reversed(heads) if h['y']<y),'')
   if not head:issues.append([pageNo,w[4],'missing header']);head={'y':130,'text':''}
   ends=[835]+[x[1]-2 for x in codes[i+1:]]+[h['y']-2 for h in heads if h['y']>y+4]
   end=min(ends)
   mrpHead=next(x for x in words if x[4].startswith('MRP') and 550+shift<x[0]<610+shift and x[1]<135)
   priceLeft=mrpHead[0]-10
   priceRight=mrpHead[2]+8
   item=clean(text_words([x for x in words if 420+shift<=x[0]<priceLeft and y-2<=x[1]<end]))
   name=clean(text_words([x for x in words if 420+shift<=x[0]<priceLeft and abs(x[1]-y)<3]))
   prices=[x for x in words if priceLeft<=x[0]<priceRight and abs(x[1]-y)<3 and re.fullmatch(r'[0-9.,]+',x[4])]
   rawPrice=''.join(x[4] for x in sorted(prices,key=lambda x:x[0]))
   code=clean(text_words([x for x in words if 350+shift<=x[0]<395+shift and abs(x[1]-y)<3]))
   hsn=clean(text_words([x for x in words if 395+shift<=x[0]<420+shift and abs(x[1]-y)<3]))
   pack=clean(text_words([x for x in words if 605+shift<=x[0]<643+shift and abs(x[1]-y)<3]))
   if not prices or not item:issues.append([pageNo,w[4],'missing price or item',item]);continue
   price=float(rawPrice.replace(',','.')) if re.match(r'^\d+[.,]\d{2}$',rawPrice) else None
   if price is None:issues.append([pageNo,w[4],'ambiguous printed MRP',rawPrice])
   rows.append(dict(newCode=w[4],code=code,name=name,description=item,price=price,rawPrice=rawPrice,hsn=hsn,pack=pack,section=head['text'],page=pageNo,column=col,y=round(y,2),sectionStart=head['y'],sectionEnd=min([835]+[h['y'] for h in heads if h['y']>y+4])))
# A code printed twice at the same place is one SKU. Conflicting source rows are explicit issues.
bycode={}
for row in rows:
 prev=bycode.get(row['newCode'])
 if prev and (prev['price']!=row['price'] or prev['description']!=row['description']):issues.append([row['page'],row['newCode'],'conflicting repeated code'])
 elif not prev:bycode[row['newCode']]=row
rows=list(bycode.values())
(OUT/'rows.json').write_text(json.dumps(rows,indent=2,ensure_ascii=False))
(OUT/'issues.json').write_text(json.dumps(issues,indent=2))
print('Imported source rows',len(rows),'issues',len(issues))
for issue in issues:print(issue)
for row in rows:
 print(row['page'],row['code'],row['newCode'],row['price'],row['section'],'::',row['description'])
