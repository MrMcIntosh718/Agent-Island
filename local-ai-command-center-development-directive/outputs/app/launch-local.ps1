$ErrorActionPreference = 'Stop'
$app = $PSScriptRoot
$url = 'http://127.0.0.1:4317/'
function Test-CommandCenter {
    try {
        $session = Invoke-RestMethod ($url + 'api/session') -TimeoutSec 2
        $state = Invoke-RestMethod ($url + 'api/state') -Headers @{Authorization="Bearer $($session.token)"} -TimeoutSec 2
        return ($state.integration.goose.enabled -eq $false -and $null -ne $state.release)
    } catch { return $false }
}
if (-not (Test-CommandCenter)) {
    if (-not (Test-Path (Join-Path $app 'dist/index.html'))) { throw 'Build the Command Center first.' }
    $node = (Get-Command node.exe -ErrorAction Stop).Source
    Start-Process -FilePath $node -ArgumentList @('--import','tsx','server/index.ts','--production') -WorkingDirectory $app -WindowStyle Hidden
    $deadline = (Get-Date).AddSeconds(20)
    while (-not (Test-CommandCenter)) {
        if ((Get-Date) -gt $deadline) { throw 'Command Center did not become ready on port 4317.' }
        Start-Sleep -Milliseconds 400
    }
}
Start-Process $url
