#extension GL_EXT_shader_16bit_storage : require
layout(local_size_x_id = 1) in;   // 64 oder 128
#define WG gl_WorkGroupSize.x
const uint WGMAX = 128;
layout(constant_id = 0) const uint MAXH = 1326;
struct Item { uint num, mem, pid, rs, crs, vs, cvs, idx; float f0, f1, f2; uint mlo, mhi, aux, p0, p1; };
layout(std430, binding = 0) readonly buffer B0 { Item items[]; };
layout(std430, binding = 1) readonly buffer B1 { uint hs[]; };        // Haende und Kartenlisten je Spieler
layout(std430, binding = 2) readonly buffer B2 { uint16_t ord[]; };   // Showdown: Reihenfolge je Board
layout(std430, binding = 3) readonly buffer B3 { uint look[]; };      // Showdown: Positionen je Board
layout(std430, binding = 4) readonly buffer B4 { uint16_t eq[]; };    // All-in: Equity-Zaehler
layout(std430, binding = 5) readonly buffer B5 { uint aux[]; };       // Chance: Karte | Gewicht
layout(std430, binding = 6) buffer B6 { float reach[]; };
layout(std430, binding = 7) buffer B7 { float val[]; };
layout(std430, binding = 8) buffer B8 { uint alive[]; };
layout(std430, binding = 9) buffer B9 { int16_t Rq[]; };
layout(std430, binding = 10) buffer B10 { int16_t Sq[]; };
layout(std430, binding = 11) buffer B11 { float scale[]; };
layout(push_constant) uniform PC {
  uint first, nT, nO;
  uint hT, hO;        // Beginn der Handdaten in hs[]: n Haende, 53 Startwerte, 2n Listenplaetze
  uint oB, oS;        // ord[]: Beginn und Schrittweite der Gegnerdaten je Board
  uint lB, lS;        // look[]: Beginn und Schrittweite der eigenen Daten je Board
  float wpos, wneg, wstrat;
};
#define ID gl_LocalInvocationID.x
Item item() { return items[first + gl_WorkGroupID.x]; }
uint c1of(uint h) { return h & 63u; }
uint c2of(uint h) { return (h >> 6) & 63u; }
int sameOf(uint h) { return int(h >> 12) - 1; }
bool inMask(Item n, uint c) { return c < 32u ? ((n.mlo >> c) & 1u) != 0u : ((n.mhi >> (c - 32u)) & 1u) != 0u; }
bool blocked(Item n, uint h) { return inMask(n, c1of(h)) || inMask(n, c2of(h)); }
int enc(float y) { return int(y + (y >= 0 ? 0.5 : -0.5)); }
