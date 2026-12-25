# Chip Compass, natives Programm.  make linux | windows   (Oberfläche: build/index.html, erzeugt von ../build.py)
CXXFLAGS := -O3 -march=x86-64-v2 -fopenmp -std=c++17 -Iapp -Icore/gpu/vk -DCC_GPU   # CC_GPU: Grafikkarte (nur PC, Vulkan wird erst beim Start geladen)
SQLFLAGS := -O2 -DSQLITE_THREADSAFE=1 -DSQLITE_OMIT_LOAD_EXTENSION
MINGW    := x86_64-w64-mingw32
OBJ      := $(notdir $(patsubst %.cpp,%.o,$(wildcard app/*.cpp core/*.cpp))) ui_html.o sqlite3.o
VPATH    := app:core:build

linux: build/chip-compass
windows: build/chip-compass.exe

build/chip-compass: $(OBJ:%=build/linux/%)
	g++ -fopenmp -o $@ $^ -lpthread -ldl
build/chip-compass.exe: $(OBJ:%=build/win/%) build/win/app_res.o
	$(MINGW)-g++-posix -fopenmp -static -static-libgcc -static-libstdc++ -o $@ $^ -lws2_32 -lshell32 -liphlpapi -mwindows

build/linux/%.o: %.cpp | build/linux
	g++ $(CXXFLAGS) -MMD -c $< -o $@
build/win/%.o: %.cpp | build/win
	$(MINGW)-g++-posix $(CXXFLAGS) -MMD -c $< -o $@
build/linux/sqlite3.o: app/sqlite3.c | build/linux
	gcc $(SQLFLAGS) -c $< -o $@
build/win/sqlite3.o: app/sqlite3.c | build/win
	$(MINGW)-gcc-posix $(SQLFLAGS) -c $< -o $@
build/win/app_res.o: res_win/app.rc res_win/chip-compass.ico | build/win   # Programm-Symbol (Logo)
	$(MINGW)-windres $< -O coff -o $@
build/ui_html.cpp: build/index.html tools/embed.py
	python3 tools/embed.py $< $@
build/linux build/win:
	mkdir -p $@
clean:
	rm -rf build
.PHONY: linux windows clean
-include $(wildcard build/linux/*.d build/win/*.d)
