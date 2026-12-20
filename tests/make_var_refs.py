# Writes what tests/vary_test.nox checks media.text's variable fonts
# against (needs fontTools and uharfbuzz; run from the repository's root
# with the folder holding the three variable fonts, all OFL):
#
#     python3 tests/make_var_refs.py FOLDER
#
#   Inter-VF.ttf       Inter 4.001's InterVariable.ttf (github.com/rsms/inter): gvar, avar, HVAR, MVAR, GDEF deltas
#   NotoSans-VF.ttf    Noto Sans 2.015, NotoSans[wdth,wght].ttf (github.com/notofonts/latin-greek-cyrillic)
#   SourceSans3VF.otf  Source Sans 3.052, SourceSans3VF-Upright.otf (github.com/adobe-fonts/source-sans): CFF2
#
# - tests/vary/*.ttf|otf: the fonts cut down to the characters of TEXT
#   (and the outlines' hints dropped; Source Sans renamed "Cut Sans", as
#   its licence asks of changed copies); inter-phantom.ttf is the Inter one
#   without HVAR (its advances from the moved outlines' phantom points);
#   noto-rvrn.ttf has feature variations added ('rvrn': '$' drawn as '¢'
#   past 0.4 on the weight axis, normalized, 'a' as 'ɑ' when narrow);
# - tests/vary/*.ref, for each position on the axes, HarfBuzz's view:
#     @ axis=value ...                 the position
#     = c0 c1 ...                      the normalized coordinates (2.14)
#     ^ ascender descender line_gap
#     g glyph advance area x0 y0 x1 y1 [x y ...]   area: signed; the box of
#       every point drawn (curves' controls too); the points themselves
#       (rounded to 1/1000) for the first glyphs
#     | glyph@cluster+advance<x,y> ...  TEXT's lines shaped
import os, sys
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.pens.basePen import BasePen
from fontTools.varLib.featureVars import addFeatureVariations

SRC = sys.argv[1] if len(sys.argv) > 1 else "."
TEXT = ["AVATAR WAVY Typo", "fiancé Ångström ŽŮŽO", "To Yo r. f, Wa 0123$", "Vä ÅÅ ǺǼ ffi $5 ɑa"]
POINTS = 24     # glyphs whose points are written
OUT = "tests/vary"

FONTS = [
    ("inter", "Inter-VF.ttf", "ttf", [{}, {"wght": 100}, {"wght": 900}, {"wght": 555}, {"opsz": 32, "wght": 700},
                                       {"opsz": 20, "wght": 300}, {"opsz": 32, "wght": 100}, {"opsz": 25.5, "wght": 432.25}]),
    ("inter-phantom", "Inter-VF.ttf", "ttf", [{}, {"wght": 900}, {"opsz": 32, "wght": 250}, {"opsz": 17, "wght": 640}]),
    ("noto", "NotoSans-VF.ttf", "ttf", [{}, {"wght": 100}, {"wght": 900}, {"wdth": 62.5}, {"wdth": 62.5, "wght": 900},
                                         {"wdth": 75, "wght": 300}, {"wdth": 87.5, "wght": 650}, {"wdth": 70, "wght": 123}]),
    ("noto-rvrn", "NotoSans-VF.ttf", "ttf", [{}, {"wght": 599}, {"wght": 600}, {"wght": 800, "wdth": 70}, {"wdth": 70}]),
    ("source", "SourceSans3VF.otf", "otf", [{}, {"wght": 900}, {"wght": 350}, {"wght": 612.5}, {"wght": 201}]),
]


class Recorder(BasePen):
    """Every point drawn, and the signed area (exact for lines, quadratic and cubic curves)."""

    def __init__(self):
        super().__init__(None)
        self.points = []
        self.area = 0.0

    def _moveTo(self, p):
        self.points.append(p)

    def _lineTo(self, p):
        x0, y0 = self._getCurrentPoint()
        self.area += (x0 * p[1] - p[0] * y0) / 2
        self.points.append(p)

    def _qCurveToOne(self, p1, p2):
        x0, y0 = self._getCurrentPoint()
        (x1, y1), (x2, y2) = p1, p2
        self.area += (2 * (x0 * y1 - x1 * y0) + 2 * (x1 * y2 - x2 * y1) + (x0 * y2 - x2 * y0)) / 6
        self.points += [p1, p2]

    def _curveToOne(self, p1, p2, p3):
        x0, y0 = self._getCurrentPoint()
        (x1, y1), (x2, y2), (x3, y3) = p1, p2, p3
        self.area += (x0 * (6 * y1 + 3 * y2 + y3) + 3 * x1 * (-2 * y0 + y2 + y3) + 3 * x2 * (-y0 - y1 + 2 * y3)
                      - x3 * (y0 + 3 * y1 + 6 * y2)) / 20
        self.points += [p1, p2, p3]

    def _closePath(self):
        # (the line back to the contour's first point)
        x0, y0 = self._getCurrentPoint()
        x1, y1 = self.first
        self.area += (x0 * y1 - x1 * y0) / 2

    def _endPath(self):
        pass

    def moveTo(self, p):
        self.first = p
        super().moveTo(p)


def cut(name, src, ext):
    f = TTFont(os.path.join(SRC, src))
    o = subset.Options(); o.layout_features = ["*"]; o.name_IDs = ["*"]; o.notdef_outline = True
    o.hinting = False; o.retain_gids = False
    s = subset.Subsetter(o); s.populate(text="".join(TEXT) + " ¢ɑ"); s.subset(f)
    if name == "source":
        # (the OFL reserves the name "Source": a cut-down font goes by another)
        for rec in f["name"].names:
            if rec.nameID in (1, 3, 4, 6, 16, 17, 21, 22, 25):
                rec.string = rec.toUnicode().replace("Source", "Cut")
    if name == "inter-phantom":
        del f["HVAR"]
    if name == "noto-rvrn":
        addFeatureVariations(f, [([{"wght": (0.4, 1.0)}], {"dollar": "cent"}),
                                 ([{"wdth": (-1.0, -0.5)}], {"a": "uni0251"})], featureTag="rvrn")
    out = f"{OUT}/{name}.{ext}"
    f.save(out)
    return out


def shaped(font, line):
    buf = hb.Buffer(); buf.add_str(line); buf.guess_segment_properties()
    hb.shape(font, buf, {})
    offs = []; at = 0
    for ch in line: offs.append(at); at += len(ch.encode())
    r = "|"
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        r += f" {info.codepoint}@{offs[info.cluster]}+{pos.x_advance}"
        if pos.x_offset or pos.y_offset: r += f"<{pos.x_offset},{pos.y_offset}>"
    return r


def num(v):
    return f"{v:.3f}".rstrip("0").rstrip(".") if v != int(v) else str(int(v))


os.makedirs(OUT, exist_ok=True)
for name, src, ext, places in FONTS:
    path = cut(name, src, ext)
    face = hb.Face(hb.Blob.from_file_path(path))
    glyphs = face.glyph_count
    lines = []
    for place in places:
        font = hb.Font(face)
        font.set_variations(place)
        lines.append("@ " + " ".join(f"{k}={v}" for k, v in place.items()))
        lines.append("= " + " ".join(str(round(c * 16384)) for c in font.get_var_coords_normalized()))
        e = font.get_font_extents("ltr")
        lines.append(f"^ {e.ascender} {e.descender} {e.line_gap}")
        for g in range(glyphs):
            pen = Recorder()
            font.draw_glyph_with_pen(g, pen)
            pts = pen.points
            box = (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)) if pts else (0, 0, 0, 0)
            r = f"g {g} {font.get_glyph_h_advance(g)} {num(round(pen.area, 2))} " + " ".join(num(round(v, 3)) for v in box)
            if g < POINTS and pts:
                r += " " + " ".join(f"{num(round(x, 3))} {num(round(y, 3))}" for x, y in pts)
            lines.append(r)
        for line in TEXT:
            lines.append(shaped(font, line))
    open(f"{OUT}/{name}.ref", "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print(path, os.path.getsize(path), "bytes;", f"{OUT}/{name}.ref", os.path.getsize(f"{OUT}/{name}.ref"), "bytes")
