# Registers a Windows Scheduled Task that runs the residential-IP scan worker
# every 15 minutes. Run once from an elevated PowerShell:
#
#   powershell -ExecutionPolicy Bypass -File web\scripts\residential-task.ps1
#
# It uses the current user's session (so the residential IP is used) and the
# repo-local node. Remove with:
#   Unregister-ScheduledTask -TaskName "PokerFreerollResidentialScan" -Confirm:$false

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$worker = Join-Path $PSScriptRoot "residential-worker.mjs"
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { throw "node not found in PATH" }

$action = New-ScheduledTaskAction -Execute $node -Argument "`"$worker`"" -WorkingDirectory $repoRoot
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) `
  -RepetitionInterval (New-TimeSpan -Minutes 15) `
  -RepetitionDuration ([TimeSpan]::MaxValue)

$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable `
  -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 15)

Register-ScheduledTask -TaskName "PokerFreerollResidentialScan" `
  -Action $action -Trigger $trigger -Settings $settings `
  -Description "Runs the poker freeroll residential-IP scan worker every 15 minutes." `
  -Force | Out-Null

Write-Host "Registered scheduled task 'PokerFreerollResidentialScan' (every 15 min)."
Write-Host "Ensure web/.env.local has CRON_SECRET and VERCEL_ENDPOINT."