# Writes what tests/shape_test.nox checks media.text's shaping and bidi
# against (needs fontTools, uharfbuzz and python-bidi; run from the
# repository's root):
#
#     python3 tests/make_shape_refs.py
#
# - tests/shapes/*.otf|ttf: Noto fonts cut down to the characters of
#   tests/shapes/*.txt, their layout tables kept (OFL: LICENSE-Noto.txt);
# - tests/shapes/*.ref: HarfBuzz's glyphs for each line: | glyph@cluster+advance<x,y> ...
#   (clusters as byte offsets);
# - tests/shapes/bidi.ref: lines and the order python-bidi draws them in.
import random, uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools import subset
from bidi import get_display

NOTO = "/usr/share/fonts/truetype/noto/"
SETS = [("arabic", NOTO + "NotoNaskhArabic-Regular.ttf", "ttf"), ("hebrew", NOTO + "NotoSansHebrew-Regular.ttf", "ttf"),
        ("latin", NOTO + "NotoSans-Regular.ttf", "ttf"), ("emoji", NOTO + "NotoColorEmoji.ttf", "ttf"),
        # Indic: hand-picked words, then random syllables (some broken, which get dotted circles)
        ("devanagari", NOTO + "NotoSansDevanagari-Regular.ttf", "ttf"), ("bengali", NOTO + "NotoSerifBengali-Regular.ttf", "ttf"),
        ("gurmukhi", NOTO + "NotoSerifGurmukhi-Regular.ttf", "ttf"), ("gujarati", NOTO + "NotoSansGujarati-Regular.ttf", "ttf"),
        ("oriya", NOTO + "NotoSansOriya-Regular.ttf", "ttf"), ("tamil", NOTO + "NotoSansTamil-Regular.ttf", "ttf"),
        ("telugu", NOTO + "NotoSansTelugu-Regular.ttf", "ttf"), ("kannada", NOTO + "NotoSansKannada-Regular.ttf", "ttf"),
        ("malayalam", NOTO + "NotoSansMalayalam-Regular.ttf", "ttf"),
        # the old Indic tables ('deva' alone: its 'dev2' taken out), and a font with no rules for the script
        ("devanagari-old", NOTO + "NotoSansDevanagari-Regular.ttf", "ttf"), ("indic-none", NOTO + "NotoSans-Regular.ttf", "ttf")]

for name, path, ext in SETS:
    lines = open(f"tests/shapes/{name}.txt", encoding="utf-8").read().split("\n")[:-1]
    f = TTFont(path)
    o = subset.Options(); o.layout_features = ["*"]; o.name_IDs = ["*"]; o.notdef_outline = True
    o.drop_tables = [t for t in o.drop_tables if t not in ("CBDT", "CBLC")]
    o.retain_gids = False
    if name not in ("arabic", "hebrew", "latin", "emoji"): o.hinting = False     # (no hints: smaller files)
    s = subset.Subsetter(o); s.populate(text="".join(lines) + " "); s.subset(f)
    if "CBDT" in f:
        # the emoji's pictures aren't needed to shape: empty outlines take their place (a small file)
        from fontTools.ttLib import newTable
        from fontTools.ttLib.tables._g_l_y_f import Glyph
        del f["CBDT"]; del f["CBLC"]
        glyf = newTable("glyf"); glyf.glyphOrder = f.getGlyphOrder(); glyf.glyphs = {g: Glyph() for g in glyf.glyphOrder}
        f["glyf"] = glyf; f["loca"] = newTable("loca"); f["head"].indexToLocFormat = 0
        m = f["maxp"]; m.tableVersion = 0x00010000
        for k in ("maxPoints", "maxContours", "maxCompositePoints", "maxCompositeContours", "maxZones", "maxTwilightPoints",
                  "maxStorage", "maxFunctionDefs", "maxInstructionDefs", "maxStackElements", "maxSizeOfInstructions",
                  "maxComponentElements", "maxComponentDepth"): setattr(m, k, 0)
        m.maxZones = 1
    if name == "devanagari-old":
        for t in ("GSUB", "GPOS"):
            sl = f[t].table.ScriptList
            sl.ScriptRecord = [r for r in sl.ScriptRecord if r.ScriptTag != "dev2"]; sl.ScriptCount = len(sl.ScriptRecord)
    out = f"tests/shapes/{name}.{ext}"
    f.save(out)
    font = hb.Font(hb.Face(hb.Blob.from_file_path(out)))
    refs = []
    for line in lines:
        buf = hb.Buffer(); buf.add_str(line); buf.guess_segment_properties()
        hb.shape(font, buf, {})
        offs = []; at = 0
        for ch in line: offs.append(at); at += len(ch.encode())
        r = "|"
        for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
            r += f" {info.codepoint}@{offs[info.cluster]}+{pos.x_advance}"
            if pos.x_offset or pos.y_offset: r += f"<{pos.x_offset},{pos.y_offset}>"
        refs.append(r)
    open(f"tests/shapes/{name}.ref", "w", encoding="utf-8").write("\n".join(refs) + "\n")

# bidi: hand-picked lines and random ones; each line, then how it is drawn
lines = open("tests/shapes/bidi.txt", encoding="utf-8").read().split("\n")[:-1]
random.seed(7)
alpha = list("abאבعم12٣٤ .,-+$%()[]!:/#") + ["\u0301", "\u064e", "\u00a0", "\u2212"]
for _ in range(500):
    lines.append("".join(random.choice(alpha) for _ in range(random.randint(1, 14))))
with open("tests/shapes/bidi.ref", "w", encoding="utf-8") as f:
    for line in lines: f.write(line + "\n" + get_display(line) + "\n")
print("wrote tests/shapes/")
