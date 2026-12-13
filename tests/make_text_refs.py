"""Writes what tests/text_test.nox checks media.text against, read with
fontTools (pip install fonttools), for each test font:

    python3 tests/make_text_refs.py

One line per character: code point, glyph number, advance, the glyph's
bounds (xMin yMin xMax yMax, font units), whether it is a composite, and
its area in square font units (exact, curves included), rounded.
Plus, for DejaVu Sans when this system has it, a few kerning pairs and
composite glyphs. For CFF fonts (Inter, a subset of its Latin letters kept
in tests/fonts, and the whole of it when this system has it) the bounds are
those of the outline's points, curves' control points included, and the
kerning comes from GPOS.
"""
import os
import sys

from fontTools.pens.areaPen import AreaPen
from fontTools.pens.boundsPen import ControlBoundsPen
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
CHARS = "AHOQRSagos@&%$0123456789éÅñçß€→" + "ijklmnpqrtuvwxyz"


def refs(path, out, chars=None):
    font = TTFont(path)
    cmap = font.getBestCmap()
    hmtx = font["hmtx"]
    order = font.getGlyphOrder()
    gs = font.getGlyphSet()
    with open(out, "w") as f:
        for ch in chars or CHARS:
            cp = ord(ch)
            if cp not in cmap:
                continue
            name = cmap[cp]
            gid = order.index(name)
            pen = AreaPen(gs)
            gs[name].draw(pen)
            adv = hmtx[name][0]
            if "glyf" in font:
                glyf = font["glyf"]
                g = glyf[name]
                g.recalcBounds(glyf)
                box, composite = (g.xMin, g.yMin, g.xMax, g.yMax), g.isComposite()
            else:
                bounds = ControlBoundsPen(gs)
                gs[name].draw(bounds)
                box, composite = bounds.bounds or (0, 0, 0, 0), False
            x0, y0, x1, y1 = (int(v) for v in box)
            f.write(f"{cp} {gid} {adv} {x0} {y0} {x1} {y1} {1 if composite else 0} {round(abs(pen.value))}\n")
    print(out)


def gpos_kern(font, left, right):
    """The x advance GPOS's first 'kern' feature adds between two glyphs."""
    gpos = font["GPOS"].table
    features = [r for r in gpos.FeatureList.FeatureRecord if r.FeatureTag == "kern"]
    total = 0
    for index in features[0].Feature.LookupListIndex if features else []:
        lookup = gpos.LookupList.Lookup[index]
        for sub in lookup.SubTable:
            if lookup.LookupType == 9:
                sub = sub.ExtSubTable
            if sub.LookupType != 2 or left not in sub.Coverage.glyphs:
                continue
            if sub.Format == 1:
                pairs = sub.PairSet[sub.Coverage.glyphs.index(left)].PairValueRecord
                found = [p for p in pairs if p.SecondGlyph == right]
                if not found:
                    continue
                value = found[0].Value1
            else:
                c1 = sub.ClassDef1.classDefs.get(left, 0)
                c2 = sub.ClassDef2.classDefs.get(right, 0)
                value = sub.Class1Record[c1].Class2Record[c2].Value1
            total += (getattr(value, "XAdvance", 0) or 0) if value else 0
            break
    return total


def gpos_kerning(path, out):
    font = TTFont(path)
    cmap = font.getBestCmap()
    order = font.getGlyphOrder()
    with open(out, "w") as f:
        for pair in ["AV", "AT", "To", "Ty", "LT", "Yo", "AB", "FA", "PA", "Va", "We", "r.", "f,", "Av", "ov", "Te", "y.", "LY"]:
            l, r = cmap[ord(pair[0])], cmap[ord(pair[1])]
            f.write(f"{ord(pair[0])} {ord(pair[1])} {order.index(l)} {order.index(r)} {gpos_kern(font, l, r)}\n")
    print(out)


def kerning(path, out):
    font = TTFont(path)
    cmap = font.getBestCmap()
    order = font.getGlyphOrder()
    table = font["kern"].kernTables[0].kernTable
    with open(out, "w") as f:
        for pair in ["AV", "AT", "To", "LT", "Yo", "AB"]:
            l, r = cmap[ord(pair[0])], cmap[ord(pair[1])]
            f.write(f"{ord(pair[0])} {ord(pair[1])} {order.index(l)} {order.index(r)} {table.get((l, r), 0)}\n")
    print(out)


refs(os.path.join(HERE, "fonts/Go-Regular.ttf"), os.path.join(HERE, "fonts/Go-Regular.txt"))
refs(os.path.join(HERE, "fonts/Go-Bold.ttf"), os.path.join(HERE, "fonts/Go-Bold.txt"))
# CFF: Inter's Latin letters (a subset made with fontTools' pyftsubset, its
# local subroutines made again with cffsubr)
inter_latin = os.path.join(HERE, "fonts/Inter-Regular-latin.otf")
refs(inter_latin, os.path.join(HERE, "fonts/Inter-Regular-latin.txt"), CHARS.replace("→", ""))
gpos_kerning(inter_latin, os.path.join(HERE, "fonts/Inter-Regular-latin-kern.txt"))
inter = "/usr/share/fonts/opentype/inter/Inter-Regular.otf"
if os.path.exists(inter):
    refs(inter, os.path.join(HERE, "fonts/Inter-Regular-system.txt"))
    gpos_kerning(inter, os.path.join(HERE, "fonts/Inter-Regular-system-kern.txt"))
dejavu = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
if os.path.exists(dejavu):
    kerning(dejavu, os.path.join(HERE, "fonts/DejaVuSans-kern.txt"))
    # composite glyphs (accented letters made of two glyphs)
    refs(dejavu, os.path.join(HERE, "fonts/DejaVuSans-composite.txt"), "éÅñçÿǺ")
