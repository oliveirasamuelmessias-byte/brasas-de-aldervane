#!/usr/bin/env python3
"""Gera assets/models.js a partir dos .glb em assets/glb/.
Rode de novo sempre que trocar ou acrescentar um modelo:  python3 tools/embutir-modelos.py
"""
import base64, os, json
here = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(here, '..', 'assets', 'glb')
out = os.path.join(here, '..', 'assets', 'models.js')
models = {}
for f in sorted(os.listdir(src)):
    if f.lower().endswith('.glb'):
        with open(os.path.join(src, f), 'rb') as fh:
            models[os.path.splitext(f)[0]] = base64.b64encode(fh.read()).decode('ascii')
with open(out, 'w', encoding='utf-8') as fh:
    fh.write('// Gerado por tools/embutir-modelos.py. Modelos GLB em base64.\n')
    fh.write('window.MODELS_B64 = ' + json.dumps(models, indent=0) + ';\n')
print('modelos:', ', '.join(models), '->', os.path.getsize(out), 'bytes')
