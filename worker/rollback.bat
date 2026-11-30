@echo off
REM Quick rollback script for Freeroll Worker (Windows)
REM Usage: rollback.bat [node|dotnet|status|stop]

set WORKER_DIR=%~dp0
set DOTNET_WORKER_DIR=%WORKER_DIR%..\src\PokerFreerollAlert.Worker

set MODE=%~1
if "%MODE%"=="" set MODE=status

if "%MODE%"=="node" (
    echo === Rolling back to Node.js worker ===
    echo Stopping .NET worker if running...
    taskkill /F /FI "IMAGENAME eq dotnet.exe" /FI "WINDOWTITLE eq *PokerFreerollAlert.Worker*" 2>nul
    
    echo Starting Node.js worker...
    cd /d "%WORKER_DIR%"
    if not exist node_modules (
        npm ci
    )
    npm run build
    start /B npm start > worker.log 2>&1
    echo Node.js worker started
    echo Logs: type %WORKER_DIR%worker.log
    goto :eof
)

if "%MODE%"=="dotnet" (
    echo === Rolling back to .NET worker ===
    echo Stopping Node.js worker if running...
    taskkill /F /FI "IMAGENAME eq node.exe" /FI "WINDOWTITLE eq *freeroll-worker*" 2>nul
    taskkill /F /FI "IMAGENAME eq node.exe" /FI "WINDOWTITLE eq *dist/index.js*" 2>nul
    
    echo Starting .NET worker...
    cd /d "%DOTNET_WORKER_DIR%"
    start /B dotnet run --project PokerFreerollAlert.Worker.csproj > worker.log 2>&1
    echo .NET worker started
    echo Logs: type %DOTNET_WORKER_DIR%worker.log
    goto :eof
)

if "%MODE%"=="status" (
    echo === Worker Status ===
    echo.
    echo Node.js worker:
    tasklist /FI "IMAGENAME eq node.exe" /FI "WINDOWTITLE eq *freeroll-worker*" /FI "WINDOWTITLE eq *dist/index.js*" 2>nul | find "node.exe" >nul
    if %ERRORLEVEL% EQU 0 (
        echo   RUNNING
        tasklist /FI "IMAGENAME eq node.exe" /FI "WINDOWTITLE eq *freeroll-worker*" /FI "WINDOWTITLE eq *dist/index.js*"
    ) else (
        echo   STOPPED
    )
    echo.
    echo .NET worker:
    tasklist /FI "IMAGENAME eq dotnet.exe" /FI "WINDOWTITLE eq *PokerFreerollAlert.Worker*" 2>nul | find "dotnet.exe" >nul
    if %ERRORLEVEL% EQU 0 (
        echo   RUNNING
        tasklist /FI "IMAGENAME eq dotnet.exe" /FI "WINDOWTITLE eq *PokerFreerollAlert.Worker*"
    ) else (
        echo   STOPPED
    )
    goto :eof
)

if "%MODE%"=="stop" (
    echo Stopping all workers...
    taskkill /F /FI "IMAGENAME eq node.exe" /FI "WINDOWTITLE eq *freeroll-worker*" 2>nul
    taskkill /F /FI "IMAGENAME eq node.exe" /FI "WINDOWTITLE eq *dist/index.js*" 2>nul
    taskkill /F /FI "IMAGENAME eq dotnet.exe" /FI "WINDOWTITLE eq *PokerFreerollAlert.Worker*" 2>nul
    echo All workers stopped
    goto :eof
)

echo Usage: %~nx0 [node^|dotnet^|status^|stop]
echo   node   - Switch to Node.js worker
echo   dotnet - Switch to .NET worker
echo   status - Show current status
echo   stop   - Stop all workers
exit /b 1