"""World Bank economy numbers -> nations.json; CIA World Factbook (last edition, Feb 2026, public domain) -> econ.json"""
import json,glob,re,html,os
S='/tmp/cz/site/data/';EASY={'Russian Federation':'Russia','Dem. Rep. Korea':'North Korea','Republic of Korea':'South Korea','Lao PDR':'Laos'}
app=open('/tmp/cz/src/app.js').read();m=re.search(r'EASY = (\{.*?\})',app);print(m[1][:600])
E=dict(re.findall(r"""['"]?([^'":,{}]+?)['"]?\s*:\s*['"]([^'"]+)['"]""",m[1]))
C=[E.get(c['name'],c['name']) for c in json.load(open(S+'countries.json'))];CS=set(C)
nat=json.load(open('/tmp/fb/nations.before.json'))
src=open('/mnt/project-files/world-map/tools/nations.py').read();W=eval(re.search(r'^W=(\{.*\})',src,re.M)[1])
fix=lambda n:E.get(W.get(n,n),W.get(n,n))
for k in ['gdp','boom','prices','exp','sells','imp','farm','industry','services','farmjobs','army','sent','read','gap','rents']:
    h={}
    for x in json.load(open(f'/tmp/fb/{dict(sent="home").get(k,k)}.json'))[1]:
        if x['value'] is not None:
            n=fix(x['country']['value']);n=n if n in CS else {'United States':'United States'}.get(n,n);h.setdefault(n,{})[int(x['date'])]=x['value']
    miss=[n for n in nat if n not in h];print(k,len(h),'no number:',len(miss))
    for n,s in h.items():
        if n not in CS and n!='World':continue
        y=max(s)
        if y<2014 or k in('gdp','boom','prices','exp','sells','imp') and y<2018:continue
        o=nat.setdefault(n,{});o[k]=[round(s[y]) if s[y]>1e5 else round(s[y],2),y]
        if k=='gdp':o['gdps']=[[q,round(s[q])] for q in sorted(s) if q%5==0 and q>=1970 or q==y]
# ---- Factbook
NM={'burma':'Myanmar','the bahamas':'Bahamas','cote d\'ivoire':"Côte d'Ivoire",'côte d\'ivoire':"Côte d'Ivoire",'macau':'Macao','holy see (vatican city)':'Vatican','faroe islands':'Faeroe Islands','curacao':'Curaçao','saint martin':'Saint-Martin','saint barthelemy':'Saint-Barthélemy','sao tome and principe':'São Tomé and Principe','falkland islands (islas malvinas)':'Falkland Islands / Malvinas','virgin islands':'United States Virgin Islands','wallis and futuna':'Wallis and Futuna Islands','west bank':'Palestine','gaza, gaza strip':None}
low={c.lower():c for c in C}
def clean(t):
    t=html.unescape(re.sub(r'<strong>note.*|<b>note.*','',t or '',flags=re.S|re.I));t=re.sub(r'<br\s*/?>|</p>','; ',t);t=re.sub(r'<.*?>','',t);t=re.sub(r'\s+',' ',t).strip(' ;');return re.sub(r'(; )+','; ',t)
yr=lambda t:(re.search(r'\((\d{4})[^)]*\)',t or '') or [None,None])[1]
noy=lambda t:re.sub(r'([A-Z][a-z]+), ((?:Democratic )?Republic of the|The)\b(?=[ ,]|$)',r'\2 \1',NOYEAR(t)).strip(' ;,')
NOYEAR=lambda t:re.sub(r'\s*\((\d{4})[^)]*\)','',t).strip(' ;,')
def lst(t): return [a.strip() for a in re.split(r'[,;](?![^(]*\))',noy(t)) if a.strip()]
def cut(t,n):
    if len(t)<=n:return t
    t=t[:n];i=max(t.rfind(', '),t.rfind('; '));return (t[:i] if i>n*.5 else t.rsplit(' ',1)[0])+' and more'
P={'s. korea':'South Korea','n. korea':'North Korea','nz':'New Zealand','trinidad and tobago':'Trinidad and Tobago','usa':'United States','us':'United States','uk':'United Kingdom','uae':'United Arab Emirates','drc':'Democratic Republic of the Congo','burma':'Myanmar','czechia':'Czech Republic','bahamas, the':'Bahamas','the bahamas':'Bahamas','the gambia':'The Gambia','gambia':'The Gambia','macau':'Macao','cote d\'ivoire':"Côte d'Ivoire",'republic of the congo':'Republic of the Congo','congo, republic of the':'Republic of the Congo','eswatini':'Kingdom of eSwatini','cabo verde':'Republic of Cabo Verde','hong kong':'Hong Kong','türkiye':'Turkey','turkey (turkiye)':'Turkey','west bank':'Palestine','curacao':'Curaçao','french polynesia':'French Polynesia','timor-leste':'Timor-Leste','sao tome and principe':'São Tomé and Principe'}
def cname(n):
    n=re.sub(r'\s*&\s*',' and ',n.strip()).lower().replace('st. ','saint ');v=P.get(n) or NM.get(n) or low.get(n);v=E.get(v,v);return v if v in CS else None
G=dict(oil='crude petroleum|refined petroleum|natural gas|coal|lignite|petroleum coke|electricity|hydrocarbons',gem='gold|diamonds|precious stones|jewelry|platinum|pearls|coin|precious metal ore|precious metal watches|base metal watches|watches|clocks',
 metal='copper ore|refined copper|raw copper|scrap copper|iron ore|zinc ore|lead ore|manganese ore|rare earth ores|tin ores|titanium ore|aluminum ore|aluminum|aluminum oxide|aluminum wire|scrap aluminum|nickel|nickel ore|cobalt|iron alloys|semi-finished iron|flat-rolled iron|iron bars|iron blocks|iron reductions|iron fasteners|scrap iron|steel|uranium and thorium ore|tungsten ore|antimony|minerals|metal piping|hardware|cement|dolomite|gravel and crushed stone|building stone|sand|phosphates|phosphates 62%|sulfur|abrasive powder|rare-earth metal compounds',
 cloth='garments|footwear|textiles|fabric|cotton fabric|cotton yarn|synthetic fibers|knotted carpets|trunks and cases|bedding|mattress materials|fake hair',
 tech='broadcasting equipment|integrated circuits|semiconductors|computers|telephones|video displays|video and card games|insulated wire|power equipment|gas turbines|steam turbines|machinery|machine parts|electric batteries|electric motors|electrical transformers|electrical control boards|electrical capacitors|heating machinery|washing and bottling machines|woodworking machines|small specialty machinery|stone processing machines|hydraulic engines|measuring instruments|photo lab equipment|connectors for audio and video|harvesting machinery|excavation machinery|construction vehicles',
 ride='cars|cars and vehicle parts|trucks|trailers|vehicle parts/accessories|parts for motor vehicles|ships|special use vessels|recreational boats|aircraft|aircraft parts|railway cargo containers|seats',
 med='packaged medicine|packaged medicines|unpackaged medicine|vaccines|medical cultures/vaccines|hormones|medical instruments|orthopedic appliances|orthopedic and medical appliances|dental products|fertilizers|plastics|plastic products|building plastics|ethylene polymers|industrial acids/oils/alcohols|nitrogen compounds|radioactive chemicals|phosphoric acid|carbonates|reaction and catalytic products|amine compounds|sulfur compounds|ammonia|scented mixtures|perfumes|soap|aqueous paints|rubber products|rubber tires|used rubber tires|alcohols',
 other='postage stamps/documents|paintings|artwork|furniture|prefabricated buildings|the whole range of industrial and agricultural goods and services')
SAY={'broadcasting equipment':'phones and broadcasting gear','crude petroleum':'crude oil','refined petroleum':'fuel from refined oil','garments':'clothes','packaged medicine':'medicine','packaged medicines':'medicine','unpackaged medicine':'bulk medicine','maize':'corn','ground nuts':'peanuts','groundnuts':'peanuts','integrated circuits':'computer chips','vehicle parts/accessories':'car parts','parts for motor vehicles':'car parts','insulated wire':'insulated wire','semi-finished iron':'raw steel','trunks and cases':'bags and cases','ships':'ships','coconuts/brazil nuts/cashews':'coconuts, Brazil nuts and cashews','raw sugar':'sugar','cars and vehicle parts':'cars and car parts'}
ORDER=['oil','gem','metal','food','cloth','tech','ride','med','other']
KIND={g:k for k,v in G.items() for g in v.split('|')}
O={};bad=set();seenkind={}
for f in sorted(glob.glob('/tmp/fb/x/*/*/*.json')):
    d=json.load(open(f));gv=d.get('Government',{});nm=gv.get('Country name',{})
    if not isinstance(nm,dict):continue
    a=[clean((nm.get(k)or{}).get('text','')).split(';')[0].strip() for k in('conventional short form','conventional long form')];n=next((E.get(v,v) for x in a if x and x!='none' for v in [NM.get(x.lower(),low.get(x.lower()))] if v),None)
    n={'kn':'North Korea','la':'Laos','ks':'South Korea','rs':'Russia','sh':'Saint Helena'}.get(f.split('/')[-1][:2]) or n
    if n not in CS:continue
    e=d.get('Economy',{});t=lambda s,k,sub=None:clean(((d.get(s,{}).get(k)or{}).get(sub) or {}).get('text','') if sub else (d.get(s,{}).get(k)or{}).get('text',''))
    o={}
    for k,q in(('sell','Exports - commodities'),('buy','Imports - commodities'),('grow','Agricultural products')):
        x=t('Economy',q)
        if x:o[k]=[SAY.get(q.lower(),q) for q in lst(x)];o['raw1']=lst(x)[0] if k=='sell' else o.get('raw1');o.setdefault('y',{})[k]=int(yr(x) or 0)
    for k,q in(('to','Exports - partners'),('from','Imports - partners')):
        x=t('Economy',q);r=[]
        for p,v in re.findall(r'([^,;%]+?)\s+(\d+(?:\.\d+)?)%',noy(x)):
            c=cname(p)
            if not c:bad.add(p.strip());continue
            r.append([c,float(v)])
        if r:o[k]=r;o.setdefault('y',{})[k]=int(yr(x) or 0)
    for k,s,q,l in(('make','Economy','Industries',220),('dig','Geography','Natural resources',200),('about','Economy','Economic overview',420),('eth','People and Society','Ethnic groups',240),('rel','People and Society','Religions',200),('gov','Government','Government type',90)):
        x=t(s,q)
        if x:o[k]=cut(noy(x) if k!='about' else x,l)
    x=clean((d.get('People and Society',{}).get('Languages',{}).get('Languages')or d.get('People and Society',{}).get('Languages')or{}).get('text',''))
    if x:o['lang']=cut(noy(x),200)
    x=clean((gv.get('Capital',{}).get('name')or{}).get('text',''));x and o.__setitem__('cap',re.split(r'[;(]',x)[0].strip())
    x=clean((e.get('Exchange rates',{}).get('Currency')or{}).get('text',''));x and o.__setitem__('money',re.sub(r'\s*per US dollar.*','',x).strip(' -'))
    x=e.get('Public debt') or {};x=next((v.get('text','') for k,v in x.items() if isinstance(v,dict) and v.get('text')),x.get('text','') if isinstance(x.get('text'),str) else '');q=re.search(r'([\d.]+)%',x)
    if q and int(yr(x) or 0)>=2014:o['debt']=[float(q[1]),int(yr(x))]
    if o.get('sell'):
        k=KIND.get(o['raw1'].lower(),'food');nat.setdefault(n,{})['kind']=[ORDER.index(k),o['y']['sell']];seenkind.setdefault(k,[]).append((o['sell'][0],n))
    o.pop('raw1',None)
    if 'debt' in o:
        v=o.pop('debt')
        if v[1]>=2019:nat.setdefault(n,{})['debt']=v
    if o:O[n]=o
json.dump(nat,open(S+'nations.json','w'),separators=(',',':'),ensure_ascii=False)
json.dump(O,open(S+'econ.json','w'),separators=(',',':'),ensure_ascii=False)
print(len(O),os.path.getsize(S+'econ.json'),os.path.getsize(S+'nations.json'));print('partners not matched',bad);print('no econ',[c for c in C if c not in O]);print({k:len(v) for k,v in seenkind.items()});print(sorted({a for a,_ in seenkind['food']}))
for n in('Egypt','United States','China'):print(n,O[n]);print({k:v for k,v in nat[n].items() if k in('gdp','boom','prices','exp','imp','farm','gdps')})
