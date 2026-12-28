@echo off
setlocal enabledelayedexpansion
cd /d "D:\Vibe\khongtunhi_sofl_style" || (echo [LOI] Khong mo duoc D:\Vibe\khongtunhi_sofl_style & pause & exit /b 1)

for /f "delims=" %%b in ('git rev-parse --abbrev-ref HEAD') do set "BRANCH=%%b"
if "%BRANCH%"=="" (
  echo [LOI] Khong doc duoc ten nhanh git hien tai.
  pause
  exit /b 1
)

echo === [KTN] Nhanh hien tai: %BRANCH% ===

set "HAS_UNPUSHED=0"
git rev-parse --verify "origin/%BRANCH%" >nul 2>&1
if errorlevel 1 (
  set "HAS_UNPUSHED=1"
  echo Nhanh %BRANCH% chua co tren origin - se push len origin/%BRANCH%.
) else (
  for /f %%c in ('git rev-list --count "origin/%BRANCH%..HEAD"') do set "AHEAD=%%c"
  if !AHEAD! gtr 0 (
    set "HAS_UNPUSHED=1"
    echo Co !AHEAD! commit moi chua push len origin/%BRANCH%.
  )
)

if "%HAS_UNPUSHED%"=="0" (
  echo [THONG BAO] Khong co commit moi nao can push.
  echo Hay commit dich danh cac file da sua truoc (KHONG dung git add -A vi co thu muc Microsoft/ va file cuc bo).
  echo.
  git status -sb
  pause
  endlocal
  exit /b 0
)

echo === [1/4] Kiem tra cu phap Worker ===
call npm run check:worker
if errorlevel 1 (
  echo [LOI] check:worker that bai. Dung push de bao ve KTN.
  pause
  exit /b 1
)

echo === [2/4] Kiem tra cong bao mat ===
call npm run check:security
if errorlevel 1 (
  echo [LOI] check:security that bai. Dung push de bao ve KTN.
  pause
  exit /b 1
)

echo === [3/4] Kiem tra cong tien hoa (Rule Budget + lessons.md) ===
call npm run check:evolution
if errorlevel 1 (
  echo [LOI] check:evolution that bai. Dung push de bao ve KTN.
  pause
  exit /b 1
)

echo === [4/4] Dang push len origin/%BRANCH% ===
git push -u origin "%BRANCH%"
if errorlevel 1 (
  echo [LOI] git push that bai.
  pause
  exit /b 1
)

echo.
echo [OK] Da push KTN (%BRANCH%) len GitHub thanh cong!
for /f "delims=" %%s in ('git status --porcelain') do (
  echo [CANH BAO] Van con thay doi chua commit tai may:
  git status -sb
  pause
  endlocal
  exit /b 0
)
timeout /t 3 /nobreak >nul
endlocal
