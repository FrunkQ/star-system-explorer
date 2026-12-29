# Writes the ISS's historic parts and its assembly (track HC2): store-packs/spaceflight-parts/builds/parts.json and
# builds/iss.json. Run from the repo root: python3 -I scripts/spaceflight/build_iss_assembly.py. Sizes and dates are
# from the agencies' pages (named in each row's src), unverified until the paper search; edit here, not in the JSON.
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import forms
# (id, name, kind, L, D, year, src, ports{id:(share_along, dir)}, extra)
CBM=1.27; RUS=0.8
def can(id,name,kind,L,D,year,src,ports={},size=CBM,look=None,profile=None,sides=None,front=True,behind=True,why=None):
    R=D/2
    pts=[]
    if front: pts.append({"id":"front","place":"front","size_m":size,"lines":["air","people","power"],"at":[L,0,0],"facing":[1,0,0]})
    if behind: pts.append({"id":"behind","place":"behind","size_m":size,"lines":["air","people","power"],"at":[0,0,0],"facing":[-1,0,0]})
    dirs={"up":(0,0,1),"right":(0,1,0),"down":(0,0,-1),"left":(0,-1,0)}
    ids={"up":"port1","right":"port2","down":"port3","left":"port4"}
    def rat(a):
        pr=profile or [[0,1],[1,1]]
        for (a0,r0),(a1,r1) in zip(pr,pr[1:]):
            if a0<=a<=a1: return r0+(r1-r0)*((a-a0)/(a1-a0) if a1>a0 else 0)
        return 1
    for d,(a,sz) in ports.items():
        f=dirs[d]; rr=round(R*rat(a),4); pts.append({"id":ids[d],"place":"port","size_m":sz,"lines":["air","people","power"],"at":[round(a*L,3),f[1]*rr,f[2]*rr],"facing":list(f)})
    shape={"hint":"lathe","length_m":L,"radius_m":R}
    if profile: shape["profile"]=profile
    if look: shape["look"]=look
    if sides: shape["sides"]=sides
    p={"id":id,"name":name,"kind":kind,"alone":False,"figures":{},"points":pts,"shape":shape,
       "scale":{"law":"fixed","stretch":False,"widen":False,"src":"real hardware comes in the size it flew"},
       "year":year,"year_src":"first flight","credit":src,"check":"unverified","size_src":why or "length and diameter as the agency gives them"}
    return p
def truss(id,name,L,w,year,src,ports={}):
    p=can(id,name,"truss",L,w,year,src,ports,size=w)
    p["shape"]["hint"]="truss"
    for c in p["points"]: c["lines"]=["power"]
    return p
def wing(id,name,kind,L,span,year,src,why):
    return {"id":id,"name":name,"kind":kind,"alone":False,"figures":{"area_m2":{"v":round(L*span,2),"unit":"m2","src":"geometry","mark":"derived","why":"length times span, one face"}},
     "points":[{"id":"root","place":"hull","size_m":0.8,"lines":["power"],"at":[L/2,0,0],"facing":[0,-1,0]}],
     "shape":{"hint":"panel","length_m":L,"radius_m":0.05,"span_m":span},"scale":{"law":"fixed","stretch":False,"widen":False,"src":"real hardware comes in the size it flew"},
     "year":year,"year_src":"first flight","credit":src,"check":"unverified","size_src":why}
def arm(id,name,L,D,year,src,elbow=False,why=None):
    """A robot arm boom: power and data only (no docking port), a base end and, on Canadarm2's first boom, an elbow
    that turns the second boom off at a right angle."""
    pts=[{"id":"base","place":"behind","size_m":D,"lines":["power"],"at":[0,0,0],"facing":[-1,0,0]}]
    if elbow: pts.append({"id":"elbow","place":"port","size_m":D,"lines":["power"],"at":[L,0,0],"facing":[0,0,1]})
    return {"id":id,"name":name,"kind":"truss","alone":False,"figures":{},"points":pts,
     "shape":{"hint":"lathe","length_m":L,"radius_m":D/2,"shape_src":why or "the arm's length and boom size"},
     "scale":{"law":"fixed","stretch":False,"widen":False,"src":"real hardware comes in the size it flew"},
     "year":year,"year_src":"first flight","credit":src,"check":"unverified"}
N="nasa-iss-ref"; R_="roscosmos-iss"; E="esa-iss"; J="jaxa-iss"
parts=[
 can("iss-zarya","Zarya (FGB)","habitat",12.6,4.1,1998,N,{"down":(0.85,RUS)},size=RUS,sides=None),
 can("iss-pma","pressurized mating adapter","node",1.86,1.9,1998,N,size=RUS,profile=[[0,1],[1,0.8]],look="port"),
 can("iss-unity","Unity (Node 1)","habitat",5.47,4.57,1998,N,{"up":(0.5,CBM),"right":(0.5,CBM),"down":(0.5,CBM),"left":(0.5,CBM)}),
 can("iss-zvezda","Zvezda service module","habitat",13.1,4.15,2000,R_,{"up":(0.93,RUS),"down":(0.93,RUS)},size=RUS,profile=[[0,0.5],[0.1,0.5],[0.13,1],[0.5,1],[0.53,0.7],[0.84,0.7],[0.86,0.62],[1,0.62]],why="13.1 m long, 4.15 m across at its widest; the working compartment's steps estimated from photographs"),
 truss("iss-z1","Z1 truss",4.9,4.2,2000,N),
 truss("iss-p6","P6 truss with arrays",13.7,4.6,2000,N),
 can("iss-destiny","Destiny laboratory","habitat",8.53,4.27,2001,N,{"up":(0.5,CBM)}),
 can("iss-quest","Quest airlock","habitat",5.5,4.0,2001,N,profile=[[0,1],[0.55,1],[0.6,0.6],[1,0.6]],front=False,why="5.5 m long, 4 m across the equipment lock; the crew lock's narrower can estimated; its outer hatch is for spacewalks, not a docking port"),
 can("iss-pirs","Pirs docking compartment","habitat",4.91,2.55,2001,R_,size=RUS),
 truss("iss-s0","S0 truss",13.4,4.6,2002,N,{"up":(0.5,1.0)}),
 truss("iss-s1","S1 truss",13.7,4.6,2002,N),
 truss("iss-p1","P1 truss",13.7,4.6,2002,N),
 truss("iss-p34","P3/P4 truss",13.7,4.6,2006,N),
 truss("iss-p5","P5 spacer",3.4,4.6,2006,N),
 truss("iss-s34","S3/S4 truss",13.7,4.6,2007,N),
 truss("iss-s5","S5 spacer",3.4,4.6,2007,N),
 truss("iss-s6","S6 truss",13.7,4.6,2009,N),
 can("iss-harmony","Harmony (Node 2)","habitat",7.2,4.4,2007,N,{"up":(0.5,CBM),"right":(0.5,CBM),"down":(0.5,CBM),"left":(0.5,CBM)}),
 can("iss-columbus","Columbus laboratory","habitat",6.9,4.5,2008,E,front=False),
 can("iss-elm-ps","Kibo logistics module (ELM-PS)","habitat",4.2,4.4,2008,J,front=False),
 can("iss-jem-pm","Kibo pressurized module","habitat",11.2,4.4,2008,J,{"up":(0.2,CBM)}),
 can("iss-jef","Kibo exposed facility","pod",5.0,4.0,2009,J,front=False),
 can("iss-poisk","Poisk (MRM-2)","habitat",4.04,2.55,2009,R_,size=RUS),
 can("iss-tranquility","Tranquility (Node 3)","habitat",6.7,4.48,2010,N,{"right":(0.5,CBM),"down":(0.5,CBM),"left":(0.5,CBM)}),
 can("iss-cupola","Cupola","habitat",1.5,2.95,2010,E,profile=[[0,1],[0.6,1],[1,0.55]],sides=7,front=False,why="1.5 m high and 2.95 m across; seven windows, so seven sides"),
 can("iss-rassvet","Rassvet (MRM-1)","habitat",6.0,2.35,2010,R_,size=RUS),
 can("iss-leonardo","Leonardo (PMM)","habitat",6.4,4.57,2011,N,front=False),
 can("iss-beam","BEAM expandable module","habitat",4.0,3.2,2016,N,profile=[[0,0.7],[0.15,1],[0.85,1],[1,0.7]],front=False,why="4.0 m long and 3.2 m across expanded (2.16 m by 2.36 m packed)"),
 can("iss-ida","international docking adapter","node",1.1,2.4,2016,N,size=RUS,look="port"),
 can("iss-bishop","Bishop airlock","habitat",2.0,2.1,2020,N,profile=[[0,1],[0.6,1],[1,0.5]],front=False,why="about 2 m long and 2.1 m across; read from photographs"),
 can("iss-nauka","Nauka (MLM)","habitat",13.12,4.25,2021,R_,size=RUS,profile=[[0,0.55],[0.08,0.55],[0.12,1],[1,1]]),
 can("iss-prichal","Prichal node","node",4.91,3.3,2021,R_,{"up":(0.5,RUS),"right":(0.5,RUS),"down":(0.5,RUS),"left":(0.5,RUS)},size=RUS,why="a ball node with six ports: one on Nauka, five free; drawn as a short can"),
 arm("iss-canadarm2-boom","Canadarm2 boom",7.6,0.35,2001,"csa-canadarm2",elbow=True,why="Canadarm2 is 17.6 m long end to end: two 7.6 m booms 35 cm across, an elbow and two wrists; drawn as the two booms"),
 arm("iss-era","European Robotic Arm (stowed)",11.3,0.25,2021,E,why="11.3 m long, drawn folded along Nauka as it is stowed"),
 arm("iss-jemrms","Kibo robotic arm (stowed)",9.9,0.35,2008,J,why="the main arm, 9.9 m long, drawn stowed along the pressurized module"),
 {"id":"iss-dextre","name":"Dextre","kind":"truss","alone":False,"figures":{},"points":[],
  "shape":{"hint":"box","length_m":3.5,"radius_m":0.45,"span_m":2.4,"shape_src":"estimated: Dextre's 3.5 m body and shoulders about 2.4 m across, its two 3.35 m arms folded"},
  "scale":{"law":"fixed","stretch":False,"widen":False,"src":"real hardware comes in the size it flew"},"year":2008,"year_src":"first flight","credit":"csa-dextre","check":"unverified"},
 wing("iss-saw","ISS solar array wing","solar",11.6,34.0,2000,N,"each wing 34 m long and 11.6 m wide (two blankets either side of a mast)"),
 wing("iss-radiator","ISS heat rejection radiator","radiator",10.2,23.3,2002,"nasa-iss-atcs","three radiators side by side, each 23.3 m by 3.4 m deployed"),
 wing("iss-zarya-wing","Zarya solar array","solar",3.35,10.67,1998,R_,"10.67 m by 3.35 m each"),
 wing("iss-zvezda-wing","Zvezda solar array","solar",3.35,14.0,2000,R_,"29.7 m tip to tip across both wings"),
]
# The ISS's elements, placements and dates.
def el(key,part,placements,until=None,src=N,mark="recorded",why=None):
    e={"key":key,"part":part,"placements":placements,"src":src,"mark":mark}
    if until: e["until"]=until
    if why: e["why"]=why
    return e
P=lambda frm,**k: dict({"from":frm},**k)
els=[
 el("zarya","iss-zarya",[P("1998-11-20")],why="launched on a Proton from Baikonur"),
 el("zarya-wing-l","iss-zarya-wing",[P("1998-11-20",on="zarya",place="hull",along=0.3,clock_deg=270)],src=R_),
 el("zarya-wing-r","iss-zarya-wing",[P("1998-11-20",on="zarya",place="hull",along=0.3,clock_deg=90)],src=R_),
 el("pma1","iss-pma",[P("1998-12-06",on="zarya",place="front")],why="came up on Unity (STS-88) and joins it to Zarya"),
 el("unity","iss-unity",[P("1998-12-06",on="pma1",place="front")],why="STS-88; mated to Zarya on 6 Dec 1998"),
 el("pma2","iss-pma",[P("1998-12-06",on="unity",place="front"),P("2001-02-10",on="destiny",place="front"),P("2007-11-12",on="harmony",place="front")],why="moved to Destiny's front with STS-98, then to Harmony's front during STS-120"),
 el("zvezda","iss-zvezda",[P("2000-07-26",on="zarya",place="behind")],src=R_,why="launched 12 Jul 2000, docked to Zarya's aft port on 26 Jul"),
 el("zvezda-wing-l","iss-zvezda-wing",[P("2000-07-26",on="zvezda",place="hull",along=0.3,clock_deg=270)],src=R_),
 el("zvezda-wing-r","iss-zvezda-wing",[P("2000-07-26",on="zvezda",place="hull",along=0.3,clock_deg=90)],src=R_),
 el("z1","iss-z1",[P("2000-10-14",on="unity",place="port",point="port1")],why="STS-92"),
 el("pma3","iss-pma",[P("2000-10-15",on="unity",place="port",point="port3"),P("2010-02-16",on="tranquility",place="front"),P("2017-03-26",on="harmony",place="port",point="port1")],why="STS-92 on Unity's nadir; moved to Tranquility's outboard end after STS-130, then to Harmony's zenith in 2017",mark="estimated"),
 el("p6","iss-p6",[P("2000-12-03",on="z1",place="front"),P("2007-11-03",on="p5",place="behind")],why="STS-97 on top of Z1; moved to the end of P5 during STS-120"),
 el("p6-wing-a","iss-saw",[P("2000-12-03",on="p6",place="hull",along=0.7,clock_deg=90),P("2007-11-03",on="p6",place="hull",along=0.3,clock_deg=90)]),
 el("p6-wing-b","iss-saw",[P("2000-12-03",on="p6",place="hull",along=0.7,clock_deg=270),P("2007-11-03",on="p6",place="hull",along=0.3,clock_deg=270)]),
 el("destiny","iss-destiny",[P("2001-02-10",on="unity",place="front")],why="STS-98"),
 el("quest","iss-quest",[P("2001-07-15",on="unity",place="port",point="port2")],why="STS-104"),
 el("pirs","iss-pirs",[P("2001-09-16",on="zvezda",place="port",point="port3")],until="2021-07-26",src=R_,why="undocked and burned up to make room for Nauka"),
 el("s0","iss-s0",[P("2002-04-11",on="destiny",place="port",point="port1",across=True)],why="STS-110"),
 el("arm-a","iss-canadarm2-boom",[P("2001-04-22",on="destiny",place="hull",along=0.5,clock_deg=270),P("2002-06-10",on="s0",place="port",point="port1")],src="csa-canadarm2",mark="estimated",why="STS-100 left it on Destiny's grapple fixture; from STS-111 it rode the Mobile Base System on the truss. Drawn as one pose, bent over the truss"),
 el("arm-b","iss-canadarm2-boom",[P("2001-04-22",on="arm-a",place="port",point="elbow")],src="csa-canadarm2",mark="estimated"),
 el("s1","iss-s1",[P("2002-10-10",on="s0",place="front")],why="STS-112"),
 el("s1-rad","iss-radiator",[P("2002-10-10",on="s1",place="hull",along=0.5,clock_deg=180)],src="nasa-iss-atcs",mark="estimated",why="deployed later; drawn deployed, pointing down"),
 el("p1","iss-p1",[P("2002-11-26",on="s0",place="behind")],why="STS-113"),
 el("p1-rad","iss-radiator",[P("2002-11-26",on="p1",place="hull",along=0.5,clock_deg=180)],src="nasa-iss-atcs",mark="estimated",why="deployed later; drawn deployed, pointing down"),
 el("p34","iss-p34",[P("2006-09-12",on="p1",place="behind")],why="STS-115"),
 el("p4-wing-a","iss-saw",[P("2006-09-12",on="p34",place="hull",along=0.3,clock_deg=90)]),
 el("p4-wing-b","iss-saw",[P("2006-09-12",on="p34",place="hull",along=0.3,clock_deg=270)]),
 el("p5","iss-p5",[P("2006-12-12",on="p34",place="behind")],why="STS-116"),
 el("s34","iss-s34",[P("2007-06-11",on="s1",place="front")],why="STS-117"),
 el("s4-wing-a","iss-saw",[P("2007-06-11",on="s34",place="hull",along=0.7,clock_deg=90)]),
 el("s4-wing-b","iss-saw",[P("2007-06-11",on="s34",place="hull",along=0.7,clock_deg=270)]),
 el("s5","iss-s5",[P("2007-08-11",on="s34",place="front")],why="STS-118"),
 el("harmony","iss-harmony",[P("2007-10-26",on="unity",place="port",point="port4"),P("2007-11-14",on="destiny",place="front")],why="STS-120 on Unity's port side; moved to Destiny's front on 14 Nov 2007"),
 el("columbus","iss-columbus",[P("2008-02-11",on="harmony",place="port",point="port2")],src=E,why="STS-122"),
 el("elm-ps","iss-elm-ps",[P("2008-03-14",on="harmony",place="port",point="port1"),P("2008-06-06",on="jem-pm",place="port",point="port1")],src=J,why="STS-123 on Harmony's zenith; moved onto the pressurized module after STS-124"),
 el("jem-pm","iss-jem-pm",[P("2008-06-03",on="harmony",place="port",point="port4")],src=J,why="STS-124"),
 el("jemrms","iss-jemrms",[P("2008-06-03",on="jem-pm",place="hull",along=0.7,clock_deg=0)],src=J,mark="estimated",why="came up with the pressurized module, drawn stowed on top of it"),
 el("dextre","iss-dextre",[P("2008-03-18",on="destiny",place="hull",along=0.6,clock_deg=90)],src="csa-dextre",mark="estimated",why="STS-123; parked on Destiny's grapple fixture between jobs (it moves about)"),
 el("s6","iss-s6",[P("2009-03-19",on="s5",place="front")],why="STS-119"),
 el("s6-wing-a","iss-saw",[P("2009-03-19",on="s6",place="hull",along=0.7,clock_deg=90)]),
 el("s6-wing-b","iss-saw",[P("2009-03-19",on="s6",place="hull",along=0.7,clock_deg=270)]),
 el("jef","iss-jef",[P("2009-07-18",on="jem-pm",place="front")],src=J,why="STS-127"),
 el("poisk","iss-poisk",[P("2009-11-12",on="zvezda",place="port",point="port1")],src=R_),
 el("tranquility","iss-tranquility",[P("2010-02-12",on="unity",place="port",point="port4")],why="STS-130"),
 el("cupola","iss-cupola",[P("2010-02-12",on="tranquility",place="front"),P("2010-02-15",on="tranquility",place="port",point="port3")],src=E,why="came up on Tranquility's end and moved to its nadir three days later"),
 el("rassvet","iss-rassvet",[P("2010-05-18",on="zarya",place="port",point="port3")],src=R_,why="STS-132"),
 el("leonardo","iss-leonardo",[P("2011-03-01",on="unity",place="port",point="port3"),P("2015-05-27",on="tranquility",place="port",point="port2")],why="STS-133 on Unity's nadir; moved to Tranquility's forward port in 2015"),
 el("beam","iss-beam",[P("2016-04-16",on="tranquility",place="port",point="port4")],why="CRS-8; expanded on 28 May 2016"),
 el("ida2","iss-ida",[P("2016-08-19",on="pma2",place="front")],why="CRS-9, on PMA-2"),
 el("ida3","iss-ida",[P("2019-08-21",on="pma3",place="front")],why="CRS-18, on PMA-3"),
 el("bishop","iss-bishop",[P("2020-12-21",on="tranquility",place="front")],why="CRS-21",mark="estimated"),
 el("nauka","iss-nauka",[P("2021-07-29",on="zvezda",place="port",point="port3")],src=R_),
 el("era","iss-era",[P("2021-07-29",on="nauka",place="hull",along=0.55,clock_deg=90)],src=E,mark="estimated",why="came up on Nauka, stowed along it"),
 el("prichal","iss-prichal",[P("2021-11-26",on="nauka",place="front")],src=R_),
]
sources={N:"NASA, International Space Station reference guide and assembly pages, https://www.nasa.gov/international-space-station/ (unverified until the 1 Dec paper search)",
 R_:"Roscosmos and NASA mission pages for the Russian segment (unverified)",E:"ESA, https://www.esa.int/Science_Exploration/Human_and_Robotic_Exploration/International_Space_Station (unverified)",
 J:"JAXA, https://iss.jaxa.jp/en/kibo/ (unverified)","nasa-iss-atcs":"NASA ISS active thermal control system description (unverified)",
 "csa-canadarm2":"Canadian Space Agency, Canadarm2 pages, https://www.asc-csa.gc.ca/eng/iss/canadarm2/ (unverified)","csa-dextre":"Canadian Space Agency, Dextre pages, https://www.asc-csa.gc.ca/eng/iss/dextre/ (unverified)"}
# Each element's mass as launched (kg), from the agencies' element pages; unverified until the paper search
# (1 Dec 2026). Pressurised modules as flown, before later racks; truss segments with what they carried up.
MASS={"iss-zarya":19323,"iss-pma":1589,"iss-unity":11612,"iss-zvezda":19051,"iss-z1":8755,"iss-p6":15824,
 "iss-destiny":14515,"iss-quest":6064,"iss-pirs":3580,"iss-s0":13970,"iss-s1":14124,"iss-p1":14003,"iss-p34":15900,
 "iss-p5":1864,"iss-s34":16183,"iss-s5":1818,"iss-s6":15900,"iss-harmony":14288,"iss-columbus":10300,"iss-elm-ps":8386,
 "iss-jem-pm":15900,"iss-jef":4100,"iss-poisk":3670,"iss-tranquility":15500,"iss-cupola":1880,"iss-rassvet":5075,
 "iss-leonardo":4082,"iss-beam":1413,"iss-ida":526,"iss-bishop":1089,"iss-nauka":20350,"iss-prichal":3890,
 "iss-canadarm2-boom":900,"iss-era":630,"iss-jemrms":780,"iss-dextre":1662}
# Arrays and radiators went up on their truss or module and are inside its launch mass (mass_in on each placement,
# below); on a build of one's own they are weighed per square metre by their kind's row in the parts pack.
for p in parts:
    m=MASS.get(p["id"])
    if m: p["figures"]["dry_t"]={"v":m/1000,"unit":"t","src":p["credit"],"mark":"cited","check":"unverified","why":"its mass as launched, from the agency's element page"}
open('store-packs/spaceflight-parts/builds/parts.json','w').write(json.dumps({"about":"Historic craft parts (track HC): station modules, trusses and arrays at the size they flew, drawn as plain shapes. Sizes from the agencies' pages, marked unverified until the paper search (1 Dec 2026). Masses as launched for the modules and trusses; arrays and radiators weighed per square metre by their kind.","sources":sources,"parts":forms.dress(parts)},indent=1))
# Every array and radiator went up on the module or truss it is on, whose launch mass counts it.
for e in els:
    if e["part"] in ("iss-saw","iss-radiator","iss-zarya-wing","iss-zvezda-wing"):
        for pl in e["placements"]: pl["mass_in"]=pl["on"]
open('store-packs/spaceflight-parts/builds/iss.json','w').write(json.dumps({"format":"sse.assembly/1","id":"iss","name":"International Space Station","log":"logs/iss.json","about":"The ISS built piece by piece: each element joins on the date it was berthed or docked, at the port it took, and moves when it was moved. An element is shown from its first placement until its 'until'. Dates are UTC days. x points forward (towards Harmony), y to starboard, z up (zenith).","sources":sources,"elements":els},indent=1))
print(len(parts),len(els))
