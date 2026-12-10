#!/usr/bin/env python3
"""Bettet die Oberfläche (index.html) als Byte-Array in die Exe ein."""
import sys
src, dst = sys.argv[1], sys.argv[2]
data = open(src, 'rb').read()
with open(dst, 'w') as f:
    f.write('#include <cstddef>\nextern const unsigned char UI_HTML[] = {\n')
    for i in range(0, len(data), 40):
        f.write(','.join(str(b) for b in data[i:i+40]) + ',\n')
    f.write('0};\nextern const size_t UI_HTML_LEN = %d;\n' % len(data))
