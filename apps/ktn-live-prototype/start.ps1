param(
    [switch]$BackendOnly,
    [switch]$FrontendOnly,
    [switch]$NoBrowser,
    [switch]$SkipInstall
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$FrontendDir = Join-Path $RootDir "frontend"
$BackendPort = 8000
$FrontendPort = 5174
$BackendUrl = "http://127.0.0.1:$BackendPort"
$FrontendUrl = "http://127.0.0.1:$FrontendPort"

function Test-PortInUse {
    param([int]$Port)
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    return ($null -ne $conn)
}

function Stop-ProcessTree {
    param([System.Diagnostics.Process]$Process)
    if ($null -eq $Process) {
        return
    }
    $pidToKill = $Process.Id
    try {
        if (-not $Process.HasExited) {
            $prevEap = $ErrorActionPreference
            $ErrorActionPreference = "Continue"
            & taskkill /PID $pidToKill /T /F 2>$null | Out-Null
            $ErrorActionPreference = $prevEap
        }
    } catch {
        # Ignore errors if process already exited
    }
    try {
        if (-not $Process.HasExited) {
            Stop-Process -Id $pidToKill -Force -ErrorAction SilentlyContinue
        }
    } catch {
        # Ignore already exited
    }
}

function Wait-HttpReady {
    param(
        [string]$Url,
        [int]$TimeoutSec = 30
    )
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        try {
            $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2
            if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 500) {
                return $true
            }
        } catch {
            Start-Sleep -Milliseconds 350
        }
    }
    return $false
}

if ($BackendOnly -and $FrontendOnly) {
    Write-Error "[KTN Live] Khong the bat dong thoi -BackendOnly va -FrontendOnly."
    exit 1
}

$StartBackend = -not $FrontendOnly
$StartFrontend = -not $BackendOnly

if ($StartBackend -and -not (Get-Command python -ErrorAction SilentlyContinue)) {
    Write-Error "[KTN Live] Khong tim thay 'python' trong PATH."
    exit 1
}

if ($StartFrontend -and -not (Get-Command npm -ErrorAction SilentlyContinue)) {
    Write-Error "[KTN Live] Khong tim thay 'npm' trong PATH."
    exit 1
}

if ($StartBackend -and (Test-PortInUse -Port $BackendPort)) {
    Write-Error "[KTN Live] Cong $BackendPort dang duoc su dung. Vui long giai phong cong $BackendPort truoc khi chay."
    exit 1
}

if ($StartFrontend -and (Test-PortInUse -Port $FrontendPort)) {
    Write-Error "[KTN Live] Cong $FrontendPort dang duoc su dung. Vui long giai phong cong $FrontendPort truoc khi chay."
    exit 1
}

if ($StartFrontend -and -not $SkipInstall -and -not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
    Write-Host "[KTN Live] Dang cai dat goi frontend (npm install)..."
    Push-Location $FrontendDir
    try {
        & npm install
        if ($LASTEXITCODE -ne 0) {
            throw "npm install that bai voi ma loi $LASTEXITCODE"
        }
    } finally {
        Pop-Location
    }
}

$backendProc = $null
$frontendProc = $null

try {
    if ($StartBackend) {
        Write-Host "[KTN Live] Khoi dong Backend tai $BackendUrl ..."
        $backendProc = Start-Process -FilePath "python" `
            -ArgumentList "-m", "uvicorn", "backend.app:app", "--host", "127.0.0.1", "--port", "$BackendPort" `
            -WorkingDirectory $RootDir `
            -PassThru `
            -NoNewWindow

        if (-not (Wait-HttpReady -Url "$BackendUrl/api/health" -TimeoutSec 30)) {
            throw "Backend khong san sang tai $BackendUrl/api/health trong 30s."
        }
        Write-Host "[KTN Live] Backend san sang: $BackendUrl/api/health"
    }

    if ($StartFrontend) {
        Write-Host "[KTN Live] Khoi dong Frontend 9:16 tai $FrontendUrl ..."
        $viteBin = Join-Path $FrontendDir "node_modules\vite\bin\vite.js"
        $nodeCmd = (Get-Command node -ErrorAction SilentlyContinue).Source
        if ($nodeCmd -and (Test-Path $viteBin)) {
            $frontendProc = Start-Process -FilePath $nodeCmd `
                -ArgumentList $viteBin, "--host", "127.0.0.1", "--port", "$FrontendPort", "--strictPort" `
                -WorkingDirectory $FrontendDir `
                -PassThru `
                -NoNewWindow
        } else {
            $npmCmd = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
            if (-not $npmCmd) { $npmCmd = "npm" }
            $frontendProc = Start-Process -FilePath $npmCmd `
                -ArgumentList "run", "dev" `
                -WorkingDirectory $FrontendDir `
                -PassThru `
                -NoNewWindow
        }

        if (-not (Wait-HttpReady -Url $FrontendUrl -TimeoutSec 30)) {
            throw "Frontend khong san sang tai $FrontendUrl trong 30s."
        }
        Write-Host "[KTN Live] Frontend san sang: $FrontendUrl"
    }

    Write-Host ""
    Write-Host "[KTN Live] He thong dang chay:"
    if ($StartBackend)  { Write-Host "  - Backend API/WS : $BackendUrl" }
    if ($StartFrontend) { Write-Host "  - Giao dien 9:16 : $FrontendUrl" }
    Write-Host "  Nhan Ctrl+C de dung toan bo tien trinh."

    if ($StartFrontend -and -not $NoBrowser) {
        Start-Process $FrontendUrl | Out-Null
    }

    while ($true) {
        if ($backendProc -and $backendProc.HasExited) {
            throw "Backend da thoat bat ngo (exit=$($backendProc.ExitCode))."
        }
        if ($frontendProc -and $frontendProc.HasExited) {
            throw "Frontend da thoat bat ngo (exit=$($frontendProc.ExitCode))."
        }
        Start-Sleep -Milliseconds 800
    }
} finally {
    Write-Host ""
    Write-Host "[KTN Live] Dang dung cac tien trinh con..."
    Stop-ProcessTree -Process $frontendProc
    Stop-ProcessTree -Process $backendProc
}
