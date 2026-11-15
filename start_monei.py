"""Portable/development entry point with persistent startup diagnostics."""
from pathlib import Path
import os
import runpy
import sys
import traceback
from datetime import datetime

class Tee:
    def __init__(self, terminal, log):
        self.terminal, self.log = terminal, log
    def write(self, text):
        if self.terminal:
            self.terminal.write(text)
            self.terminal.flush()
        self.log.write(text)
        self.log.flush()
        return len(text)
    def flush(self):
        if self.terminal:
            self.terminal.flush()
        self.log.flush()
    def isatty(self):
        return False

def launch():
    root = Path(__file__).resolve().parent
    os.chdir(root)
    sys.path.insert(0, str(root))
    original_stdout, original_stderr = sys.stdout, sys.stderr
    try:
        log = (root / 'inicializacao.log').open('w', encoding='utf-8')
    except OSError as exc:
        print('Nao foi possivel criar o log. Extraia o ZIP para uma pasta gravavel.')
        print(exc)
        return 1
    with log:
        try:
            sys.stdout, sys.stderr = Tee(original_stdout, log), Tee(original_stderr, log)
            print('MONEI - inicializacao em', datetime.now().isoformat(timespec='seconds'))
            print('Python:', sys.version.split()[0])
            print('Pasta:', root)
            import fastapi
            import uvicorn
            runpy.run_path(str(root / 'main.py'), run_name='__main__')
            return 0
        except KeyboardInterrupt:
            return 0
        except BaseException:
            traceback.print_exc()
            print('Falha na inicializacao. Consulte inicializacao.log nesta pasta.')
            return 1
        finally:
            sys.stdout, sys.stderr = original_stdout, original_stderr

if __name__ == '__main__':
    raise SystemExit(launch())
