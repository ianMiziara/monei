@echo off
setlocal
title MONEI - Financas da casa
cd /d "%~dp0"
echo.
echo Iniciando MONEI...
echo Mantenha esta janela aberta enquanto usa o aplicativo.
echo.
if exist "runtime\python.exe" goto portable
if exist ".venv\Scripts\python.exe" goto environment
echo ERRO: O Python do aplicativo nao foi encontrado.
echo Extraia TODO o ZIP, incluindo a pasta runtime, antes de abrir run.bat.
echo Nao execute o run.bat diretamente de dentro do ZIP.
goto failed
:portable
"runtime\python.exe" "start_monei.py"
goto result
:environment
".venv\Scripts\python.exe" "start_monei.py"
:result
if errorlevel 1 goto failed
echo.
echo MONEI encerrado.
pause
exit /b 0
:failed
echo.
echo Nao foi possivel iniciar o MONEI.
echo Se existir, o arquivo inicializacao.log nesta pasta contem o erro.
echo Esta janela ficara aberta. Copie a mensagem acima se precisar de ajuda.
echo.
pause
exit /b 1
