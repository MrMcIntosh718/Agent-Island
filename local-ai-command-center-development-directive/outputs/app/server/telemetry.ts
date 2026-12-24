import { execFile } from 'node:child_process';
let cached: { at: number; value: any } | undefined;
let pending: Promise<any> | undefined;
export function gpuTelemetry(): Promise<any> {
  if (process.platform !== 'win32')
    return Promise.resolve({
      available: false,
      reason: 'Windows WDDM counters are not available on this platform',
    });
  if (cached && Date.now() - cached.at < 15000) return Promise.resolve(cached.value);
  if (pending) return pending;
  // Fixed read-only query. No model/user text is interpolated into this command.
  const script =
    "$ErrorActionPreference='Stop'; $memory=@(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory | Select-Object Name,DedicatedUsage,SharedUsage); $engines=@(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine | Where-Object {$_.UtilizationPercentage -gt 0} | Select-Object Name,UtilizationPercentage); @{memory=$memory;engines=$engines} | ConvertTo-Json -Depth 4 -Compress";
  pending = new Promise((resolve) =>
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, shell: false, timeout: 5000, maxBuffer: 256000 },
      (error, stdout) => {
        let value;
        try {
          if (error) throw error;
          const parsed = JSON.parse(stdout.replace(/^\uFEFF/, ''));
          value = {
            available: parsed.memory.length > 0,
            source:
              'Windows WDDM performance counters via CIM; raw per-adapter memory and per-engine process samples',
            timestamp: new Date().toISOString(),
            ...parsed,
          };
          if (!value.available) value.reason = 'Driver exposed no GPU adapter memory counters';
        } catch (e) {
          value = {
            available: false,
            source: 'Windows WDDM performance counters via CIM',
            timestamp: new Date().toISOString(),
            reason: e instanceof Error ? e.message : String(e),
          };
        }
        cached = { at: Date.now(), value };
        pending = undefined;
        resolve(value);
      },
    ),
  );
  return pending;
}
