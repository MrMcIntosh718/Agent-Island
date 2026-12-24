$ErrorActionPreference = 'Stop'
$desktop = [Environment]::GetFolderPath('DesktopDirectory')
if (-not (Test-Path -LiteralPath $desktop -PathType Container)) { throw 'Windows Desktop directory unavailable.' }
$target = Join-Path $desktop 'Local AI Command Center.lnk'
if (Test-Path -LiteralPath $target) { throw 'Shortcut exists. Inspect it before replacing it.' }
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($target)
$shortcut.TargetPath = (Get-Command powershell.exe).Source
$shortcut.Arguments = '-NoProfile -File "' + (Join-Path $PSScriptRoot 'launch-local.ps1') + '"'
$shortcut.WorkingDirectory = $PSScriptRoot
$shortcut.Description = 'Launch Agent Island and its local Command Center'
$shortcut.WindowStyle = 7
$shortcut.Save()
Write-Output $target
