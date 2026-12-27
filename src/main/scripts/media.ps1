# Reads the current Windows media session (Spotify, browser, etc.) and prints one JSON line per second.
param([switch]$Once, [int]$ParentPid = 0, [double]$Seek = -1)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, $type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  if (-not $task.Wait(3000)) { throw 'timeout' }
  $task.Result
}
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]

$manager = $null
$lastTrack = ''
do {
  $out = @{ active = $false }
  try {
    if ($null -eq $manager) {
      $manager = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
    }
    $session = $manager.GetCurrentSession()
    if ($session) {
      if ($Seek -ge 0) {
        $null = Await ($session.TryChangePlaybackPositionAsync([long]($Seek * 10000000))) ([bool])
        exit 0
      }
      $props = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $time = $session.GetTimelineProperties()
      $playing = "$($session.GetPlaybackInfo().PlaybackStatus)" -eq 'Playing'
      $position = $time.Position.TotalSeconds
      if ($playing -and $time.LastUpdatedTime.Year -gt 2000) {
        $position += ([DateTimeOffset]::Now - $time.LastUpdatedTime).TotalSeconds
      }
      $out = @{ active = $true; title = $props.Title; artist = $props.Artist; playing = $playing
        position = [math]::Round($position, 1); duration = [math]::Round($time.EndTime.TotalSeconds, 1) }
      $track = "$($props.Title)|$($props.Artist)"
      if ($track -ne $lastTrack) {
        $out.cover = $null
        if ($props.Thumbnail) {
          try {
            $stream = Await ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
            $reader = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
            $memory = New-Object System.IO.MemoryStream
            $reader.CopyTo($memory)
            if ($memory.Length -gt 0) {
              $out.cover = 'data:image/png;base64,' + [Convert]::ToBase64String($memory.ToArray())
              $lastTrack = $track
            }
          } catch { }
        } else { $lastTrack = $track }
      }
    }
  } catch {
    $out = @{ active = $false; error = "$($_.Exception.Message)" }
    $manager = $null
  }
  [Console]::Out.WriteLine(($out | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
  if ($Once) { break }
  Start-Sleep -Milliseconds 1000
} while ($ParentPid -eq 0 -or (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue))
