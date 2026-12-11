$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptDir

Write-Host ""
Write-Host "  ==============================" -ForegroundColor Cyan
Write-Host "    AI 内容工厂 v1.0" -ForegroundColor White
Write-Host "  ==============================" -ForegroundColor Cyan
Write-Host ""

# 构建
if (-not (Test-Path "dist\index.html")) {
    Write-Host "  [构建] 打包中..." -ForegroundColor Yellow
    npm run build 2>&1 | Out-Null
}

# 杀旧进程
$old = Get-NetTCPConnection -LocalPort 3456 -ErrorAction SilentlyContinue
if ($old) { Stop-Process -Id $old.OwningProcess -Force -ErrorAction SilentlyContinue }

# 启动服务器
Write-Host "  [启动] 后台服务..." -ForegroundColor Green
$proc = Start-Process node -ArgumentList "server.js" -WindowStyle Hidden -PassThru

# 等待就绪
do {
    Start-Sleep -Milliseconds 500
    $ready = Test-NetConnection -ComputerName localhost -Port 3456 -WarningAction SilentlyContinue -ErrorAction SilentlyContinue
} until ($ready.TcpTestSucceeded)

# 打开 Edge 桌面窗口
Write-Host "  [打开] 桌面窗口" -ForegroundColor Green
Start-Process "msedge" -ArgumentList "--app=http://localhost:3456 --window-size=1400,900"

Write-Host ""
Write-Host "  [就绪] 桌面窗口已打开！" -ForegroundColor White
Write-Host "  关闭此窗口停止服务" -ForegroundColor Gray

# 等待用户关闭
Read-Host

# 清理
Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
Write-Host "  服务已停止" -ForegroundColor Gray