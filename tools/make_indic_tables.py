# Writes text/indic_tables.nox: what the Indic shaper needs from Unicode
# (Devanagari, Bengali, Gurmukhi, Gujarati, Oriya, Tamil, Telugu, Kannada,
# Malayalam): each character's category and position in a syllable, made
# from Unicode's IndicSyllabicCategory.txt and IndicPositionalCategory.txt
# as HarfBuzz makes them (its gen-indic-table.py, its overrides), and the
# table of a machine that finds syllables (HarfBuzz's Indic grammar, its
# hb-ot-shaper-indic-machine.rl, as a DFA: the longest match, the first
# rule on a tie).
#
#     python3 tools/make_indic_tables.py UCD_DIR
#
# UCD_DIR holds IndicSyllabicCategory.txt, IndicPositionalCategory.txt and
# Blocks.txt (https://www.unicode.org/Public/18.0.0/ucd/), and
# IndicShapingInvalidCluster.txt: vowels and signs that look like another
# vowel together, which get a dotted circle between them as HarfBuzz does
# (its src/ms-use/ copy, from Microsoft's script development specs).
import os, sys

ucd = sys.argv[1]
def read(name):
    data = {}
    for line in open(os.path.join(ucd, name), encoding="utf-8"):
        line = line.split("#")[0]
        fields = [x.strip() for x in line.split(";")]
        if len(fields) < 2: continue
        uu = fields[0].split("..")
        lo = int(uu[0], 16); hi = int(uu[-1], 16)
        for u in range(lo, hi + 1): data[u] = fields[1]
    return data
syllabic = read("IndicSyllabicCategory.txt")
positional = read("IndicPositionalCategory.txt")
blocks = read("Blocks.txt")

ALLOWED_SINGLES = [0x00A0, 0x25CC]
ALLOWED_BLOCKS = ["Basic Latin", "Latin-1 Supplement", "Devanagari", "Bengali", "Gurmukhi", "Gujarati", "Oriya",
    "Tamil", "Telugu", "Kannada", "Malayalam", "Vedic Extensions", "General Punctuation",
    "Superscripts and Subscripts", "Devanagari Extended", "Devanagari Extended-A", "Bengali Supplement"]
CATS = ["X", "C", "V", "N", "H", "ZWNJ", "ZWJ", "M", "SM", "A", "PLACEHOLDER", "DOTTEDCIRCLE", "RS", "MPst",
    "Repha", "Ra", "CM", "Symbol", "CS", "SMPst"]
CAT = {c: i for i, c in enumerate(CATS)}
CAT["VD"] = CAT["A"]
POS = ["START", "RA_TO_BECOME_REPH", "PRE_M", "PRE_C", "BASE_C", "AFTER_MAIN", "ABOVE_C", "BEFORE_SUB", "BELOW_C",
    "AFTER_SUB", "BEFORE_POST", "POST_C", "AFTER_POST", "SMVD", "END"]

category_map = {"Other": "X", "Avagraha": "Symbol", "Bindu": "SM", "Brahmi_Joining_Number": "PLACEHOLDER",
    "Cantillation_Mark": "A", "Consonant": "C", "Consonant_Dead": "C", "Consonant_Final": "CM",
    "Consonant_Head_Letter": "C", "Consonant_Initial_Postfixed": "C", "Consonant_Killer": "M",
    "Consonant_Medial": "CM", "Consonant_Placeholder": "PLACEHOLDER", "Consonant_Preceding_Repha": "Repha",
    "Consonant_Prefixed": "X", "Consonant_Subjoined": "CM", "Consonant_Succeeding_Repha": "CM",
    "Consonant_With_Stacker": "CS", "Gemination_Mark": "SM", "Invisible_Stacker": "H", "Joiner": "ZWJ",
    "Modifying_Letter": "X", "Non_Joiner": "ZWNJ", "Nukta": "N", "Number": "PLACEHOLDER",
    "Number_Joiner": "PLACEHOLDER", "Pure_Killer": "M", "Register_Shifter": "RS", "Syllable_Modifier": "SM",
    "Tone_Letter": "X", "Tone_Mark": "N", "Virama": "H", "Visarga": "SM", "Vowel": "V",
    "Vowel_Dependent": "M", "Vowel_Independent": "V", "Reordering_Killer": "M"}
position_map = {"Not_Applicable": "END", "Left": "PRE_C", "Top": "ABOVE_C", "Bottom": "BELOW_C",
    "Right": "POST_C", "Bottom_And_Right": "POST_C", "Left_And_Right": "POST_C", "Top_And_Bottom": "BELOW_C",
    "Top_And_Bottom_And_Left": "BELOW_C", "Top_And_Bottom_And_Right": "POST_C", "Top_And_Left": "ABOVE_C",
    "Top_And_Left_And_Right": "POST_C", "Top_And_Right": "POST_C", "Overstruck": "AFTER_MAIN",
    "Visual_order_left": "PRE_M"}
category_overrides = {0x0930: "Ra", 0x09B0: "Ra", 0x09F0: "Ra", 0x0A30: "Ra", 0x0AB0: "Ra", 0x0B30: "Ra",
    0x0BB0: "Ra", 0x0C30: "Ra", 0x0CB0: "Ra", 0x0D30: "Ra", 0x0953: "SM", 0x0954: "SM", 0x0A40: "MPst",
    0x0A72: "C", 0x0A73: "C", 0x1CE2: "A", 0x1CE3: "A", 0x1CE4: "A", 0x1CE5: "A", 0x1CE6: "A", 0x1CE7: "A",
    0x1CE8: "A", 0x1CED: "A", 0xA8F2: "Symbol", 0xA8F3: "Symbol", 0xA8F4: "Symbol", 0xA8F5: "Symbol",
    0xA8F6: "Symbol", 0xA8F7: "Symbol", 0x1CE9: "Symbol", 0x1CEA: "Symbol", 0x1CEB: "Symbol",
    0x1CEC: "Symbol", 0x1CEE: "Symbol", 0x1CEF: "Symbol", 0x1CF0: "Symbol", 0x1CF1: "Symbol", 0x0A51: "M",
    0x11301: "SM", 0x11302: "SM", 0x11303: "SM", 0x1133B: "N", 0x1133C: "N", 0x0AFB: "N", 0x0B55: "N",
    0x09FC: "PLACEHOLDER", 0x0C80: "PLACEHOLDER", 0x0D04: "PLACEHOLDER", 0x25CC: "DOTTEDCIRCLE",
    0x2015: "PLACEHOLDER", 0x2022: "PLACEHOLDER", 0x25FB: "PLACEHOLDER", 0x25FC: "PLACEHOLDER",
    0x25FD: "PLACEHOLDER", 0x25FE: "PLACEHOLDER"}
position_overrides = {0x0A51: "BELOW_C", 0x0B01: "BEFORE_SUB"}

def matra_pos(u, pos, block):
    if pos == "PRE_C": return "PRE_M"
    if pos == "POST_C":
        return {"Devanagari": "AFTER_SUB", "Bengali": "AFTER_POST", "Gurmukhi": "AFTER_POST",
            "Gujarati": "AFTER_POST", "Oriya": "AFTER_POST", "Tamil": "AFTER_POST",
            "Telugu": "BEFORE_SUB" if u <= 0x0C42 else "AFTER_SUB",
            "Kannada": "BEFORE_SUB" if u < 0x0CC3 or u > 0x0CD6 else "AFTER_SUB",
            "Malayalam": "AFTER_POST"}.get(block, "AFTER_SUB")
    if pos == "ABOVE_C":
        return {"Devanagari": "AFTER_SUB", "Gurmukhi": "AFTER_POST", "Gujarati": "AFTER_SUB",
            "Oriya": "AFTER_MAIN", "Tamil": "AFTER_SUB", "Telugu": "BEFORE_SUB",
            "Kannada": "BEFORE_SUB"}.get(block, "AFTER_SUB")
    if pos == "BELOW_C":
        return {"Devanagari": "AFTER_SUB", "Bengali": "AFTER_SUB", "Gurmukhi": "AFTER_POST",
            "Gujarati": "AFTER_POST", "Oriya": "AFTER_SUB", "Tamil": "AFTER_POST", "Telugu": "BEFORE_SUB",
            "Kannada": "BEFORE_SUB", "Malayalam": "AFTER_POST"}.get(block, "AFTER_SUB")
    raise Exception(hex(u))

data = {}
for u in set(syllabic) | set(positional):
    block = blocks.get(u, "No_Block")
    if u not in ALLOWED_SINGLES and block not in ALLOWED_BLOCKS: continue
    cat = category_map[syllabic.get(u, "Other")]
    pos = positional.get(u, "Not_Applicable")
    if cat == "SM" and pos == "Not_Applicable": cat = "SMPst"
    data[u] = [cat, position_map[pos], block]
for u, c in category_overrides.items():
    old = data.get(u, ["X", "END", blocks.get(u, "No_Block")])
    data[u] = [c, old[1], blocks.get(u, "No_Block")]
for u, v in data.items():
    if v[0] not in ("CM", "SM", "RS", "H", "M", "MPst"): v[1] = "END"
for u, v in data.items():
    if v[0] in ("C", "CS", "Ra", "CM", "V", "PLACEHOLDER", "DOTTEDCIRCLE"): v[1] = "BASE_C"
    elif v[0] in ("M", "MPst"): v[1] = matra_pos(u, v[1], v[2])
    elif v[0] in ("SM", "SMPst", "A", "Symbol"): v[1] = "SMVD"
for u, p in position_overrides.items(): data[u][1] = p

ranges = []
for u in sorted(data):
    cat, pos, _ = data[u]
    if cat == "X" and pos == "END": continue
    value = CAT[cat] | POS.index(pos) << 8
    if ranges and ranges[-1][1] == u - 1 and ranges[-1][2] == value: ranges[-1][1] = u
    else: ranges.append([u, u, value])

# ---- the syllable machine
class N:                    # an NFA state
    count = 0
    def __init__(self):
        self.eps = []; self.on = {}; self.accept = None
        self.id = N.count; N.count += 1
def sym(*cats):
    a, b = N(), N()
    for c in cats: a.on.setdefault(CAT[c], []).append(b)
    return (a, b)
def seq(*parts):
    parts = [p for p in parts]
    for x, y in zip(parts, parts[1:]): x[1].eps.append(y[0])
    return (parts[0][0], parts[-1][1])
def alt(*parts):
    a, b = N(), N()
    for p in parts: a.eps.append(p[0]); p[1].eps.append(b)
    return (a, b)
def opt(p):
    a, b = N(), N(); a.eps += [p[0], b]; p[1].eps.append(b); return (a, b)
def star(p):
    a, b = N(), N(); a.eps += [p[0], b]; p[1].eps += [p[0], b]; return (a, b)
def plus(make): return seq(make(), star(make()))

# each piece is made fresh where used (an NFA fragment can be used once)
c = lambda: sym("C", "Ra")
n = lambda: seq(opt(seq(opt(sym("ZWNJ")), sym("RS"))), opt(seq(sym("N"), opt(sym("N")))))
z = lambda: sym("ZWJ", "ZWNJ")
reph = lambda: alt(seq(sym("Ra"), sym("H")), sym("Repha"))
sm = lambda: sym("SM", "SMPst")
cn = lambda: seq(c(), opt(sym("ZWJ")), opt(n()))
symbol = lambda: seq(sym("Symbol"), opt(sym("N")))
matra_group = lambda: seq(star(z()), alt(sym("M"), seq(opt(sm()), sym("MPst"))), opt(sym("N")), opt(sym("H")))
syllable_tail = lambda: seq(opt(seq(opt(z()), sm(), opt(sm()), opt(sym("ZWNJ")))), star(sym("A")))
halant_group = lambda: seq(opt(z()), sym("H"), opt(seq(sym("ZWJ"), opt(sym("N")))))
final_halant_group = lambda: alt(halant_group(), seq(sym("H"), sym("ZWNJ")))
medial_group = lambda: opt(sym("CM"))
halant_or_matra_group = lambda: alt(final_halant_group(), star(matra_group()))
complex_syllable_tail = lambda: seq(star(seq(halant_group(), cn())), medial_group(), halant_or_matra_group(), syllable_tail())
consonant_syllable = lambda: seq(opt(sym("Repha", "CS")), cn(), complex_syllable_tail())
vowel_syllable = lambda: seq(opt(reph()), sym("V"), opt(n()), alt(sym("ZWJ"), complex_syllable_tail()))
standalone_cluster = lambda: seq(alt(seq(opt(sym("Repha", "CS")), sym("PLACEHOLDER")), seq(opt(reph()), sym("DOTTEDCIRCLE"))), opt(n()), complex_syllable_tail())
symbol_cluster = lambda: seq(symbol(), syllable_tail())
broken_cluster = lambda: seq(opt(reph()), opt(n()), complex_syllable_tail())
joiner_run = lambda: seq(z(), plus(z))
other = lambda: sym(*CATS)

# the rules in order, and what each finds: 0 consonant, 1 vowel, 2 standalone,
# 3 symbol, 4 broken, 5 not Indic, 6 a run of joiners (each one alone)
RULES = [(consonant_syllable, 0), (vowel_syllable, 1), (standalone_cluster, 2), (symbol_cluster, 3),
    (lambda: sym("SMPst"), 5), (broken_cluster, 4), (joiner_run, 6), (other, 5)]
start = N()
for rank, (rule, kind) in enumerate(RULES):
    frag = rule()
    start.eps.append(frag[0])
    frag[1].accept = (rank, kind)

def closure(states):
    out = set(states); todo = list(states)
    while todo:
        s = todo.pop()
        for t in s.eps:
            if t not in out: out.add(t); todo.append(t)
    return frozenset(out)
first = closure([start])
dfa = {first: 0}; order = [first]; trans = []; accepts = []
i = 0
while i < len(order):
    S = order[i]; i += 1
    row = []
    for cat in range(len(CATS)):
        T = set()
        for s in S:
            for t in s.on.get(cat, []): T.add(t)
        if not T: row.append(0xff); continue
        T = closure(T)
        if T not in dfa: dfa[T] = len(order); order.append(T)
        row.append(dfa[T])
    trans.append(row)
    best = min((s.accept for s in S if s.accept), default=None)
    accepts.append(0 if best is None or S is first else best[1] + 1)
assert len(order) < 255

# sequences that look like another vowel: (a, b, c) with c 0 for pairs;
# a pair that starts a longer one wins (as HarfBuzz's generator has it)
invalid = []
for line in open(os.path.join(ucd, "IndicShapingInvalidCluster.txt"), encoding="utf-8"):
    line = line.split("#")[0].split(";")[0].split()
    if not line: continue
    seq = [int(x, 16) for x in line]
    if not 0x0900 <= seq[0] <= 0x0D7F: continue
    invalid.append(seq + [0] * (3 - len(seq)))
invalid = sorted(set(tuple(x) for x in invalid))
invalid = [x for x in invalid if x[2] == 0 or (x[0], x[1], 0) not in invalid]

out = ["// Written by tools/make_indic_tables.py from Unicode %s's Indic categories:" % open(os.path.join(ucd, "IndicSyllabicCategory.txt")).readline().strip("# \n"),
    "// don't edit. See text/shape.nox (Indic).", "",
    "export {", "    INDIC,", "    SYLLABLE_NEXT,", "    SYLLABLE_KIND,", "    LOOK_ALIKE,", "}", "",
    "// (first, last, category | position << 8): characters not here are X at END",
    "INDIC: [%d][3]u32 = [" % len(ranges)]
for lo, hi, v in ranges: out.append("    [0x%04x, 0x%04x, 0x%03x]," % (lo, hi, v))
out.append("];")
out.append("")
out.append("// The syllable machine: the next state from a state and a category (255: none)")
out.append("SYLLABLE_NEXT: [%d][%d]u8 = [" % (len(trans), len(CATS)))
for row in trans: out.append("    [" + ", ".join(str(x) for x in row) + "],")
out.append("];")
out.append("// what a state ends (0: nothing; else kind + 1)")
out.append("SYLLABLE_KIND: [%d]u8 = [" % len(accepts) + ", ".join(str(x) for x in accepts) + "];")
out.append("")
out.append("// what looks like another vowel: a dotted circle goes before the last (third 0: a pair)")
out.append("LOOK_ALIKE: [%d][3]u32 = [" % len(invalid))
for a, b, c in invalid: out.append("    [0x%04x, 0x%04x, 0x%04x]," % (a, b, c))
out.append("];")
open("text/indic_tables.nox", "w").write("\n".join(out) + "\n")
print(len(ranges), "ranges,", len(trans), "machine states,", len(invalid), "look-alikes")
