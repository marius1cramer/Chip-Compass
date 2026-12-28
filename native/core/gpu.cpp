// Siehe gpu.hpp. Gerechnet wird ebenenweise: Reach von oben nach unten, Endknoten, Werte von unten nach oben.
#include "gpu.hpp"
#define VK_NO_PROTOTYPES
#include <vulkan/vulkan.h>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <unordered_map>
#include <vector>
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#else
#include <dlfcn.h>
#endif
#include "gpu/shaders.hpp"

namespace pt {
#define VKF(X) X(vkEnumeratePhysicalDevices) X(vkGetPhysicalDeviceProperties) X(vkGetPhysicalDeviceMemoryProperties) \
  X(vkGetPhysicalDeviceQueueFamilyProperties) X(vkGetPhysicalDeviceFeatures2) X(vkCreateDevice) X(vkDestroyInstance)
#define VKD(X) X(vkDestroyDevice) X(vkGetDeviceQueue) X(vkCreateBuffer) X(vkDestroyBuffer) X(vkGetBufferMemoryRequirements) X(vkAllocateMemory) \
  X(vkFreeMemory) X(vkBindBufferMemory) X(vkMapMemory) X(vkCreateShaderModule) X(vkDestroyShaderModule) X(vkCreateDescriptorSetLayout) \
  X(vkDestroyDescriptorSetLayout) X(vkCreatePipelineLayout) X(vkDestroyPipelineLayout) X(vkCreateComputePipelines) X(vkDestroyPipeline) \
  X(vkCreateDescriptorPool) X(vkDestroyDescriptorPool) X(vkAllocateDescriptorSets) X(vkUpdateDescriptorSets) X(vkCreateCommandPool) \
  X(vkDestroyCommandPool) X(vkAllocateCommandBuffers) X(vkBeginCommandBuffer) X(vkEndCommandBuffer) X(vkCmdBindPipeline) \
  X(vkCmdBindDescriptorSets) X(vkCmdPushConstants) X(vkCmdDispatch) X(vkCmdPipelineBarrier) X(vkCmdCopyBuffer) X(vkCmdFillBuffer) \
  X(vkQueueSubmit) X(vkCreateFence) X(vkDestroyFence) X(vkWaitForFences) X(vkResetFences) X(vkDeviceWaitIdle) X(vkCreatePipelineCache) X(vkDestroyPipelineCache)
#define DECL(f) static PFN_##f f;
VKF(DECL) VKD(DECL)

static void vkCheck(VkResult r, const char* what) {
  if (r == VK_SUCCESS) return;
  if (r == VK_ERROR_OUT_OF_DEVICE_MEMORY) throw GpuNoMemory("Grafikspeicher reicht nicht");
  if (r == VK_ERROR_DEVICE_LOST) throw std::runtime_error("Grafiktreiber hat die Rechnung abgebrochen");
  throw std::runtime_error(std::string(what) + " (Fehler " + std::to_string(int(r)) + ")");
}
static const uint32_t WG = 64;                     // Größe der Rechengruppen; 128 war auf einer RTX 4070 gleich schnell
static const size_t SLOT_BYTES = size_t(384) << 20;  // Arbeitsspeicher je Baumabschnitt
struct GpuInfo { VkPhysicalDevice pd; VkPhysicalDeviceProperties pr; double vramGB; bool ok; };

namespace {
struct Gpu {
  VkInstance inst = VK_NULL_HANDLE; VkDevice dev = VK_NULL_HANDLE; VkQueue q; uint32_t fam = 0; VkPipelineCache cache = VK_NULL_HANDLE;
  VkPhysicalDeviceMemoryProperties mp; VkPhysicalDeviceLimits lim;
  PFN_vkGetInstanceProcAddr gipa = nullptr;
  struct Buf { VkBuffer b = VK_NULL_HANDLE; VkDeviceMemory m = VK_NULL_HANDLE; VkDeviceSize n = 0; void* p = nullptr; };

  std::vector<GpuInfo> list() {
#ifdef _WIN32
    HMODULE h = LoadLibraryA("vulkan-1.dll");
    if (h) gipa = reinterpret_cast<PFN_vkGetInstanceProcAddr>(reinterpret_cast<void*>(GetProcAddress(h, "vkGetInstanceProcAddr")));
#else
    void* h = dlopen("libvulkan.so.1", RTLD_NOW);
    if (h) gipa = reinterpret_cast<PFN_vkGetInstanceProcAddr>(dlsym(h, "vkGetInstanceProcAddr"));
#endif
    if (!gipa) return {};
    auto ci = reinterpret_cast<PFN_vkCreateInstance>(gipa(nullptr, "vkCreateInstance"));
    VkApplicationInfo ai{VK_STRUCTURE_TYPE_APPLICATION_INFO}; ai.pApplicationName = "Chip Compass"; ai.apiVersion = VK_API_VERSION_1_1;
    VkInstanceCreateInfo ic{VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO}; ic.pApplicationInfo = &ai;
    if (!ci || ci(&ic, nullptr, &inst) != VK_SUCCESS) return {};
#define LOADI(f) f = reinterpret_cast<PFN_##f>(gipa(inst, #f));
    VKF(LOADI)
    uint32_t n = 0; vkEnumeratePhysicalDevices(inst, &n, nullptr);
    std::vector<VkPhysicalDevice> v(n); if (n) vkEnumeratePhysicalDevices(inst, &n, v.data());
    std::vector<GpuInfo> out;
    for (auto pd : v) {
      GpuInfo g{pd, {}, 0, false}; vkGetPhysicalDeviceProperties(pd, &g.pr);
      VkPhysicalDeviceMemoryProperties m; vkGetPhysicalDeviceMemoryProperties(pd, &m);
      for (uint32_t i = 0; i < m.memoryHeapCount; i++) if (m.memoryHeaps[i].flags & VK_MEMORY_HEAP_DEVICE_LOCAL_BIT) g.vramGB = std::max(g.vramGB, m.memoryHeaps[i].size / 1073741824.0);
      if (g.pr.apiVersion >= VK_API_VERSION_1_1) {
        VkPhysicalDevice16BitStorageFeatures f16{VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_16BIT_STORAGE_FEATURES};
        VkPhysicalDeviceFeatures2 f2{VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_FEATURES_2}; f2.pNext = &f16;
        vkGetPhysicalDeviceFeatures2(pd, &f2);
        g.ok = f16.storageBuffer16BitAccess && g.pr.limits.maxComputeSharedMemorySize >= 17000;
      }
      out.push_back(g);
    }
    return out;
  }
  void open(const GpuInfo& g) {
    lim = g.pr.limits; vkGetPhysicalDeviceMemoryProperties(g.pd, &mp);
    uint32_t n = 0; vkGetPhysicalDeviceQueueFamilyProperties(g.pd, &n, nullptr);
    std::vector<VkQueueFamilyProperties> qf(n); vkGetPhysicalDeviceQueueFamilyProperties(g.pd, &n, qf.data());
    int f = -1;   // eigene Rechen-Warteschlange bevorzugen, damit der Bildschirm flüssig bleibt
    for (int pass = 0; pass < 2 && f < 0; pass++)
      for (uint32_t i = 0; i < n && f < 0; i++) if ((qf[i].queueFlags & VK_QUEUE_COMPUTE_BIT) && (pass || !(qf[i].queueFlags & VK_QUEUE_GRAPHICS_BIT))) f = int(i);
    if (f < 0) throw std::runtime_error("Karte bietet keine Rechenfunktion");
    fam = uint32_t(f);
    float pr = 1; VkDeviceQueueCreateInfo qc{VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO, nullptr, 0, fam, 1, &pr};
    VkPhysicalDevice16BitStorageFeatures f16{VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_16BIT_STORAGE_FEATURES}; f16.storageBuffer16BitAccess = VK_TRUE;
    VkDeviceCreateInfo dc{VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO}; dc.pNext = &f16; dc.queueCreateInfoCount = 1; dc.pQueueCreateInfos = &qc;
    vkCheck(vkCreateDevice(g.pd, &dc, nullptr, &dev), "Karte laesst sich nicht oeffnen");
    auto gdpa = reinterpret_cast<PFN_vkGetDeviceProcAddr>(gipa(inst, "vkGetDeviceProcAddr"));
#define LOADD(f) f = reinterpret_cast<PFN_##f>(gdpa(dev, #f));
    VKD(LOADD)
    vkGetDeviceQueue(dev, fam, 0, &q);
    VkPipelineCacheCreateInfo pc{VK_STRUCTURE_TYPE_PIPELINE_CACHE_CREATE_INFO}; vkCheck(vkCreatePipelineCache(dev, &pc, nullptr, &cache), "Vulkan");   // Rechenprogramme nur einmal übersetzen
  }
  Buf buf(VkDeviceSize n, bool host) {
    Buf r; r.n = std::max<VkDeviceSize>(n, 64);
    VkBufferCreateInfo bi{VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO}; bi.size = r.n;
    bi.usage = VK_BUFFER_USAGE_STORAGE_BUFFER_BIT | VK_BUFFER_USAGE_TRANSFER_SRC_BIT | VK_BUFFER_USAGE_TRANSFER_DST_BIT;
    vkCheck(vkCreateBuffer(dev, &bi, nullptr, &r.b), "Speicher");
    VkMemoryRequirements rq; vkGetBufferMemoryRequirements(dev, r.b, &rq);
    const VkMemoryPropertyFlags H = VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT | VK_MEMORY_PROPERTY_HOST_COHERENT_BIT;
    VkMemoryPropertyFlags wish[2] = {host ? H | VK_MEMORY_PROPERTY_HOST_CACHED_BIT : VkMemoryPropertyFlags(VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT), host ? H : VkMemoryPropertyFlags(VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT)};
    VkResult res = VK_ERROR_OUT_OF_DEVICE_MEMORY;
    for (int w = 0; w < 2 && res != VK_SUCCESS; w++)
      for (uint32_t i = 0; i < mp.memoryTypeCount && res != VK_SUCCESS; i++) {
        if (!(rq.memoryTypeBits >> i & 1) || (mp.memoryTypes[i].propertyFlags & wish[w]) != wish[w]) continue;
        VkMemoryAllocateInfo ma{VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO}; ma.allocationSize = rq.size; ma.memoryTypeIndex = i;
        res = vkAllocateMemory(dev, &ma, nullptr, &r.m);
      }
    if (res != VK_SUCCESS) { vkDestroyBuffer(dev, r.b, nullptr); vkCheck(res, "Speicher"); }
    vkCheck(vkBindBufferMemory(dev, r.b, r.m, 0), "Speicher");
    if (host) vkCheck(vkMapMemory(dev, r.m, 0, VK_WHOLE_SIZE, 0, &r.p), "Speicher");
    return r;
  }
  void free(Buf& b) { if (b.b) { vkDestroyBuffer(dev, b.b, nullptr); vkFreeMemory(dev, b.m, nullptr); } b = Buf(); }
  ~Gpu() { if (dev) { vkDeviceWaitIdle(dev); if (cache) vkDestroyPipelineCache(dev, cache, nullptr); vkDestroyDevice(dev, nullptr); } if (inst) vkDestroyInstance(inst, nullptr); }
};

}  // namespace
struct GpuSolver : GpuRun {
  enum { FWD, OWN, OPP, CHANCE, FOLD, ALLIN, SHOW, AVG, BEST, MEAN, NPIPE };   // AVG und BEST oder MEAN ersetzen FWD und OWN bei exploitability()
  struct Item { uint32_t num, mem, pid, rs, crs, vs, cvs, idx; float f0, f1, f2; uint32_t mlo, mhi, aux, p0, p1; };
  struct PC { uint32_t first, nT, nO, hT, hO, oB, oS, lB, lS; float wpos, wneg, wstrat; };
  struct Pass { int pipe; uint32_t first, count; bool barrier; };   // barrier: vorher auf alles Bisherige warten
  // Abschnitt des Baums mit eigenem Regret-Speicher: [0] = oberer Teil bis zur ersten Karte, danach Gruppen von Karten-Teilbaeumen
  struct Chunk { std::vector<int> roots, nodes; size_t elems = 0; Gpu::Buf R, S; VkDescriptorSet set[2]; std::vector<Pass> down[2], up[2]; };

  Gpu& g; Solver& s; int n[2]; std::vector<Chunk> ch; std::vector<uint32_t> mem;
  Gpu::Buf bItems, bHs, bOrd, bLook, bEq[2], bAux, bReach, bVal, bAlive, bScale, stage, bRoot[2];
  VkDescriptorSetLayout dsl = VK_NULL_HANDLE; VkPipelineLayout pl = VK_NULL_HANDLE; VkPipeline pipe[NPIPE] = {};
  VkDescriptorPool dp = VK_NULL_HANDLE; VkCommandPool cp = VK_NULL_HANDLE; VkCommandBuffer cb[3]; VkFence fe[3] = {}; bool busy[3] = {false, false, false};
  PC pcT[2]; uint32_t nplayer = 0;
  int cur = 0, inCb = 0, perCb = 1; int own = OWN; bool open_ = false; std::chrono::steady_clock::time_point last;

  static bool isTerm(const Node& x) { return x.type != Node::PLAYER && x.type != Node::CHANCE; }

  GpuSolver(Gpu& g_, Solver& s_) : g(g_), s(s_) { try { setup(); } catch (...) { release(); throw; } }
  ~GpuSolver() { release(); }

  void collect(int ni, std::vector<int>& nodes, std::vector<int>* units) {
    nodes.push_back(ni); const Node& x = s.nodes_[ni];
    for (int k = 0; k < x.num; k++) { int c = s.children_[x.first + k]; if (units && x.type == Node::CHANCE) units->push_back(c); else collect(c, nodes, units); }
  }
  size_t elemsOf(const std::vector<int>& v) const { size_t e = 0; for (int i : v) if (s.nodes_[i].type == Node::PLAYER) e += size_t(s.nodes_[i].num) * n[s.nodes_[i].player]; return e; }

  void setup() {
    for (int p = 0; p < 2; p++) n[p] = int(s.h_[p].size());
    const uint32_t stride = std::max(n[0], n[1]);
    const auto& N = s.nodes_;
    // Aufteilung
    std::vector<int> units; ch.emplace_back(); ch[0].roots = {0}; collect(0, ch[0].nodes, &units);
    const size_t range = g.lim.maxStorageBufferRange;
    const size_t maxSlots = std::min<size_t>(range, SLOT_BYTES) / 4 / stride, maxElems = std::min<size_t>(range, size_t(1) << 30) / 2;
    size_t topSlots = 1, usedSlots = 0;
    for (int i : ch[0].nodes) topSlots += N[i].num;
    for (int u : units) {
      std::vector<int> v; collect(u, v, nullptr);
      size_t e = elemsOf(v);
      if (ch.size() == 1 || topSlots + usedSlots + v.size() > maxSlots || ch.back().elems + e > maxElems) { ch.emplace_back(); usedSlots = 0; }
      auto& c = ch.back(); c.roots.push_back(u); c.nodes.insert(c.nodes.end(), v.begin(), v.end()); c.elems += e; usedSlots += v.size();
    }
    ch[0].elems = elemsOf(ch[0].nodes);
    // Listen: je Spieler am Rechnen (trav) die Arbeitsschritte
    mem.assign(N.size(), 0);
    std::vector<Item> items; std::vector<uint32_t> aux; std::vector<uint32_t> rs[2], vs[2];
    std::vector<int> height(N.size(), 0);
    std::vector<uint32_t> auxAt(N.size(), 0);
    for (size_t i = N.size(); i-- > 0;) {   // Kinder haben hoehere Nummern als ihr Elternknoten
      for (int k = 0; k < N[i].num; k++) height[i] = std::max(height[i], height[s.children_[N[i].first + k]] + 1);
      if (N[i].type == Node::CHANCE) { auxAt[i] = uint32_t(aux.size()); for (int k = 0; k < N[i].num; k++) aux.push_back(uint32_t(N[i].cards[k]) | uint32_t(N[i].cw.empty() ? 1 : int(N[i].cw[k])) << 8); }
      if (N[i].type == Node::PLAYER) { nplayer++; if (N[i].num > 16) throw std::runtime_error("zu viele Aktionen"); }
    }
    uint32_t slots = 1;
    for (int t = 0; t < 2; t++) { rs[t].assign(N.size(), 0); vs[t].assign(N.size(), 0); }
    uint32_t topR[2] = {1, 1}, topV[2] = {1, 1};
    for (size_t c = 0; c < ch.size(); c++) {
      uint32_t m = 0;
      for (int i : ch[c].nodes) if (N[i].type == Node::PLAYER) { mem[i] = m; m += uint32_t(N[i].num) * n[N[i].player]; }
      for (int t = 0; t < 2; t++) {
        uint32_t r = topR[t], v = topV[t]; std::vector<int> lvl(1, 0);
        std::vector<std::vector<Item>> fw, up[3]; std::vector<Item> term[3];
        std::vector<int> od(ch[c].nodes.size(), 0);
        std::unordered_map<int, int> depth; for (int x : ch[c].roots) depth[x] = 0;
        auto put = [](std::vector<std::vector<Item>>& w, int l, const Item& it) { if (int(w.size()) <= l) w.resize(l + 1); w[l].push_back(it); };
        for (int i : ch[c].nodes) {   // Elternknoten stehen vor ihren Kindern
          const Node& x = N[i]; int d = depth[i];
          Item it{}; it.num = x.num; it.rs = rs[t][i]; it.vs = vs[t][i]; it.mlo = uint32_t(x.boardMask); it.mhi = uint32_t(x.boardMask >> 32);
          it.idx = x.board5 < 0 ? 0 : x.board5;
          const double pot = s.pot0_ + x.spent[0] + x.spent[1];
          if (isTerm(x)) {
            if (x.type == Node::FOLD) { it.f0 = float(s.val(t, x.player == t ? -x.spent[t] : s.pot0_ + x.spent[1 - t])); term[0].push_back(it); }
            else if (x.type == Node::ALLIN) { const double l = s.val(t, -x.spent[t]); it.f0 = float((s.val(t, s.pot0_ + x.spent[1 - t]) - l) / eqDen(x.board5)); it.f1 = float(-l); term[1].push_back(it); }
            else { it.f0 = float(s.val(t, s.pot0_ + x.spent[1 - t])); it.f1 = float(s.val(t, -x.spent[t])); it.f2 = float(s.val(t, pot / 2 - x.spent[t])); term[2].push_back(it); }
            continue;
          }
          const bool opp = x.type == Node::PLAYER && x.player != t;
          it.cvs = v; v += x.num;
          if (opp) { it.crs = r; r += x.num; }
          for (int k = 0; k < x.num; k++) {
            int kd = s.children_[x.first + k]; vs[t][kd] = it.cvs + k; rs[t][kd] = opp ? it.crs + k : it.rs;
            if (!(c == 0 && x.type == Node::CHANCE)) depth[kd] = d + (opp ? 1 : 0);
          }
          if (x.type == Node::CHANCE) {
            it.aux = auxAt[i]; it.p0 = !x.cw.empty(); double w = x.num; if (it.p0) { w = 0; for (float y : x.cw) w += y; } it.f0 = float(w);
            put(up[2], height[i], it);
          } else {
            it.mem = mem[i]; it.pid = x.pid;
            if (opp) { put(fw, d, it); put(up[1], height[i], it); } else put(up[0], height[i], it);
          }
        }
        if (c == 0) { topR[t] = r; topV[t] = v; }
        slots = std::max(slots, std::max(r, v));
        auto emit = [&](std::vector<Pass>& w, int p, const std::vector<Item>& x, bool& b) {
          if (x.empty()) return;
          w.push_back({p, uint32_t(items.size()), uint32_t(x.size()), b}); b = false;
          items.insert(items.end(), x.begin(), x.end());
        };
        for (auto& x : fw) { bool b = true; emit(ch[c].down[t], FWD, x, b); }
        bool b = true;
        for (int k = 0; k < 3; k++) emit(ch[c].up[t], FOLD + k, term[k], b);
        size_t H = std::max(up[0].size(), std::max(up[1].size(), up[2].size()));
        for (size_t h = 0; h < H; h++) { b = true; for (int k = 0; k < 3; k++) if (h < up[k].size()) emit(ch[c].up[t], OWN + k, up[k][h], b); }
      }
    }
    // Handdaten
    std::vector<uint32_t> hs; uint32_t hAt[2];
    for (int p = 0; p < 2; p++) {
      hAt[p] = uint32_t(hs.size());
      for (int i = 0; i < n[p]; i++) hs.push_back(uint32_t(s.h_[p][i].c1) | uint32_t(s.h_[p][i].c2) << 6 | uint32_t(s.same_[p][i] + 1) << 12);
      uint32_t a = 0; for (int c = 0; c < 52; c++) { hs.push_back(a); a += uint32_t(s.cardHands_[p][c].size()); } hs.push_back(a);
      for (int c = 0; c < 52; c++) for (int i : s.cardHands_[p][c]) hs.push_back(i);
    }
    // Showdown-Daten je Board
    const size_t nb = s.b5_.size(); const uint32_t oS[2] = {uint32_t(3 * n[0] + 54), uint32_t(3 * n[1] + 54)}, oStep = oS[0] + oS[1], lStep = 2 * (n[0] + n[1]);
    std::vector<uint16_t> ord(nb * oStep, 0); std::vector<uint32_t> look(nb * lStep, 0xFFFFFFFFu);
    #pragma omp parallel for schedule(dynamic, 8)
    for (int b = 0; b < int(nb); b++)
      for (int p = 0; p < 2; p++) {
        const auto& O = s.b5_[b].sorted[p]; const auto& T = s.b5_[b].sorted[1 - p]; const uint32_t m = uint32_t(O.size());
        uint16_t* o = ord.data() + size_t(b) * oStep + (p ? oS[0] : 0); std::vector<uint16_t> li[52];
        o[0] = uint16_t(m);
        for (uint32_t k = 0; k < m; k++) { o[1 + k] = O[k].idx; li[O[k].c1].push_back(uint16_t(k)); li[O[k].c2].push_back(uint16_t(k)); }
        uint32_t a = 0; for (int c = 0; c < 52; c++) { o[1 + n[p] + c] = uint16_t(a); for (uint16_t k : li[c]) o[54 + n[p] + a++] = O[k].idx; } o[1 + n[p] + 52] = uint16_t(a);
        uint32_t* l = look.data() + size_t(b) * lStep + (p ? 0 : 2 * n[0]);   // Daten des anderen Spielers (1 - p)
        uint32_t lo = 0, hi = 0;
        for (const auto& t : T) {
          while (lo < m && O[lo].rk < t.rk) lo++;
          while (hi < m && O[hi].rk <= t.rk) hi++;
          auto pos = [&](int c, uint32_t x) { return uint32_t(std::lower_bound(li[c].begin(), li[c].end(), uint16_t(x)) - li[c].begin()); };
          l[2 * t.idx] = lo | hi << 11;
          l[2 * t.idx + 1] = pos(t.c1, lo) | pos(t.c1, hi) << 6 | pos(t.c2, lo) << 12 | pos(t.c2, hi) << 18;
        }
      }
    for (int t = 0; t < 2; t++) {
      int o = 1 - t; PC& p = pcT[t]; p = PC{};
      p.nT = n[t]; p.nO = n[o]; p.hT = hAt[t]; p.hO = hAt[o]; p.oB = o ? oS[0] : 0; p.oS = oStep; p.lB = t ? 2 * n[0] : 0; p.lS = lStep;
    }
    // Speicher auf der Karte
    VkCommandPoolCreateInfo ci{VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO}; ci.flags = VK_COMMAND_POOL_CREATE_RESET_COMMAND_BUFFER_BIT; ci.queueFamilyIndex = g.fam;
    vkCheck(vkCreateCommandPool(g.dev, &ci, nullptr, &cp), "Vulkan");
    VkCommandBufferAllocateInfo ca{VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO}; ca.commandPool = cp; ca.level = VK_COMMAND_BUFFER_LEVEL_PRIMARY; ca.commandBufferCount = 3;
    vkCheck(vkAllocateCommandBuffers(g.dev, &ca, cb), "Vulkan");
    VkFenceCreateInfo fi{VK_STRUCTURE_TYPE_FENCE_CREATE_INFO}; for (auto& f : fe) vkCheck(vkCreateFence(g.dev, &fi, nullptr, &f), "Vulkan");
    stage = g.buf(size_t(32) << 20, true);
    bItems = mk(items); bHs = mk(hs); bOrd = mk(ord); bLook = mk(look); bAux = mk(aux);
    for (int t = 0; t < 2; t++) {
      std::vector<uint16_t> e;
      for (size_t k = 0; k < s.eqMask_.size(); k++) for (float x : s.eqMat_[t][k]) e.push_back(uint16_t(std::lround(x * eqDen(int(k)))));
      bEq[t] = mk(e);
      std::vector<float> w; for (auto& h : s.h_[1 - t]) w.push_back(h.w);
      bRoot[t] = mk(w);
    }
    bReach = dev(size_t(slots) * stride * 4); bVal = dev(size_t(slots) * stride * 4); bAlive = dev(size_t(slots) * 4); bScale = dev(size_t(nplayer) * 8);
    for (auto& c : ch) { c.R = dev(c.elems * 2); c.S = dev(c.elems * 2); }
    // Vulkan-Objekte
    std::vector<VkDescriptorSetLayoutBinding> bd(12); for (uint32_t i = 0; i < 12; i++) bd[i] = {i, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VK_SHADER_STAGE_COMPUTE_BIT, nullptr};
    VkDescriptorSetLayoutCreateInfo li{VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO}; li.bindingCount = 12; li.pBindings = bd.data();
    vkCheck(vkCreateDescriptorSetLayout(g.dev, &li, nullptr, &dsl), "Vulkan");
    VkPushConstantRange pr{VK_SHADER_STAGE_COMPUTE_BIT, 0, sizeof(PC)};
    VkPipelineLayoutCreateInfo lc{VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO}; lc.setLayoutCount = 1; lc.pSetLayouts = &dsl; lc.pushConstantRangeCount = 1; lc.pPushConstantRanges = &pr;
    vkCheck(vkCreatePipelineLayout(g.dev, &lc, nullptr, &pl), "Vulkan");
    struct { const unsigned char* p; size_t n; } code[NPIPE] = {{spv_fwd, sizeof spv_fwd}, {spv_own, sizeof spv_own}, {spv_opp, sizeof spv_opp}, {spv_chance, sizeof spv_chance},
      {spv_fold, sizeof spv_fold}, {spv_allin, sizeof spv_allin}, {spv_show, sizeof spv_show},
      {spv_avg, sizeof spv_avg}, {spv_best, sizeof spv_best}, {spv_mean, sizeof spv_mean}};
    uint32_t sc[2] = {(stride + 127) / 128 * 128, WG};   // gerundet: so passen die übersetzten Programme für viele Spots
    VkSpecializationMapEntry me[2] = {{0, 0, 4}, {1, 4, 4}}; VkSpecializationInfo si{2, me, 8, sc};
    for (int k = 0; k < NPIPE; k++) {
      VkShaderModuleCreateInfo mc{VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO}; mc.codeSize = code[k].n; mc.pCode = reinterpret_cast<const uint32_t*>(code[k].p);
      VkShaderModule sm; vkCheck(vkCreateShaderModule(g.dev, &mc, nullptr, &sm), "Vulkan");
      VkComputePipelineCreateInfo pc{VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO}; pc.layout = pl;
      pc.stage = {VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, nullptr, 0, VK_SHADER_STAGE_COMPUTE_BIT, sm, "main", &si};
      VkResult r = vkCreateComputePipelines(g.dev, g.cache, 1, &pc, nullptr, &pipe[k]);
      vkDestroyShaderModule(g.dev, sm, nullptr); vkCheck(r, "Rechenprogramm");
    }
    VkDescriptorPoolSize ps{VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, uint32_t(24 * ch.size())};
    VkDescriptorPoolCreateInfo pi{VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO}; pi.maxSets = uint32_t(2 * ch.size()); pi.poolSizeCount = 1; pi.pPoolSizes = &ps;
    vkCheck(vkCreateDescriptorPool(g.dev, &pi, nullptr, &dp), "Vulkan");
    for (auto& c : ch) for (int t = 0; t < 2; t++) {
      VkDescriptorSetAllocateInfo ai{VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO}; ai.descriptorPool = dp; ai.descriptorSetCount = 1; ai.pSetLayouts = &dsl;
      vkCheck(vkAllocateDescriptorSets(g.dev, &ai, &c.set[t]), "Vulkan");
      const Gpu::Buf* bs[12] = {&bItems, &bHs, &bOrd, &bLook, &bEq[t], &bAux, &bReach, &bVal, &bAlive, &c.R, &c.S, &bScale};
      VkDescriptorBufferInfo bi[12]; VkWriteDescriptorSet w[12];
      for (uint32_t i = 0; i < 12; i++) {
        if (bs[i]->n > range) throw std::runtime_error("Spot zu gross fuer diese Karte");
        bi[i] = {bs[i]->b, 0, VK_WHOLE_SIZE}; w[i] = {VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, nullptr, c.set[t], i, 0, 1, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, nullptr, &bi[i], nullptr};
      }
      vkUpdateDescriptorSets(g.dev, 12, w, 0, nullptr);
    }
    upload();
  }
  int eqDen(int k) const { return __builtin_popcountll(s.eqMask_[k]) == 4 ? 88 : 1980; }
  Gpu::Buf dev(size_t b) { return g.buf(b, false); }
  template <class T> Gpu::Buf mk(const std::vector<T>& v) {
    Gpu::Buf b = dev(v.size() * sizeof(T));
    try { for (size_t o = 0, N = v.size() * sizeof(T); o < N; o += stage.n) { size_t k = std::min<size_t>(stage.n, N - o); std::memcpy(stage.p, reinterpret_cast<const char*>(v.data()) + o, k); copy(stage.b, 0, b.b, o, k); } }
    catch (...) { g.free(b); throw; }
    return b;
  }
  void release() {
    if (!g.dev) return;
    vkDeviceWaitIdle(g.dev);
    if (dp) vkDestroyDescriptorPool(g.dev, dp, nullptr);
    for (auto p : pipe) if (p) vkDestroyPipeline(g.dev, p, nullptr);
    if (pl) vkDestroyPipelineLayout(g.dev, pl, nullptr);
    if (dsl) vkDestroyDescriptorSetLayout(g.dev, dsl, nullptr);
    for (auto f : fe) if (f) vkDestroyFence(g.dev, f, nullptr);
    if (cp) vkDestroyCommandPool(g.dev, cp, nullptr);
    for (auto* b : {&bItems, &bHs, &bOrd, &bLook, &bEq[0], &bEq[1], &bAux, &bReach, &bVal, &bAlive, &bScale, &stage, &bRoot[0], &bRoot[1]}) g.free(*b);
    for (auto& c : ch) { g.free(c.R); g.free(c.S); }
  }

  // ---- Befehle ----
  VkCommandBuffer cmd() {
    if (!open_) {
      wait(cur);
      VkCommandBufferBeginInfo bi{VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO}; bi.flags = VK_COMMAND_BUFFER_USAGE_ONE_TIME_SUBMIT_BIT;
      vkCheck(vkBeginCommandBuffer(cb[cur], &bi), "Vulkan"); open_ = true; inCb = 0;
      barrier();
    }
    return cb[cur];
  }
  void barrier() {
    VkMemoryBarrier b{VK_STRUCTURE_TYPE_MEMORY_BARRIER}; const auto A = VK_ACCESS_SHADER_READ_BIT | VK_ACCESS_SHADER_WRITE_BIT | VK_ACCESS_TRANSFER_READ_BIT | VK_ACCESS_TRANSFER_WRITE_BIT;
    b.srcAccessMask = A; b.dstAccessMask = A; const auto S = VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT | VK_PIPELINE_STAGE_TRANSFER_BIT;
    vkCmdPipelineBarrier(cb[cur], S, S, 0, 1, &b, 0, nullptr, 0, nullptr);
  }
  void wait(int k) {
    if (!busy[k]) return;
    vkCheck(vkWaitForFences(g.dev, 1, &fe[k], VK_TRUE, 30000000000ull), "Karte antwortet nicht"); vkCheck(vkResetFences(g.dev, 1, &fe[k]), "Vulkan"); busy[k] = false;
  }
  void submit() {
    if (!open_) return;
    vkCheck(vkEndCommandBuffer(cb[cur]), "Vulkan");
    VkSubmitInfo si{VK_STRUCTURE_TYPE_SUBMIT_INFO}; si.commandBufferCount = 1; si.pCommandBuffers = &cb[cur];
    vkCheck(vkQueueSubmit(g.q, 1, &si, fe[cur]), "Rechnung"); busy[cur] = true; open_ = false; cur = (cur + 1) % 3;
  }
  void finish() { submit(); for (int k = 0; k < 3; k++) wait((cur + k) % 3); }   // aelteste zuerst
  void copy(VkBuffer a, size_t ao, VkBuffer b, size_t bo, size_t k) { VkBufferCopy c{ao, bo, k}; vkCmdCopyBuffer(cmd(), a, b, 1, &c); finish(); }

  void passes(const std::vector<Pass>& v, Chunk& c, int t) {
    VkCommandBuffer b = cmd(); PC p = pcT[t];
    const double T = std::max(1, s.t_);   // Gewichte wie in Solver::iterate
    p.wpos = float(std::pow(T, 1.5) / (std::pow(T, 1.5) + 1)); p.wneg = 0.5f; p.wstrat = float(std::pow((T - 1) / T, 4.0));
    vkCmdBindDescriptorSets(b, VK_PIPELINE_BIND_POINT_COMPUTE, pl, 0, 1, &c.set[t], 0, nullptr);
    for (auto& x : v) {
      if (x.barrier) barrier();
      vkCmdBindPipeline(b, VK_PIPELINE_BIND_POINT_COMPUTE, pipe[x.pipe == OWN ? own : x.pipe == FWD && own != OWN ? AVG : x.pipe]);
      const uint32_t lim = g.lim.maxComputeWorkGroupCount[0];
      for (uint32_t o = 0; o < x.count; o += lim) {
        p.first = x.first + o; vkCmdPushConstants(b, pl, VK_SHADER_STAGE_COMPUTE_BIT, 0, sizeof p, &p);
        vkCmdDispatch(b, std::min(lim, x.count - o), x.pipe == ALLIN ? (p.nT + WG - 1) / WG : 1, 1);
      }
    }
  }
  // nach jedem Abschnitt: abschicken, sobald genug fuer ~40 ms zusammen ist (sonst bricht Windows zu lange Rechnungen ab)
  void unit() {
    if (++inCb < perCb) return;
    submit(); wait(cur);
    auto now = std::chrono::steady_clock::now(); double ms = std::chrono::duration<double, std::milli>(now - last).count(); last = now;
    if (ms < 20) perCb = std::min(perCb * 2, 4096); else if (ms > 80) perCb = std::max(1, perCb / 2);
  }
  // ein Durchgang für Spieler t; Ergebnis je Hand steht danach vorn in bVal
  void sweep(int t) {
    VkCommandBuffer b = cmd(); barrier();
    VkBufferCopy c{0, 0, size_t(n[1 - t]) * 4}; vkCmdCopyBuffer(b, bRoot[t].b, bReach.b, 1, &c); vkCmdFillBuffer(b, bAlive.b, 0, 4, 1); barrier();
    passes(ch[0].down[t], ch[0], t);
    for (size_t x = 1; x < ch.size(); x++) { passes(ch[x].down[t], ch[x], t); passes(ch[x].up[t], ch[x], t); unit(); }
    passes(ch[0].up[t], ch[0], t); unit();
  }
  void iterate(int k) override {
    last = std::chrono::steady_clock::now(); own = OWN;
    static int fail = getenv("CC_GPU_FAIL") ? atoi(getenv("CC_GPU_FAIL")) : 0;   // nur für Tests: n-ter Aufruf schlägt fehl
    if (fail > 0 && --fail == 0) throw std::runtime_error("Testfehler");
    while (k-- > 0 && !s.stop) { s.t_++; for (int t = 0; t < 2; t++) sweep(t); }
    finish();
  }
  double exploitability() override {
    double pairW = 0;
    for (auto& a : s.h_[0]) for (auto& b : s.h_[1]) if (a.c1 != b.c1 && a.c1 != b.c2 && a.c2 != b.c1 && a.c2 != b.c2) pairW += double(a.w) * b.w;
    if (pairW <= 0) return 0;
    last = std::chrono::steady_clock::now();
    // Summe der Werte beider Spieler: mit bester Antwort (BEST) oder mit der eigenen Durchschnittsstrategie (MEAN)
    auto total = [&](int pass) {
      double v = 0; own = pass;
      for (int t = 0; t < 2; t++) {
        sweep(t); finish(); copy(bVal.b, 0, stage.b, 0, size_t(n[t]) * 4);
        const float* o = static_cast<const float*>(stage.p); for (int i = 0; i < n[t]; i++) v += double(s.h_[t][i].w) * o[i];
      }
      own = OWN;
      return v / pairW;
    };
    const double best = total(BEST);
    return (best - (s.hasUtil() ? total(MEAN) : s.pot0_)) / 2 / s.pot0_ * 100;   // ohne ICM ist die Summe immer der Pot
  }
  // Regrets und Strategiesummen: vom Solver auf die Karte (neu oder nach einer Pause) und zurück
  void upload() {
    if (s.t_ == 0) {
      for (auto& c : ch) { vkCmdFillBuffer(cmd(), c.R.b, 0, VK_WHOLE_SIZE, 0); vkCmdFillBuffer(cmd(), c.S.b, 0, VK_WHOLE_SIZE, 0); }
      vkCmdFillBuffer(cmd(), bScale.b, 0, VK_WHOLE_SIZE, 0); finish(); return;
    }
    move(true);
  }
  void download() override { move(false); }
  void move(bool up) {
    auto tr = [&](VkBuffer b, size_t N, void* host) {
      char* h = static_cast<char*>(host);
      for (size_t o = 0; o < N; o += stage.n) {
        const size_t k = std::min<size_t>(stage.n, N - o);
        if (up) { std::memcpy(stage.p, h + o, k); copy(stage.b, 0, b, o, k); } else { copy(b, o, stage.b, 0, k); std::memcpy(h + o, stage.p, k); }
      }
    };
    tr(bScale.b, size_t(nplayer) * 8, s.scale_.data());
    std::vector<int16_t> tmp;
    for (auto& c : ch) for (int w = 0; w < 2; w++) {
      tmp.resize(c.elems); int16_t* own = (w ? s.ssum_ : s.regret_).data();
      auto each = [&](bool toTmp) {
        for (int i : c.nodes) { const Node& x = s.nodes_[i]; if (x.type != Node::PLAYER) continue;
          const size_t k = size_t(x.num) * n[x.player] * 2; if (toTmp) std::memcpy(tmp.data() + mem[i], own + x.mem, k); else std::memcpy(own + x.mem, tmp.data() + mem[i], k); }
      };
      if (up) each(true);
      tr(w ? c.S.b : c.R.b, c.elems * 2, tmp.data());
      if (!up) each(false);
    }
  }
};

static std::unique_ptr<Gpu> g_gpu;
std::string gpuOpen() {
  g_gpu.reset(); auto g = std::make_unique<Gpu>();
  // Nur eigenständige Karten: eine im Prozessor eingebaute teilt sich Speicher und Leistung mit ihm und ist nicht gemessen
  const VkPhysicalDeviceType want = getenv("CC_GPU_SOFT") ? VK_PHYSICAL_DEVICE_TYPE_CPU : VK_PHYSICAL_DEVICE_TYPE_DISCRETE_GPU;   // CC_GPU_SOFT: nur für Tests
  const GpuInfo* best = nullptr; auto L = g->list();
  for (auto& x : L) if (x.ok && x.pr.deviceType == want && (!best || x.vramGB > best->vramGB)) best = &x;
  if (!best) return "";
  g->open(*best); g_gpu = std::move(g);
  return best->pr.deviceName;
}
void gpuClose() { g_gpu.reset(); }
std::unique_ptr<GpuRun> gpuStart(Solver& s) {
  if (!g_gpu) throw std::runtime_error("Karte nicht bereit");
  return std::unique_ptr<GpuRun>(new GpuSolver(*g_gpu, s));
}
}  // namespace pt
