# Writes text/tables.nox: what the shaper and the bidi algorithm need from
# Unicode, as ranges. Bidi classes come from Python's unicodedata; Arabic
# joining types from HarfBuzz (uharfbuzz) shaping each letter between
# tatweels with Noto Sans Arabic: the forms it picks say how it joins.
#
#     python3 tools/make_text_tables.py [NotoSansArabic-Regular.ttf]
import sys, unicodedata
import uharfbuzz as hb

FONT = sys.argv[1] if len(sys.argv) > 1 else "/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf"
blob = hb.Blob.from_file_path(FONT)
font = hb.Font(hb.Face(blob))

def glyph_of(text, index):
    buf = hb.Buffer(); buf.add_str(text); buf.guess_segment_properties()
    hb.shape(font, buf, {})
    for info in buf.glyph_infos:
        if info.cluster == index: return info.codepoint
    return None

# joining: U none, R right, D dual, C causing, T transparent, L left
ranges = []
def add(c, t):
    if ranges and ranges[-1][2] == t and ranges[-1][1] == c - 1: ranges[-1][1] = c
    else: ranges.append([c, c, t])
blocks = [(0x0600, 0x06FF), (0x0750, 0x077F), (0x0870, 0x089F), (0x08A0, 0x08FF), (0xFB50, 0xFDFF), (0xFE70, 0xFEFF)]
for lo, hi in blocks:
    for c in range(lo, hi + 1):
        ch = chr(c)
        cat = unicodedata.category(ch)
        if cat == "Cn": continue
        if c == 0x0640: add(c, "C"); continue
        if cat in ("Mn", "Me", "Cf"): add(c, "T"); continue
        if lo >= 0xFB50: continue           # presentation forms: none
        if font.get_nominal_glyph(c) is None: continue
        alone = glyph_of(ch, 0)
        after = glyph_of("\u0640" + ch, 1)       # joined to what comes before
        before = glyph_of(ch + "\u0640", 0)      # joined to what comes after
        r = after != alone
        l = before != alone
        if r and l: add(c, "D")
        elif r: add(c, "R")
        elif l: add(c, "L")
add(0x200D, "C")
for c in list(range(0x0300, 0x0370)) + list(range(0x1AB0, 0x1B00)) + list(range(0x1DC0, 0x1E00)) + list(range(0x20D0, 0x2100)) + list(range(0xFE20, 0xFE30)):
    if unicodedata.category(chr(c)) in ("Mn", "Me"): add(c, "T")
ranges.sort()
JT = {"R": "right", "D": "dual", "C": "causing", "T": "transparent", "L": "left"}

# bidi classes, all but L, as ranges
bidi = []
for c in range(0x110000):
    if 0xD800 <= c <= 0xDFFF: continue
    k = unicodedata.bidirectional(chr(c))
    if k == "":    # unassigned: R in Hebrew/Arabic blocks, else L (as UAX #9's defaults roughly)
        if 0x0590 <= c <= 0x08FF or 0xFB1D <= c <= 0xFDFF or 0xFE70 <= c <= 0xFEFF or 0x10800 <= c <= 0x10FFF or 0x1E800 <= c <= 0x1EFFF:
            k = "AL" if (0x0600 <= c <= 0x08FF or 0xFB50 <= c <= 0xFDFF or 0xFE70 <= c <= 0xFEFF or 0x1EC70 <= c <= 0x1EFFF) else "R"
        else: k = "L"
    if k == "L": continue
    if bidi and bidi[-1][2] == k and bidi[-1][1] == c - 1: bidi[-1][1] = c
    else: bidi.append([c, c, k])

mirrors = []
for c in range(0x110000):
    if 0xD800 <= c <= 0xDFFF: continue
    if unicodedata.mirrored(chr(c)):
        n = unicodedata.name(chr(c), "")
        for a, b in (("LEFT", "RIGHT"), ("RIGHT", "LEFT"), ("LESS-THAN", "GREATER-THAN"), ("GREATER-THAN", "LESS-THAN")):
            if a in n:
                try:
                    m = ord(unicodedata.lookup(n.replace(a, b, 1)))
                    mirrors.append((c, m))
                except KeyError: pass
                break
mirrors = sorted(set(mirrors))

# canonical compositions of two (a, b -> c), and decompositions (c -> a, b;
# b 0 for the ones that are another character)
comps = []
singles = []
for c in range(0x110000):
    if 0xD800 <= c <= 0xDFFF: continue
    d = unicodedata.decomposition(chr(c))
    if not d or d.startswith("<"): continue
    parts = [int(x, 16) for x in d.split()]
    if len(parts) == 2: comps.append((c, parts[0], parts[1]))
    if len(parts) == 1: singles.append((c, parts[0], 0))
composable = sorted((a, b, c) for c, a, b in comps if unicodedata.normalize("NFC", chr(a) + chr(b)) == chr(c))
decomps = sorted(comps + singles)

# combining classes as HarfBuzz orders marks by (its "modified" classes:
# Hebrew and Arabic points, Telugu, Thai, Lao, Tibetan signs)
MODIFIED = {10: 22, 11: 15, 12: 16, 13: 17, 14: 23, 15: 18, 16: 19, 17: 20, 18: 21, 19: 14, 20: 24, 21: 12,
            22: 25, 23: 13, 24: 10, 25: 11, 26: 26, 27: 28, 28: 29, 29: 30, 30: 31, 31: 32, 32: 33, 33: 27,
            34: 34, 35: 35, 36: 36, 84: 4, 91: 5, 103: 3, 107: 107, 118: 118, 122: 122, 129: 129, 130: 132, 132: 131}
ccc = []
for c in range(0x110000):
    if 0xD800 <= c <= 0xDFFF: continue
    k = unicodedata.combining(chr(c))
    k = MODIFIED.get(k, k)
    if unicodedata.category(chr(c)).startswith("M"): k |= 0x100
    if k == 0: continue
    if ccc and ccc[-1][2] == k and ccc[-1][1] == c - 1: ccc[-1][1] = c
    else: ccc.append([c, c, k])

out = ["// Unicode data for the shaper and the bidi algorithm (tools/make_text_tables.py",
       f"// wrote it: Unicode {unicodedata.unidata_version}; Arabic joining from HarfBuzz {hb.__version__} and Noto Sans Arabic).",
       "", "export {", "    JOINING,", "    BIDI,", "    MIRRORS,", "    COMPOSE,", "    DECOMPOSE,", "    COMBINING,", "    Joining,", "    Bidi,", "}", "",
       "Joining := union { none:, right:, dual:, causing:, transparent:, left: };",
       "JoinRange := struct { lo: u32, hi: u32, kind: Joining };", "",
       "Bidi := union { l:, r:, al:, en:, es:, et:, an:, cs:, nsm:, bn:, b:, s:, ws:, on:, lre:, lro:, rle:, rlo:, pdf:, lri:, rli:, fsi:, pdi: };",
       "BidiRange := struct { lo: u32, hi: u32, kind: Bidi };", ""]
out.append("JOINING := [")
for lo, hi, t in ranges: out.append(f"    JoinRange{{ .lo = 0x{lo:04X}, .hi = 0x{hi:04X}, .kind = .{JT[t]} }},")
out.append("];"); out.append("")
out.append("// every class but L (left to right), which is the rest")
out.append("BIDI := [")
for lo, hi, k in bidi: out.append(f"    BidiRange{{ .lo = 0x{lo:04X}, .hi = 0x{hi:04X}, .kind = .{k.lower()} }},")
out.append("];"); out.append("")
out.append("// characters drawn mirrored in right-to-left text: each with its mirror")
out.append(f"MIRRORS: [{len(mirrors)}][2]u32 = [")
for a, b in mirrors: out.append(f"    [0x{a:04X}, 0x{b:04X}],")
out.append("];"); out.append("")
out.append("// canonical pairs that compose: first, second, the two as one (by first, then second)")
out.append(f"COMPOSE: [{len(composable)}][3]u32 = [")
for a, b, c in composable: out.append(f"    [0x{a:04X}, 0x{b:04X}, 0x{c:04X}],")
out.append("];"); out.append("")
out.append("// marks and combining classes other than 0, as HarfBuzz orders marks by:")
out.append("// first, last, class | 0x100 for marks")
out.append(f"COMBINING: [{len(ccc)}][3]u32 = [")
for a, b, k in ccc: out.append(f"    [0x{a:04X}, 0x{b:04X}, 0x{k:03X}],")
out.append("];"); out.append("")
out.append("// characters made of two: the character, then the two (by the character; second 0: one)")
out.append(f"DECOMPOSE: [{len(decomps)}][3]u32 = [")
for c, a, b in decomps: out.append(f"    [0x{c:04X}, 0x{a:04X}, 0x{b:04X}],")
out.append("];")
open("text/tables.nox", "w").write("\n".join(out) + "\n")
print(len(ranges), "joining ranges,", len(bidi), "bidi ranges,", len(mirrors), "mirrors,", len(composable), "compositions,", len(decomps), "decompositions")
