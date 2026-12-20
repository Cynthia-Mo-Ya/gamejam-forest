@echo off
setlocal
set "GODOT=D:\godot\Godot_v4.8-stable_win64.exe"
if not exist "%GODOT%" set "GODOT=godot.exe"
pushd "%~dp0"
if not exist ".godot\imported" start "" /wait "%GODOT%" --headless --editor --import --path .
start "" "%GODOT%" --editor --path . main.tscn
popd
