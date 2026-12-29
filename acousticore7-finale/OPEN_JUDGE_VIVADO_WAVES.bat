@echo off
title AcoustiCore-7 Vivado Judge Demo Launcher
cd /d "%~dp0"
echo Opening Vivado 2026.2 with acousticore7.xpr and all 3 Judge Waveforms...
call "C:\AMDDesignTools\2026.2\Vivado\bin\vivado.bat" -mode gui -source scripts\open_judge_waves.tcl
if errorlevel 1 pause
