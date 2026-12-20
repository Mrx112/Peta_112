@echo off
title Peta Jelajah Semarang 3D
cd /d "%~dp0"
where python >nul 2>nul
if %errorlevel%==0 (
  echo Membuka Peta Jelajah Semarang di http://localhost:8000
  echo Tutup jendela ini untuk menghentikan server.
  start "" http://localhost:8000/index.html
  python -m http.server 8000
) else (
  echo Python tidak ditemukan - membuka file langsung di browser.
  start "" "%~dp0index.html"
)
