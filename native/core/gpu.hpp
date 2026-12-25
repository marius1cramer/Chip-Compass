// Heads-up-Solver auf der Grafikkarte (Vulkan, jeder Hersteller), nur im PC-Programm (CC_GPU).
// Gleiches Verfahren und Speicherformat wie solver.cpp: Der Baum kommt vom Solver, die Karte trainiert Regrets und Strategiesummen,
// download() holt sie in den Solver zurück. Alle Aufrufe nur vom Solver-Thread. Fehler kommen als Ausnahme (GpuNoMemory: Karte ist nur voll).
#pragma once
#include <memory>
#include <stdexcept>
#include <string>
#include "solver.hpp"

namespace pt {
struct GpuNoMemory : std::runtime_error { using std::runtime_error::runtime_error; };

class GpuRun {
 public:
  virtual ~GpuRun() {}
  virtual void iterate(int n) = 0;       // hält bei Solver::stop an
  virtual double exploitability() = 0;   // wie Solver::exploitability(), auf der Karte gerechnet
  virtual void download() = 0;           // Stand in den Solver kopieren (danach rootStrategy, rootEV … möglich)
};
// sucht eine eigenständige Grafikkarte; leer = keine geeignete
std::string gpuOpen();
void gpuClose();
// Solver mit seinem jetzigen Stand auf die Karte legen (setzt gpuOpen voraus)
std::unique_ptr<GpuRun> gpuStart(Solver& s);
}  // namespace pt
