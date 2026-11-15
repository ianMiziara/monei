@echo off
title Personal Finance Analyzer
echo Iniciando Personal Finance Analyzer...
python -m pip install --upgrade pip
pip install -r requirements.txt
echo.
echo Servidor local rodando em: http://127.0.0.1:8000
echo Pressione CTRL+C para encerrar o sistema.
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
pause