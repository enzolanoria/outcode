<#
.SYNOPSIS
    Validates and starts Outcode's HTTPS LAN Multiplayer stack without modifying OS firewall or security settings.

.DESCRIPTION
    Loads apps/web/.env.lan, validates fail-closed Phase 2 deployment configuration (including HTTPS-only
    BETTER_AUTH_URL and loopback-only Piston), checks optional DuckDNS A-record sync, verifies Piston
    sandbox health, prints read-only manual Windows Firewall guidance, and runs:
      - @outcode/realtime (loopback 127.0.0.1:4001)
      - @outcode/worker   (no inbound listening port)
      - @outcode/web      (loopback 127.0.0.1:3000)
      - Optional local Caddy reverse proxy terminating TLS 1.3 on a single LAN HTTPS port

    Press Ctrl+C to shut down all spawned services gracefully.

.PARAMETER CheckOnly
    Run read-only validation, DNS lookup and the configured Piston health check.
    Skip DuckDNS updates and service startup.
#>
[CmdletBinding()]
param(
    [string]$EnvFile = "apps/web/.env.lan",
    [string]$Caddyfile = "infra/lan/Caddyfile",
    [string]$CaddyBinary = "caddy",
    [switch]$SkipCaddy,
    [switch]$CheckOnly
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$ResolvedEnvFile = if ([System.IO.Path]::IsPathRooted($EnvFile)) { $EnvFile } else { Join-Path $RepoRoot $EnvFile }
$ResolvedCaddyfile = if ([System.IO.Path]::IsPathRooted($Caddyfile)) { $Caddyfile } else { Join-Path $RepoRoot $Caddyfile }

function Write-Step([string]$Message) {
    Write-Host "[outcode-lan] $Message" -ForegroundColor Cyan
}

function Write-Ok([string]$Message) {
    Write-Host "[outcode-lan] OK: $Message" -ForegroundColor Green
}

function Write-Warn([string]$Message) {
    Write-Host "[outcode-lan] WARN: $Message" -ForegroundColor Yellow
}

function Fail-Closed([string]$Message) {
    Write-Host "[outcode-lan] ERROR: $Message" -ForegroundColor Red
    exit 1
}

function Parse-DotEnv([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) {
        Fail-Closed "LAN env file not found at '$Path'. Copy apps/web/.env.lan.example to apps/web/.env.lan and configure real values first."
    }
    $map = @{}
    foreach ($rawLine in Get-Content -LiteralPath $Path) {
        $line = $rawLine.Trim()
        if (-not $line -or $line.StartsWith("#")) { continue }
        $idx = $line.IndexOf("=")
        if ($idx -lt 1) { continue }
        $key = $line.Substring(0, $idx).Trim()
        $value = $line.Substring($idx + 1).Trim()
        if (
            ($value.StartsWith('"') -and $value.EndsWith('"') -and $value.Length -ge 2) -or
            ($value.StartsWith("'") -and $value.EndsWith("'") -and $value.Length -ge 2)
        ) {
            $value = $value.Substring(1, $value.Length - 2)
        }
        $map[$key] = $value
    }
    return $map
}

function Test-LoopbackHost([string]$HostName) {
    $lower = $HostName.ToLowerInvariant()
    return ($lower -eq "127.0.0.1" -or $lower -eq "localhost" -or $lower -eq "[::1]" -or $lower -eq "::1")
}

function Test-PrivateIPv4([string]$Ip) {
    if ($Ip -match "^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$") { return $true }
    if ($Ip -match "^192\.168\.\d{1,3}\.\d{1,3}$") { return $true }
    if ($Ip -match "^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$") { return $true }
    return $false
}

function Get-DetectedLanIPv4 {
    try {
        $candidates = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
            Where-Object {
                $_.IPAddress -and
                (Test-PrivateIPv4 $_.IPAddress) -and
                $_.InterfaceAlias -notmatch "Loopback|vEthernet|WSL|Hyper-V|Multipass|VirtualBox|VMware|Tailscale"
            } |
            Sort-Object -Property @{ Expression = { if ($_.InterfaceAlias -match "Wi-Fi|WLAN") { 0 } else { 1 } } }, InterfaceMetric)
        if ($candidates.Count -gt 0) {
            return $candidates[0].IPAddress
        }
    } catch {
        # Fallback if Get-NetIPAddress is unavailable.
    }
    return $null
}

function Get-EnvVal([hashtable]$Map, [string]$Key, [string]$Default = "") {
    if ($Map.ContainsKey($Key) -and -not [string]::IsNullOrWhiteSpace($Map[$Key])) {
        return $Map[$Key].Trim()
    }
    $existing = [Environment]::GetEnvironmentVariable($Key)
    if (-not [string]::IsNullOrWhiteSpace($existing)) {
        return $existing.Trim()
    }
    return $Default
}

Write-Step "Loading configuration from $ResolvedEnvFile"
$envMap = Parse-DotEnv $ResolvedEnvFile

# 1. Fail-closed configuration validation
$deploymentMode = (Get-EnvVal $envMap "OUTCODE_DEPLOYMENT_MODE").ToLowerInvariant()
if ($deploymentMode -ne "lan_multiplayer") {
    Fail-Closed "OUTCODE_DEPLOYMENT_MODE must be 'lan_multiplayer' (found '$deploymentMode')."
}

$betterAuthUrl = Get-EnvVal $envMap "BETTER_AUTH_URL"
try {
    $parsedAuthUri = [System.Uri]$betterAuthUrl
} catch {
    Fail-Closed "BETTER_AUTH_URL is invalid: '$betterAuthUrl'."
}
if ($parsedAuthUri.Scheme -ne "https") {
    Fail-Closed "BETTER_AUTH_URL must use https:// in lan_multiplayer mode (plain HTTP LAN is rejected because handoff codes and session cookies would be exposed on Wi-Fi)."
}
if ($parsedAuthUri.AbsolutePath -ne "/" -or -not [string]::IsNullOrEmpty($parsedAuthUri.Query)) {
    Fail-Closed "BETTER_AUTH_URL must be a pure origin without path or query string."
}

$httpsPort = if ($parsedAuthUri.IsDefaultPort) { 443 } else { $parsedAuthUri.Port }
$lanHostname = $parsedAuthUri.Host

foreach ($secretKey in @("BETTER_AUTH_SECRET", "REALTIME_TOKEN_SECRET", "LAN_HANDOFF_PEPPER")) {
    $secretVal = Get-EnvVal $envMap $secretKey
    if ($secretVal.Length -lt 32) {
        Fail-Closed "$secretKey must be at least 32 characters."
    }
}

$databaseUrl = Get-EnvVal $envMap "DATABASE_URL"
if ([string]::IsNullOrWhiteSpace($databaseUrl)) {
    Fail-Closed "DATABASE_URL must be configured (use outcode_lan_host role, never postgres owner)."
}

$realtimeDbUrl = Get-EnvVal $envMap "LAN_SESSION_DATABASE_URL" $databaseUrl
$publicExec = (Get-EnvVal $envMap "EXECUTION_PUBLIC_ENABLED" "false").ToLowerInvariant()
if ($publicExec -ne "false") {
    Fail-Closed "EXECUTION_PUBLIC_ENABLED must be 'false' in lan_multiplayer mode."
}

$execEngine = (Get-EnvVal $envMap "EXECUTION_ENGINE" "disabled").ToLowerInvariant()
if ($execEngine -eq "mock") {
    Fail-Closed "EXECUTION_ENGINE=mock is forbidden in lan_multiplayer mode."
}

$pistonUrl = Get-EnvVal $envMap "PISTON_URL"
$pistonToken = Get-EnvVal $envMap "PISTON_AUTH_TOKEN"
if ($execEngine -eq "piston") {
    if ([string]::IsNullOrWhiteSpace($pistonUrl)) {
        Fail-Closed "PISTON_URL is required when EXECUTION_ENGINE=piston."
    }
    try {
        $parsedPistonUri = [System.Uri]$pistonUrl
    } catch {
        Fail-Closed "PISTON_URL is malformed: '$pistonUrl'."
    }
    if (-not (Test-LoopbackHost $parsedPistonUri.Host)) {
        Fail-Closed "PISTON_URL must bind to loopback (127.0.0.1 / localhost) via the isolated VM tunnel. Refusing non-loopback PISTON_URL '$pistonUrl'."
    }
    if ($pistonToken.Length -lt 32) {
        Fail-Closed "PISTON_AUTH_TOKEN must be at least 32 characters when EXECUTION_ENGINE=piston."
    }
}

$webBindHost = Get-EnvVal $envMap "WEB_BIND_HOST" "127.0.0.1"
$webPort = [int](Get-EnvVal $envMap "WEB_PORT" "3000")
$realtimeHost = Get-EnvVal $envMap "REALTIME_HOST" "127.0.0.1"
$realtimePort = [int](Get-EnvVal $envMap "REALTIME_PORT" "4001")

if (-not (Test-LoopbackHost $webBindHost) -or -not (Test-LoopbackHost $realtimeHost)) {
    Fail-Closed "WEB_BIND_HOST ($webBindHost) and REALTIME_HOST ($realtimeHost) must stay on loopback (127.0.0.1) so all LAN traffic terminates TLS at Caddy."
}

$realtimePublicUrl = Get-EnvVal $envMap "REALTIME_PUBLIC_URL" $betterAuthUrl
if (-not $realtimePublicUrl.StartsWith("https://")) {
    Fail-Closed "REALTIME_PUBLIC_URL must use https:// (found '$realtimePublicUrl')."
}

Write-Ok "Fail-closed LAN configuration validated ($betterAuthUrl -> loopback web :$webPort + realtime :$realtimePort)."

# 2. Detect active private LAN IPv4 & optional DuckDNS A-record sync
$detectedIp = Get-DetectedLanIPv4
if ($detectedIp) {
    Write-Ok "Detected private LAN IPv4: $detectedIp"
} else {
    Write-Warn "Could not auto-detect a private RFC 1918 Wi-Fi IPv4 address. Verify your network connection."
}

$duckDomain = Get-EnvVal $envMap "DUCKDNS_DOMAIN"
$duckToken = Get-EnvVal $envMap "DUCKDNS_TOKEN"
if ($CheckOnly) {
    Write-Step "CheckOnly: skipping DuckDNS A-record update."
} elseif ($duckDomain -and $duckToken -and $detectedIp) {
    Write-Step "Updating DuckDNS private LAN A-record for $duckDomain.duckdns.org -> $detectedIp"
    try {
        $updateUri = "https://www.duckdns.org/update?domains=$([Uri]::EscapeDataString($duckDomain))&token=$([Uri]::EscapeDataString($duckToken))&ip=$([Uri]::EscapeDataString($detectedIp))"
        $resp = Invoke-RestMethod -Uri $updateUri -Method Get -TimeoutSec 10
        if ("$resp".Trim() -eq "OK") {
            Write-Ok "DuckDNS A-record updated to private IP $detectedIp."
        } else {
            Write-Warn "DuckDNS returned unexpected response '$resp'."
        }
    } catch {
        Write-Warn "DuckDNS update failed: $($_.Exception.Message)"
    }
}

# 3. Verify DNS resolution (detects campus/enterprise router DNS Rebinding Protection)
if (-not (Test-LoopbackHost $lanHostname)) {
    try {
        $resolved = [System.Net.Dns]::GetHostAddresses($lanHostname) |
            Where-Object { $_.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork } |
            Select-Object -ExpandProperty IPAddressToString
        if ($resolved) {
            Write-Ok "DNS resolved $lanHostname -> $($resolved -join ', ')"
            if ($detectedIp -and ($resolved -notcontains $detectedIp)) {
                Write-Warn "Resolved IP ($($resolved -join ', ')) differs from detected LAN IP ($detectedIp). Update your DNS A-record if Wi-Fi changed."
            }
        } else {
            Write-Warn "DNS returned no IPv4 address for $lanHostname. If your router enables DNS Rebinding Protection for RFC 1918 IPs, use a personal hotspot, personal router, or custom DNS (1.1.1.1 / 8.8.8.8)."
        }
    } catch {
        Write-Warn "Could not resolve $lanHostname right now ($($_.Exception.Message)). Check DNS or router DNS Rebinding Protection."
    }
}

# 4. Verify isolated Piston sandbox health when EXECUTION_ENGINE=piston
if ($execEngine -eq "piston") {
    Write-Step "Checking isolated Piston sandbox health at $pistonUrl/api/v2/runtimes"
    try {
        $headers = @{
            Authorization = "Bearer $pistonToken"
            Accept = "application/json"
        }
        $runtimes = Invoke-RestMethod -Uri "$pistonUrl/api/v2/runtimes" -Method Get -Headers $headers -MaximumRedirection 0 -TimeoutSec 5
        $langs = @($runtimes | ForEach-Object { "$($_.language)" })
        $missing = @("c++", "python", "javascript" | Where-Object { $langs -notcontains $_ })
        if ($missing.Count -gt 0) {
            Fail-Closed "Piston responded, but required runtimes are missing: $($missing -join ', ')."
        }
        Write-Ok "Piston sandbox healthy (c++, python, javascript runtimes verified)."
    } catch {
        Fail-Closed "Cannot reach isolated Piston sandbox at $pistonUrl ($($_.Exception.Message)). Ensure Multipass VM 'outcode-sandbox' and SSH tunnel are running."
    }
}

# 5. Read-only manual Windows Firewall guidance (NEVER modifies OS settings automatically)
Write-Host ""
Write-Host "Manual Windows Firewall Guidance (NOT applied automatically by this script):" -ForegroundColor Yellow
Write-Host "  Allow ONLY your single Caddy HTTPS port ($httpsPort/TCP) on the Private Wi-Fi subnet:"
Write-Host "    New-NetFirewallRule -DisplayName 'Outcode LAN HTTPS ($httpsPort)' -Direction Inbound -Protocol TCP -LocalPort $httpsPort -Profile Private -RemoteAddress LocalSubnet -Action Allow"
Write-Host "  Keep ports $webPort (web), $realtimePort (realtime), 5432 (local Postgres), and 2359 (Piston) bound to 127.0.0.1 only."
Write-Host ""

if ($CheckOnly) {
    Write-Ok "CheckOnly complete. No services were started."
    exit 0
}

# Verify Next.js production build exists
$nextBuildId = Join-Path $RepoRoot "apps/web/.next/BUILD_ID"
if (-not (Test-Path -LiteralPath $nextBuildId)) {
    Fail-Closed "Next.js production build not found ($nextBuildId). Run 'pnpm.cmd build' first."
}

# Export loaded environment variables to child processes (only within this script session)
foreach ($entry in $envMap.GetEnumerator()) {
    [Environment]::SetEnvironmentVariable($entry.Key, $entry.Value, "Process")
}
[Environment]::SetEnvironmentVariable("NODE_ENV", "production", "Process")
[Environment]::SetEnvironmentVariable("REALTIME_HOST", $realtimeHost, "Process")
[Environment]::SetEnvironmentVariable("REALTIME_PORT", "$realtimePort", "Process")
[Environment]::SetEnvironmentVariable("REALTIME_PUBLIC_URL", $realtimePublicUrl, "Process")
[Environment]::SetEnvironmentVariable("LAN_HOSTNAME", $lanHostname, "Process")
[Environment]::SetEnvironmentVariable("LAN_HTTPS_PORT", "$httpsPort", "Process")

$children = New-Object System.Collections.ArrayList

function Stop-AllChildren {
    Write-Step "Shutting down LAN services gracefully..."
    foreach ($proc in $children) {
        if ($null -ne $proc -and -not $proc.HasExited) {
            try {
                & taskkill /PID $proc.Id /T /F 2>$null | Out-Null
            } catch {
                try { $proc.Kill() } catch {}
            }
        }
    }
    Write-Ok "All LAN child processes stopped."
}

function Start-ManagedProcess([string]$Name, [string]$FilePath, [string[]]$ArgumentList, [string]$WorkingDirectory, [hashtable]$ExtraEnv = @{}) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $FilePath
    $psi.Arguments = ($ArgumentList -join " ")
    $psi.WorkingDirectory = $WorkingDirectory
    $psi.UseShellExecute = $false
    foreach ($kv in $ExtraEnv.GetEnumerator()) {
        $psi.EnvironmentVariables[$kv.Key] = $kv.Value
    }
    $proc = [System.Diagnostics.Process]::Start($psi)
    [void]$children.Add($proc)
    Write-Ok "Started $Name (PID $($proc.Id))."
    return $proc
}

function Wait-HttpHealth([string]$Name, [string]$Url, [int]$TimeoutSeconds = 30) {
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $resp = Invoke-WebRequest -Uri $Url -Method Get -TimeoutSec 3 -UseBasicParsing
            if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 400) {
                Write-Ok "$Name healthy at $Url (HTTP $($resp.StatusCode))."
                return $true
            }
        } catch {
            Start-Sleep -Milliseconds 500
        }
    }
    return $false
}

try {
    $pnpmCmd = (Get-Command "pnpm.cmd" -ErrorAction Stop).Source

    # Start @outcode/realtime on loopback with Session Pooler DB URL if provided
    Write-Step "Starting @outcode/realtime on $realtimeHost`:$realtimePort..."
    $rtProc = Start-ManagedProcess "outcode-realtime" $pnpmCmd @("--filter", "@outcode/realtime", "start") $RepoRoot @{
        "DATABASE_URL" = $realtimeDbUrl
    }

    # Start @outcode/worker with Session Pooler DB URL if provided
    Write-Step "Starting @outcode/worker..."
    $wkProc = Start-ManagedProcess "outcode-worker" $pnpmCmd @("--filter", "@outcode/worker", "start") $RepoRoot @{
        "DATABASE_URL" = $realtimeDbUrl
    }

    # Start @outcode/web strictly on loopback behind Caddy
    Write-Step "Starting @outcode/web on $webBindHost`:$webPort..."
    $webProc = Start-ManagedProcess "outcode-web" $pnpmCmd @("--filter", "@outcode/web", "start", "--", "-H", $webBindHost, "-p", "$webPort") $RepoRoot

    if (-not (Wait-HttpHealth "@outcode/realtime" "http://127.0.0.1:$realtimePort/health" 25)) {
        Fail-Closed "@outcode/realtime failed health check at http://127.0.0.1:$realtimePort/health."
    }
    if (-not (Wait-HttpHealth "@outcode/web" "http://127.0.0.1:$webPort/lan-login" 30)) {
        Fail-Closed "@outcode/web failed health check at http://127.0.0.1:$webPort/lan-login."
    }

    if (-not $SkipCaddy) {
        if (-not (Test-Path -LiteralPath $ResolvedCaddyfile)) {
            Fail-Closed "Caddyfile not found at '$ResolvedCaddyfile'. Copy infra/lan/Caddyfile.example to infra/lan/Caddyfile or pass -SkipCaddy if managing TLS proxy separately."
        }
        $caddyCmd = (Get-Command $CaddyBinary -ErrorAction SilentlyContinue)
        if (-not $caddyCmd) {
            Fail-Closed "Caddy binary '$CaddyBinary' not found in PATH. Install Caddy with DNS-01 plugin (e.g. caddy-dns/duckdns) or pass -SkipCaddy."
        }
        Write-Step "Starting local Caddy TLS proxy ($ResolvedCaddyfile)..."
        $caddyProc = Start-ManagedProcess "caddy-tls-proxy" $caddyCmd.Source @("run", "--config", "`"$ResolvedCaddyfile`"") $RepoRoot
    } else {
        Write-Warn "Skipping Caddy startup (-SkipCaddy). Ensure your external TLS reverse proxy forwards $betterAuthUrl -> 127.0.0.1:$webPort and /socket.io/* -> 127.0.0.1:$realtimePort."
    }

    Write-Host ""
    Write-Ok "Outcode LAN Multiplayer is live!"
    Write-Host "  Share HTTPS URL on private Wi-Fi: $betterAuthUrl/lan-login" -ForegroundColor Green
    Write-Host "  Players generate a 60s code on Outcode Online Practice (/lan-connect) and enter it above."
    Write-Host "  Press Ctrl+C to stop all services cleanly."
    Write-Host ""

    while ($true) {
        Start-Sleep -Seconds 2
        foreach ($proc in $children) {
            if ($proc.HasExited) {
                Fail-Closed "A managed LAN service exited unexpectedly (PID $($proc.Id), exit code $($proc.ExitCode))."
            }
        }
    }
} finally {
    Stop-AllChildren
}
