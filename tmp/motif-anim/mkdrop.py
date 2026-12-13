"""python mkdrop.py <batchname> NN NN ...  -> out/webmage-garage-motif/twenty/drop-<batch>.json"""
import glob, json, sys, importlib
OUT = "C:/Users/Lloyd Gibbs/Claude Projects/voice-claude/chief-home/out/webmage-garage-motif/twenty"
batch, nums = sys.argv[1], [n.zfill(2) for n in sys.argv[2:]]
media, names = [], []
for nn in nums:
    mp4 = glob.glob(f"{OUT}/{nn}-*.mp4")[0].replace("\\", "/")
    mod = importlib.import_module(glob.glob(f"a{nn}_*.py")[0][:-3])
    names.append(f"{int(nn)} {mod.TITLE}")
    media.append({"path": mp4, "label": f"Motif {int(nn)}: {mod.TITLE}", "looked": mp4[:-4] + "-strip.png"})
d = {"ask": "20 more completely different and unique animations to show this in completely different styles and effects",
     "purpose": f"motif animations {nums[0]} to {nums[-1]} of 20, each a different kind of effect on his 3.8 s Dream Dog clip",
     "text": "Lloyd, more motif styles, each a different kind of effect on the same clip and sound. Tell me which ones you like for the full song.",
     "pick": False, "media": media}
p = f"{OUT}/drop-{batch}.json"
json.dump(d, open(p, "w"), indent=1)
print(p)
