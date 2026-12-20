@echo off
REM ============================================================
REM  Deploy Peta Semarang + setting worker AI ke server Linux.
REM  Cukup jalankan file ini (dobel-klik atau ketik deploy_all.bat).
REM  Login pakai KUNCI SSH (tanpa password). Hanya password SUDO
REM  server yang diminta SEKALI saat pemasangan.
REM ============================================================
setlocal
set "HOST=mrx112@192.168.1.7"
set "KEY=%USERPROFILE%\.ssh\id_mxlinux"
set "SSHOPT=-o StrictHostKeyChecking=accept-new -o ConnectTimeout=15"
cd /d "%~dp0"

echo ============================================
echo   DEPLOY PETA SEMARANG  -^>  %HOST%
echo ============================================

echo [1/4] Mengemas file aplikasi + server...
tar czf "%TEMP%\peta.tgz" index.html css js data server setup-https.sh
if errorlevel 1 ( echo   GAGAL mengemas file. & pause & exit /b 1 )

echo [2/4] Mengirim ke server (kunci SSH, tanpa password)...
scp %SSHOPT% -i "%KEY%" "%TEMP%\peta.tgz" "%HOST%:/tmp/peta.tgz"
if errorlevel 1 ( echo   GAGAL mengirim paket. Periksa koneksi/kunci. & pause & exit /b 1 )
scp %SSHOPT% -i "%KEY%" "server\remote_setup.sh" "%HOST%:/tmp/remote_setup.sh"
if errorlevel 1 ( echo   GAGAL mengirim skrip. & pause & exit /b 1 )

echo [3/4] Normalisasi skrip di server...
ssh %SSHOPT% -i "%KEY%" "%HOST%" "tr -d '\r' < /tmp/remote_setup.sh > /tmp/rs.sh"

echo [4/4] Memasang + menyalakan worker AI di server.
echo       ^>^>^> Masukkan PASSWORD SUDO server Anda saat diminta:
ssh -t %SSHOPT% -i "%KEY%" "%HOST%" "sudo bash /tmp/rs.sh"

del "%TEMP%\peta.tgz" >nul 2>&1
echo.
echo ============================================
echo   SELESAI.
echo   Web (HTTPS): https://mrx112.tailb051db.ts.net/Peta_112/
echo   Dashboard AI terisi otomatis dalam beberapa menit.
echo ============================================
pause
