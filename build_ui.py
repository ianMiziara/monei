"""Regera static/app.js a partir de static/core.js e dos módulos em static/ui/."""
from pathlib import Path

root = Path(__file__).resolve().parent
core = (root / 'static/core.js').read_text(encoding='utf-8-sig').replace('export ', '')
ui_dir = root / 'static/ui'
modules = [
    'state.js',
    'modals.js',
    'submit.js',
    'views-main.js',
    'day-line.js',
    'views-cards.js',
    'views-planning.js',
    'views-reports.js',
    'onboarding.js',
    'import.js',
    'init.js',
]
parts = [core]
for name in modules:
    parts.append((ui_dir / name).read_text(encoding='utf-8-sig'))

(root / 'static/app.js').write_text('(()=>{\n' + '\n'.join(parts) + '\n})();\n', encoding='utf-8')
print(f'Build concluído: static/app.js ({len(modules)} módulos de UI)')
