import json,urllib.request,concurrent.futures as C,time
I={'gdp':'NY.GDP.MKTP.CD','boom':'NY.GDP.MKTP.KD.ZG','prices':'FP.CPI.TOTL.ZG','exp':'NE.EXP.GNFS.CD','sells':'NE.EXP.GNFS.ZS','imp':'NE.IMP.GNFS.CD','farm':'NV.AGR.TOTL.ZS','industry':'NV.IND.TOTL.ZS','services':'NV.SRV.TOTL.ZS','farmjobs':'SL.AGR.EMPL.ZS','army':'MS.MIL.XPND.GD.ZS','home':'BX.TRF.PWKR.DT.GD.ZS','read':'SE.ADT.LITR.ZS','gap':'SI.POV.GINI','rents':'NY.GDP.TOTL.RT.ZS'}
def g(k):
    u=f"https://api.worldbank.org/v2/country/all/indicator/{I[k]}?format=json&per_page=20000&date={'1960' if k=='gdp' else '2008'}:2026"
    for i in range(4):
        try:
            j=json.loads(urllib.request.urlopen(u,timeout=40).read());assert len(j)>1,j
            json.dump(j,open(f'/tmp/fb/{k}.json','w'));r=[x for x in j[1] if x['value'] is not None];return k,j[0]['pages'],len(r),max(x['date'] for x in r),j[1][0]['indicator']['value']
        except Exception as e: x=e;time.sleep(2)
    return k,repr(x)[:200]
with C.ThreadPoolExecutor(5) as e:
    for r in e.map(g,I):print(*r)
