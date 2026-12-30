"""Write packs/base-physics/formulas/shade.json: the SH1 shade blocks (how much of a
world's starlight a body or a ring in the way takes).
Run from the repository root: python3 scripts/build-shade-blocks.py [--check]"""
import json, math, sys
OUT = "packs/base-physics/formulas/shade.json"
# Unverified until the paper search returns (1 Dec 2026): checked from memory, not at source.
WEISSTEIN = "Weisstein, E. W., Circle-Circle Intersection, MathWorld (Wolfram Research): the area of the lens two overlapping discs share, A = r^2 acos((d^2 + r^2 - R^2)/(2dr)) + R^2 acos((d^2 + R^2 - r^2)/(2dR)) - 1/2 sqrt((-d+r+R)(d+r-R)(d-r+R)(d+r+R)). Unverified: paper search out until 1 Dec 2026. https://mathworld.wolfram.com/Circle-CircleIntersection.html"
BRINKMAN = "Brinkman, A. W. and McGregor, J. 1979, Icarus 38, 479: the effect of the ring system on the solar radiation reaching the top of Saturn's atmosphere; the rings' shadow on the winter hemisphere, the light through a ring of normal optical depth tau at sun elevation B falling as exp(-tau / sin B). Unverified: paper search out until 1 Dec 2026. https://ui.adsabs.harvard.edu/abs/1979Icar...38..479B"
def inp(p, l): return {"port": p, "letter": l}

def covered(k, x):
    """Share of the target's disc (radius 1) an occulter of radius k covers with centres x apart."""
    if x >= k + 1: return 0.0
    if x <= abs(k - 1): return min(k, 1.0) ** 2
    a = max(-1.0, min(1.0, (x * x + k * k - 1) / (2 * x * k)))
    b = max(-1.0, min(1.0, (x * x + 1 - k * k) / (2 * x)))
    s = max((-x + k + 1) * (x + k - 1) * (x - k + 1) * (x + k + 1), 0.0)
    return (k * k * math.acos(a) + math.acos(b) - 0.5 * math.sqrt(s)) / math.pi

def slant(tau, mu): return math.exp(-tau / abs(mu))

atoms = []
ex = [dict(k=k, x=x, f=covered(k, x)) for (k, x) in [(38.4, 0.0), (38.4, 38.0), (0.2727, 0.5), (1.0, 1.0), (0.2727, 2.0)]]
atoms.append({"id": "sse.shade.disc_overlap", "version": "1.0.0", "cost": "trivial",
 "inputs": [inp("radius_ratio", "k"), inp("separation_ratio", "x")],
 "outputs": [inp("covered_share", "f")],
 "checks": [
  {"port": "radius_ratio", "min": 0, "finite": True, "says": "radius ratio must be zero or more, got {}"},
  {"port": "separation_ratio", "min": 0, "finite": True, "says": "separation must be zero or more, got {}"}],
 "references": [WEISSTEIN],
 "shown": "f = A_lens(k, x) / π",
 "equation": {"name": "How much of a world's disc a body in front of it covers, seen from its star",
  "formula": "a = clamp((x^2 + k^2 - 1) / (2 * x * k), -1, 1)\n"
             "b = clamp((x^2 + 1 - k^2) / (2 * x), -1, 1)\n"
             "s = max((k + 1 - x) * (x + k - 1) * (x - k + 1) * (x + k + 1), 0)\n"
             "lens = (k^2 * atan2(sqrt(1 - a^2), a) + atan2(sqrt(1 - b^2), b) - sqrt(s) / 2) / pi\n"
             "f = if x >= k + 1 then 0 else if x <= abs(k - 1) then min(k, 1)^2 else lens",
  "inputs": {"k": {"kind": "shadow.radius_ratio", "unit": "1", "name": "radius of the body in the way over the world's radius"},
             "x": {"kind": "shadow.separation_ratio", "unit": "1", "name": "distance between their centres across the line to the star, over the world's radius"}},
  "outputs": {"f": {"kind": "shadow.covered_share", "unit": "1", "name": "share of the world's sunlit disc the body covers"}},
  "source": {"text": "Weisstein, E. W., Circle-Circle Intersection, MathWorld", "url": "https://mathworld.wolfram.com/Circle-CircleIntersection.html", "where": "equation 14"},
  "explain": {"curious": "When a moon slips into its planet's shadow, or a moon passes in front of its planet, some of the starlight that would have warmed the world never arrives. How much depends only on how big the two look from the star and how far apart they are.",
   "science": "The body in the way removes the starlight falling on the part of the world's disc it covers, seen along the line to the star. The covered share is the lens two overlapping circles share, over the world's disc; the star's own size only spreads the shadow into a penumbra and leaves the light removed the same while the shadow stays on the world."},
  "examples": ex}})
ex = [dict(tau=t, mu=u, T=slant(t, u)) for (t, u) in [(1.45, 0.45), (0.7, 0.1), (0.2, 1.0), (0.0, 0.3)]]
atoms.append({"id": "sse.shade.ring_slant", "version": "1.0.0", "cost": "trivial",
 "inputs": [inp("optical_depth", "tau"), inp("sun_elevation_sine", "mu")],
 "outputs": [inp("transmission", "T")],
 "checks": [
  {"port": "optical_depth", "min": 0, "finite": True, "says": "optical depth must be zero or more, got {}"},
  {"port": "sun_elevation_sine", "min": -1, "max": 1, "finite": True, "says": "the sine of the star's height must be between -1 and 1, got {}"}],
 "references": [BRINKMAN],
 "shown": "T = e^(−τ / |sin B|)",
 "equation": {"name": "How much starlight gets through a ring on its slant path",
  "formula": "T = exp(-tau / abs(mu))",
  "inputs": {"tau": {"kind": "ring.normal_optical_depth", "unit": "1", "name": "the ring's optical depth looking straight through it"},
             "mu": {"kind": "shadow.sun_elevation_sine", "unit": "1", "name": "sine of the star's height above the ring's plane"}},
  "outputs": {"T": {"kind": "shadow.ring_transmission", "unit": "1", "name": "share of the starlight that gets through"}},
  "source": {"text": "Brinkman, A. W. and McGregor, J. 1979, Icarus 38, 479 (unverified until the paper search returns)", "url": "https://ui.adsabs.harvard.edu/abs/1979Icar...38..479B", "where": "the ring shadow on Saturn's winter hemisphere"},
  "explain": {"curious": "A ring is a thin sheet of ice and dust. When the star sits low over it, the light crosses the sheet on a long slant and much of it is stopped, so the ring throws a broad shadow across the winter half of its world.",
   "science": "Extinction through a slab of normal optical depth tau along a ray at elevation B above its plane: the slant optical depth is tau / sin B, so the transmission is exp(-tau / sin B). Light the ring scatters forward or re-emits as heat onto the world is left out (fudge SH-ringshine)."},
  "examples": ex}})
def strip(y, h):
    """Share of the unit disc between two parallel lines h either side of one y from its middle."""
    def area(t):
        t = max(-1.0, min(1.0, t))
        return t * math.sqrt(max(0.0, 1 - t * t)) + math.asin(t)
    return (area(y + h) - area(y - h)) / math.pi

ex = [dict(y=y, h=h, f=strip(y, h), tolerance=1e-09) for (y, h) in [(0.0, 1.0), (0.0, 0.5), (1.0, 0.5), (3.0, 1.0)]]
atoms.append({"id": "sse.shade.strip_overlap", "version": "1.0.0", "cost": "trivial",
 "inputs": [inp("offset_ratio", "y"), inp("half_width_ratio", "h")],
 "outputs": [inp("covered_share", "f")],
 "references": ["Halliday, D., Resnick, R. and Walker, J. 2013, Fundamentals of Physics, 10th edn, Wiley. appendix E: geometry of the circle. https://www.wiley.com/en-us/Fundamentals+of+Physics%2C+10th+Edition-p-9781118230718"],
 "shown": "f = [t √(1 − t²) + asin t] from y − h to y + h, over π",
 "equation": {"name": "How much of a star's face a band hides",
  "formula": "a = min(max(y - h, 0 - 1), 1)\nb = min(max(y + h, 0 - 1), 1)\nf = max(0, (b * sqrt(max(0, 1 - b * b)) + asin(b) - a * sqrt(max(0, 1 - a * a)) - asin(a)) / pi)",
  "inputs": {"y": {"kind": "shadow.offset_ratio", "unit": "1", "name": "how far the band's middle passes from the star's, over the star's radius"}, "h": {"kind": "shadow.half_width_ratio", "unit": "1", "name": "half the band's width there, over the star's radius"}},
  "outputs": {"f": {"kind": "shadow.covered_share", "unit": "1", "name": "share of the star's face hidden"}},
  "source": {"text": "Halliday, D., Resnick, R. and Walker, J. 2013, Fundamentals of Physics, 10th edn, Wiley. chapters 4 and 13", "url": "https://www.wiley.com/en-us/Fundamentals+of+Physics%2C+10th+Edition-p-9781118230718", "where": "appendix E: the area of a circle between two parallel lines"},
  "explain": {"curious": "A ring round a star casts a shadow only along its own plane. A world a little above that plane sees the whole star over the ring's edge.", "science": "Area of the unit disc between the lines y - h and y + h: the integral of 2 sqrt(1 - t^2), over pi."},
  "examples": ex}})
doc = {"format": "sse.formulas/1", "family": "sse.shade",
       "about": "How much of a world's starlight is taken by what passes in front of it (SH1): a body's disc covering the world's, and a ring's slant path.",
       "atoms": atoms}
text = json.dumps(doc, indent=1, ensure_ascii=True) + "\n"
if "--check" in sys.argv:
    if open(OUT).read() != text:
        sys.exit(f"{OUT} is out of date: run python3 scripts/build-shade-blocks.py")
else:
    open(OUT, "w").write(text)
