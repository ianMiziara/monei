"""Regera o JavaScript único servido ao navegador, sem dependências de módulos."""
from pathlib import Path
root = Path(__file__).resolve().parent
core = (root/'static/core.js').read_text(encoding='utf-8-sig').replace('export ', '')
ui = (root/'static/ui-source.js').read_text(encoding='utf-8-sig')
ui = ui.split('\n', 1)[1]
(root/'static/app.js').write_text('(()=>{\n' + core + '\n' + ui + '\n})();\n', encoding='utf-8')
