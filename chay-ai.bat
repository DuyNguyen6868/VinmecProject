@echo off
rem Nhap dup file nay de chay may chu AI tren may (doc hoa don bang mo hinh Qwen3-VL 4B, may RAM < 8 GB dung ban 2B; khong gui gi ra Internet).
rem Lan dau tu tai llama.cpp + mo hinh (~3,5 GB) neu chua co. De cua so nay mo trong luc dung app (chay.bat).
rem Ca khoa dung chung 1 may: chay-ai.bat --lan      Mo hinh khac: chay-ai.bat --model qwen3-vl-2b
cd /d "%~dp0"
where node >nul 2>nul || (echo Khong tim thay Node.js. Cai Node.js LTS tai https://nodejs.org roi chay lai. & goto :end)
node tools\ai-local.mjs serve --setup %*
:end
pause
