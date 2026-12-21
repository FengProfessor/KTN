@echo off
cd /d "D:\Vibe\khongtunhi_sofl_style" || (echo [LOI] Khong mo duoc D:\Vibe\khongtunhi_sofl_style & pause & exit /b 1)
title Gemini CLI - KTN (YOLO Mode)
powershell -NoLogo -NoExit -Command "Set-Location 'D:\Vibe\khongtunhi_sofl_style'; gemini --approval-mode=yolo"
