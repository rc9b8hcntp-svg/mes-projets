# Starts the packaged app on Windows, checks that it stays alive, takes a screenshot, then kills it
# to make sure the guard script brings the Windows taskbar back.
$ErrorActionPreference = 'Stop'
$env:ELECTRON_ENABLE_LOGGING = '1'
$exe = (Get-ChildItem 'dist\*unpacked\opensolryn.exe' | Select-Object -First 1).FullName
$app = Start-Process -FilePath $exe -PassThru -RedirectStandardError app.log -RedirectStandardOutput out.log
Start-Sleep -Seconds 30
try {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $img = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  [System.Drawing.Graphics]::FromImage($img).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $img.Save("$PWD\screenshot.png")
} catch { Write-Host "no screenshot: $_" }
$state = Join-Path $env:APPDATA 'opensolryn\taskbar-state.json'
$alive = -not $app.HasExited
$hidden = Test-Path $state
Write-Host "alive=$alive taskbarHidden=$hidden"
Get-Content app.log, out.log | Select-Object -Last 60
taskkill /F /PID $app.Id
Start-Sleep -Seconds 8
$restored = -not (Test-Path $state)
Write-Host "restoredAfterKill=$restored"
if (-not ($alive -and $hidden -and $restored)) { throw 'smoke test failed' }
if (Select-String -Path app.log, out.log -Pattern 'Uncaught|TypeError|ReferenceError|Unhandled') { throw 'errors in application log' }
