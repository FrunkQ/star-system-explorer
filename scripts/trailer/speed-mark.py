#!/usr/bin/env python3
# The speed mark ("▸▸ ×5") for a finished film: a transparent picture for each speed, laid top right.
#   speed-mark.py SPANS.json IN.mp4 OUT.mp4 [--sound S.wav] [-- ffmpeg video options]
# SPANS.json: [{"from":27.2,"to":37.2,"rate":4.9}, ...] film seconds; a span at true speed is left out or has rate 1.
import sys,json,subprocess,tempfile,os
from PIL import Image,ImageDraw,ImageFont,ImageFilter
FONT=os.environ.get("FONT","/usr/share/fonts/opentype/inter/Inter-Medium.otf")
def said(r): # one figure under 10 to the half, whole above, two figures above 100
    r=round(r*2)/2 if r<3 else round(r) if r<100 else round(r,-1); return "×%g"%r
def mark(text,h,font=FONT):
    s=4; u=h/1080*s; f=ImageFont.truetype(font,round(40*u)); w=round(260*u); H=round(80*u)
    m=Image.new("L",(w,H),0); d=ImageDraw.Draw(m); tw=d.textlength(text,font=f); x=w-tw-12*u; cy=H/2
    d.text((x,cy),text,font=f,fill=255,anchor="lm")
    for k in (0,1): # two small triangles
        a=x-(56-k*21)*u; d.polygon([(a,cy-11*u),(a+18*u,cy),(a,cy+11*u)],fill=255)
    sh=m.filter(ImageFilter.GaussianBlur(6*u)).point(lambda v:min(150,int(v*1.1)))
    im=Image.merge("RGBA",[Image.new("L",(w,H),0)]*3+[sh]); im.alpha_composite(Image.merge("RGBA",[Image.new("L",(w,H),245)]*3+[m.point(lambda v:int(v*.88))]))
    return im.resize((round(w/s),round(H/s)),Image.LANCZOS)
if __name__=="__main__":
    a=sys.argv[1:]; opts=a[a.index("--")+1:] if "--" in a else ["-c:v","libx264","-crf","18","-preset","slow"]; a=a[:a.index("--")] if "--" in a else a
    snd=a[a.index("--sound")+1] if "--sound" in a else None; spans=[s for s in json.load(open(a[0])) if s["rate"]>=1.25]
    h=int(subprocess.check_output(["ffprobe","-v","error","-select_streams","v","-show_entries","stream=height","-of","csv=p=0",a[1]]).decode().strip().strip(",")); t=tempfile.mkdtemp(); inp=["-i",a[1]]; fc=""; last="0:v"
    texts=sorted({said(s["rate"]) for s in spans})
    for i,x in enumerate(texts):
        p=os.path.join(t,f"{i}.png"); mark(x,h).save(p); inp+=["-i",p]; on="+".join(f"gte(t,{s['from']-.004:.4f})*lt(t,{s['to']-.004:.4f})" for s in spans if said(s["rate"])==x)
        fc+=f"[{last}][{i+1}:v]overlay=W-w-{round(h*.035)}:{round(h*.03)}:enable='{on}'[v{i}];"; last=f"v{i}"
    if snd: inp+=["-i",snd]
    subprocess.check_call(["ffmpeg","-v","error","-y",*inp,"-filter_complex",fc.rstrip(";")+f";[{last}]format=yuv420p[o]","-map","[o]",*(["-map",f"{len(texts)+1}:a","-af","alimiter=limit=0.6:level=false","-c:a","aac","-b:a","192k","-shortest"] if snd else ["-map","0:a?","-c:a","copy"]),*opts,"-movflags","+faststart",a[2]]); print("marks",texts)
