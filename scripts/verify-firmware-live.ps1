# Live on-device verification helper for TimeMate presence firmware.
# ASCII-only on purpose: Windows PowerShell 5.1 misreads BOM-less UTF-8 as ANSI.
#
# Preconditions:
#   1. Phone hotspot is ON with SSID = CFG_WIFI_SSID (see firmware/contracts/config.h),
#      2.4GHz (ESP32-S3 cannot join 5GHz).
#   2. This PC is joined to the SAME hotspot.
#   3. A local MQTT broker is listening on 0.0.0.0:1883.
#
# What it checks:
#   - broker listening on 1883
#   - whether firmware's CFG_MQTT_HOST is reachable from this PC
#   - local IPv4 addresses (to reason about subnet alignment)
#
# Usage:
#   .\scripts\verify-firmware-live.ps1
#   .\scripts\verify-firmware-live.ps1 -BrokerHost 10.169.237.120

param(
    [string]$BrokerHost = "10.169.237.120",
    [int]$BrokerPort = 1883
)

$ErrorActionPreference = "Continue"
$ProgressPreference = "SilentlyContinue"

Write-Host "`n==> 1. Broker listening on port $BrokerPort" -ForegroundColor Cyan
$listen = Get-NetTCPConnection -LocalPort $BrokerPort -State Listen -ErrorAction SilentlyContinue
if ($listen) {
    $listen | Select-Object LocalAddress, LocalPort, OwningProcess | Format-Table -AutoSize
} else {
    Write-Host "NO LISTENER on $BrokerPort. Start mosquitto first." -ForegroundColor Yellow
}

Write-Host "`n==> 2. Local IPv4 addresses" -ForegroundColor Cyan
Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
    Select-Object IPAddress, InterfaceAlias | Format-Table -AutoSize

Write-Host "`n==> 3. Is firmware broker host ($BrokerHost) reachable from this PC?" -ForegroundColor Cyan
$t = Test-NetConnection -ComputerName $BrokerHost -Port $BrokerPort -WarningAction SilentlyContinue -InformationLevel Quiet
if ($t) {
    Write-Host "OK: $BrokerHost`:$BrokerPort reachable." -ForegroundColor Green
} else {
    Write-Host "FAIL: cannot reach $BrokerHost`:$BrokerPort." -ForegroundColor Red
    Write-Host "  - If this PC holds a different subnet than the boards, the firmware" -ForegroundColor Yellow
    Write-Host "    will never connect. Fix by either:" -ForegroundColor Yellow
    Write-Host "      (a) adding $BrokerHost as a secondary IP on the WiFi adapter, or" -ForegroundColor Yellow
    Write-Host "      (b) editing CFG_MQTT_HOST in firmware/contracts/config.h and reflashing." -ForegroundColor Yellow
}

Write-Host "`n==> 4. Inject templates (after boards are online)" -ForegroundColor Cyan
$mq = "D:\Mosquitto\mosquitto_pub.exe"
$pair = "pair-demo-7c1f"
Write-Host "A sets home  -> B doll glows warm amber:"
Write-Host "  & '$mq' -h 127.0.0.1 -t 'pet/$pair/A/presence' -m '{`"st`":`"home`",`"rev`":1001}' -r"
Write-Host "A sends miss -> B doll double-pulse:"
Write-Host "  & '$mq' -h 127.0.0.1 -t 'pet/$pair/B/miss' -m '{`"id`":`"m1`",`"lvl`":1}'"
Write-Host "B night mode -> B doll dark:"
Write-Host "  & '$mq' -h 127.0.0.1 -t 'pet/$pair/B/cmd' -m '{`"dnd`":1}'"
Write-Host "B sleep      -> B doll heart 5px embers:"
Write-Host "  & '$mq' -h 127.0.0.1 -t 'pet/$pair/B/presence' -m '{`"st`":`"sleep`",`"rev`":1002}' -r"
