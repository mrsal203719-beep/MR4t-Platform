<#
  MR4t helper — PowerShell
  Usage: .\mr4t.ps1 start | stop | restart | refresh | status
#>
param(
  [ValidateSet('start', 'stop', 'restart', 'refresh', 'status')]
  [string]$Action = 'start',
  [int]$Port = 3000,
  [string]$Url = 'http://localhost:3000'
)

function Get-Mr4tProc {
  $conns = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue
  if (-not $conns) { return @() }
  $ids = $conns | Select-Object -ExpandProperty OwningProcess -Unique
  return @($ids | ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })
}

function Stop-Mr4t {
  $procs = Get-Mr4tProc
  if ($procs.Count -eq 0) { Write-Host "MR4t: لا يوجد خادم يعمل على المنفذ $Port"; return }
  foreach ($p in $procs) {
    Write-Host "MR4t: إيقاف العملية $($p.Id) ($($p.ProcessName))"
    Stop-Process -Id $p.Id -Force
  }
}

switch ($Action) {
  'status' {
    $procs = Get-Mr4tProc
    if ($procs.Count) { Write-Host "MR4t: يعمل على $Url (PID: $(($procs.Id) -join ', '))" }
    else { Write-Host "MR4t: متوقف" }
  }
  'stop' { Stop-Mr4t }
  'start' {
    if (Get-Mr4tProc) { Write-Host "MR4t: يعمل بالفعل على $Url" }
    else { Write-Host "MR4t: بدء التشغيل..."; & node (Join-Path $PSScriptRoot 'server.js') }
  }
  'restart' {
    Stop-Mr4t
    Start-Sleep -Milliseconds 700
    Write-Host "MR4t: إعادة التشغيل..."
    & node (Join-Path $PSScriptRoot 'server.js')
  }
  'refresh' {
    Stop-Mr4t
    Start-Sleep -Milliseconds 700
    Start-Process -FilePath 'node' -ArgumentList ("`"$PSScriptRoot\server.js`"") -WorkingDirectory $PSScriptRoot -WindowStyle Hidden
    $stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    Start-Process "$Url/?mr4t=$stamp"
    Write-Host "MR4t: أُعيد تشغيل الخادم وفُتحت الصفحة بمسح الكاش: $Url"
  }
}
