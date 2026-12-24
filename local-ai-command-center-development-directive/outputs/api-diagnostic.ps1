$ErrorActionPreference = 'Stop'
$testFile = 'C:\Users\Professor X\goose-test-sandbox\phase4-a39a0ceb9a0e488598995f7262b04950.txt'
$expectedHash = 'FAB486273B1AB1614D398161EBB78F820ED292E30BE0C37AD9CA3F12884B9BB8'
$reportPath = Join-Path $PSScriptRoot ('api-diagnostic-' + [guid]::NewGuid().ToString('N') + '.json')
$before = Get-FileHash -LiteralPath $testFile -Algorithm SHA256
$beforeLength = (Get-Item -LiteralPath $testFile).Length
if ($before.Hash -cne $expectedHash -or $beforeLength -ne 14) { throw 'Test artifact integrity mismatch; no requests sent.' }
$results = @()
$loaded = @()
$stop = $false
for ($round = 1; $round -le 5 -and -not $stop; $round++) {
    foreach ($uri in @('http://127.0.0.1:1235/v1/models', 'http://127.0.0.1:1235/api/v0/models')) {
        $timer = [Diagnostics.Stopwatch]::StartNew()
        try {
            $response = Invoke-WebRequest -Uri $uri -TimeoutSec 5
            $json = $response.Content | ConvertFrom-Json
            if ($uri.EndsWith('/api/v0/models')) {
                $loaded = @($json.data | Where-Object { $_.state -eq 'loaded' } | Select-Object id,state,loaded_context_length)
            }
            $results += [pscustomobject]@{round=$round;uri=$uri;observedAt=[DateTime]::UtcNow.ToString('o');status=[int]$response.StatusCode;elapsedMs=$timer.ElapsedMilliseconds;classification='current';execution='live';modelCount=@($json.data).Count}
        } catch {
            $results += [pscustomobject]@{round=$round;uri=$uri;observedAt=[DateTime]::UtcNow.ToString('o');status='BLOCKED';elapsedMs=$timer.ElapsedMilliseconds;classification='current';execution='live';error=$_.Exception.Message}
            $stop = $true
            break
        }
    }
}
$after = Get-FileHash -LiteralPath $testFile -Algorithm SHA256
$afterLength = (Get-Item -LiteralPath $testFile).Length
$report = [pscustomobject]@{checkId='runtime.api.connectivity';observedAt=[DateTime]::UtcNow.ToString('o');source='Read-only HTTP GET diagnostic';originalScript='C:\Users\Professor X\phase4-api-diagnostic.ps1 was absent; this replacement is stored in the application workspace';expected='10/10 HTTP 200 and unchanged test file';successes=@($results | Where-Object {$_.status -eq 200}).Count;attempted=$results.Count;requests=$results;loadedModels=$loaded;testFile=$testFile;lengthBefore=$beforeLength;lengthAfter=$afterLength;hashBefore=$before.Hash;hashAfter=$after.Hash;integrityUnchanged=($before.Hash -ceq $after.Hash -and $beforeLength -eq $afterLength);inferenceRequests=0;configurationChanges=0}
$report | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $reportPath -Encoding utf8
Write-Output "Evidence: $reportPath"
Write-Output "HTTP successes: $($report.successes)/10; attempted: $($report.attempted); loaded models: $($loaded.Count); integrity unchanged: $($report.integrityUnchanged)"
if ($report.successes -ne 10 -or -not $report.integrityUnchanged) { exit 1 }
