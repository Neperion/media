# Writes the small fonts tests/text_test.nox reads for font collections and
# colour glyphs (needs fontTools; run from the repository's root):
#
#     python3 tests/make_color_fonts.py [NotoColorEmoji.ttf]
#
#   tests/fonts/Go-pair.ttc       Go Regular + Go Bold (A-Z a-z) as one collection
#   tests/fonts/emoji-cbdt.ttf    two emoji of Noto Color Emoji (CBDT PNG bitmaps)
#   tests/fonts/colr-test.ttf     Go Regular (A B O) with a COLR v0 glyph: "O" =
#                                 O in red, then A in the text's colour
#   tests/fonts/sbix-test.ttf     Go Regular (A B) with an sbix PNG for "A"
import io, struct, sys, zlib
from fontTools.ttLib import TTFont, newTable
from fontTools.ttLib.ttCollection import TTCollection
from fontTools import subset
from fontTools.colorLib.builder import buildCOLR, buildCPAL

EMOJI = sys.argv[1] if len(sys.argv) > 1 else "/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf"

def cut(path, text=None, unicodes=None, keep_tables=()):
    font = TTFont(path)
    opts = subset.Options()
    opts.layout_features = []
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    opts.drop_tables += ["GSUB", "GPOS", "GDEF", "kern"]
    for t in keep_tables:
        if t in opts.drop_tables: opts.drop_tables.remove(t)
    s = subset.Subsetter(opts)
    s.populate(text=text or "", unicodes=unicodes or [])
    s.subset(font)
    return font

# the collection
letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
pair = TTCollection()
pair.fonts = [cut("tests/fonts/Go-Regular.ttf", letters), cut("tests/fonts/Go-Bold.ttf", letters)]
pair.save("tests/fonts/Go-pair.ttc", shareTables=True)

# CBDT emoji: grinning face, red heart
emoji = cut(EMOJI, unicodes=[0x1F600, 0x2764], keep_tables=("CBDT", "CBLC"))
emoji.save("tests/fonts/emoji-cbdt.ttf")

# COLR v0
colr = cut("tests/fonts/Go-Regular.ttf", "ABO")
names = colr.getGlyphOrder()
colr["COLR"] = buildCOLR({"O": [("O", 0), ("A", 0xFFFF)]}, version=0)
colr["CPAL"] = buildCPAL([[(1.0, 0.0, 0.0, 1.0)]])
colr.save("tests/fonts/colr-test.ttf")

# sbix: one 8x8 PNG (left half blue, right half green) for "A", at 16 ppem
def png8():
    rows = b""
    for y in range(8):
        rows += b"\0" + b"".join((b"\0\0\xff\xff" if x < 4 else b"\0\xff\0\xff") for x in range(8))
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 8, 8, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")
from fontTools.ttLib.tables import sbixStrike, sbixGlyph
sb = cut("tests/fonts/Go-Regular.ttf", "AB")
table = newTable("sbix")
table.version = 1
table.flags = 1
strike = sbixStrike.Strike(ppem=16, resolution=72)
for name in sb.getGlyphOrder():
    if name == "A":
        strike.glyphs[name] = sbixGlyph.Glyph(glyphName=name, graphicType="png ", originOffsetX=0, originOffsetY=0, imageData=png8())
    else:
        strike.glyphs[name] = sbixGlyph.Glyph(glyphName=name)
table.strikes = {16: strike}
sb["sbix"] = table
sb.save("tests/fonts/sbix-test.ttf")
print("wrote tests/fonts/Go-pair.ttc emoji-cbdt.ttf colr-test.ttf sbix-test.ttf")
