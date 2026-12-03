#!/usr/bin/env python3
import json, subprocess, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import numpy as np

FFMPEG="ffmpeg"; FFPROBE="ffprobe"

def probe(path):
    d=json.loads(subprocess.check_output([FFPROBE,"-v","error","-show_entries","format=duration,size:stream=codec_type,width,height,r_frame_rate,nb_frames","-of","json",str(path)]))
    v=next(s for s in d["streams"] if s["codec_type"]=="video")
    a=any(s["codec_type"]=="audio" for s in d["streams"])
    num,den=v["r_frame_rate"].split("/")
    return {"duration": float(d["format"]["duration"]), "size": int(d["format"]["size"]),
            "w": int(v["width"]), "h": int(v["height"]), "fps": float(num)/float(den),
            "frames": int(v.get("nb_frames") or 0), "has_audio": a}

def ebur128(path):
    r=subprocess.run([FFMPEG,"-nostats","-i",str(path),"-af","ebur128=peak=true","-f","null","-"], capture_output=True, text=True)
    txt=r.stderr
    out={"raw": txt}
    for line in txt.splitlines():
        if "I:" in line and "LUFS" in line:
            try: out["lufs"]=float(line.split("I:")[1].split("LUFS")[0].strip())
            except: pass
        if "Peak:" in line and "dBFS" in line:
            try: out["tp"]=float(line.split("Peak:")[1].split("dBFS")[0].strip())
            except: pass
        if "LRA:" in line and "LU" in line and "low" not in line.lower():
            try: out["lra"]=float(line.split("LRA:")[1].split("LU")[0].strip())
            except: pass
    return out

def preview(src, dest):
    subprocess.run([
        FFMPEG,"-y","-i",str(src),
        "-vf","scale=720:1280:flags=lanczos,fps=30",
        "-c:v","libx264","-preset","fast","-crf","28","-pix_fmt","yuv420p",
        "-c:a","aac","-b:a","96k","-movflags","+faststart", str(dest)
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    return dest.stat().st_size

def sheet(src, dest, times):
    dest.parent.mkdir(parents=True, exist_ok=True)
    fr=[]
    tmp=dest.parent/f"{src.stem}_qc"
    tmp.mkdir(exist_ok=True)
    for t in times:
        p=tmp/f"{t:.2f}.png"
        subprocess.run([FFMPEG,"-y","-ss",str(t),"-i",str(src),"-frames:v","1",str(p),"-hide_banner","-loglevel","error"])
        if p.exists(): fr.append((t,p))
    w,h=160,284
    font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 13)
    ims=Image.new("RGB",(len(fr)*w,h+22),(10,10,10))
    dr=ImageDraw.Draw(ims)
    means=[]
    for i,(t,p) in enumerate(fr):
        im=Image.open(p).convert("RGB").resize((w,h))
        ims.paste(im,(i*w,20))
        m=float(np.array(im).mean())
        means.append((t,m))
        dr.text((i*w+4,2), f"{t:.1f}", fill=(255,220,80), font=font)
    ims.save(dest, quality=86)
    return means

def qc(name):
    src=Path(f"/workspace/shorts/out/ranking_{name}.mp4")
    side=Path(f"/workspace/shorts/out/ranking_{name}.json")
    info=probe(src)
    loud=ebur128(src)
    prev=Path(f"/workspace/shorts/out/ranking_{name}_preview.mp4")
    psz=preview(src, prev)
    dur=info["duration"]
    times=sorted({0.4, max(0.4,dur*0.15), dur*0.3, dur*0.45, dur*0.6, dur*0.75, min(dur-0.4, dur-0.5), min(dur-0.15, dur-0.2)})
    means=sheet(src, Path(f"/workspace/shorts/out/frames/{name}_qc_sheet.jpg"), times)
    black=[(t,m) for t,m in means if m<18]
    payload=json.loads(side.read_text()) if side.exists() else {}
    payload["loudness_measured"]={
        "integrated_lufs": loud.get("lufs"),
        "true_peak_dbfs_ebur128": loud.get("tp"),
        "lra": loud.get("lra"),
        "method": "ffmpeg ebur128=peak=true",
    }
    side.write_text(json.dumps(payload, indent=2)+"\n")
    print(f"QC {name}: {info['w']}x{info['h']} {info['fps']:.1f}fps {dur:.2f}s audio={info['has_audio']}  LUFS={loud.get('lufs')} TP={loud.get('tp')}  preview={psz/1e6:.2f}MB  black={black}")
    return 0

if __name__ == "__main__":
    sys.exit(qc(sys.argv[1]))
