@echo off
title AcoustiCore-7 Vivado Judge Demo Launcher
echo Opening Vivado 2026.2 with acousticore7.xpr and all 3 Judge Waveforms...
start "" "C:\AMDDesignTools\2026.2\Vivado\bin\vivado.bat" -mode gui -source "%~dp0scripts\open_judge_waves.tcl"
