@echo off
chcp 65001 >nul
echo ==================================================
echo   🐹 햄도쿠(HamDoku) 원클릭 GitHub 업그레이드 배포
echo ==================================================
set /p MSG="업그레이드 설명 입력 (엔터 시 기본값): "
if "%MSG%"=="" set MSG=햄도쿠 업데이트 자동 배포
powershell -ExecutionPolicy Bypass -File "%~dp0upgrade.ps1" -Message "%MSG%"
pause
