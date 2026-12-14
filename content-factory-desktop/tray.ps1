# AI 内容工厂 - 任务栏托盘
# 由 start.js 通过 -EncodedCommand 启动，端口与父进程 PID 从环境变量读取。
$ErrorActionPreference = 'SilentlyContinue'
$Port = [int]$env:AICF_PORT
$ParentPid = [int]$env:AICF_PARENT_PID

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class TrayWin32 {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
}
"@

$edge = @(
  (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
  (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'),
  (Join-Path $env:LOCALAPPDATA 'Microsoft\Edge\Application\msedge.exe')
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1

# 按窗口句柄查找，避免误关用户自己的 Edge 浏览器窗口
$script:appWindows = New-Object System.Collections.ArrayList
$script:enumCallback = [TrayWin32+EnumProc]{
  param($hWnd, $lParam)
  $sb = New-Object System.Text.StringBuilder 512
  [void][TrayWin32]::GetWindowText($hWnd, $sb, 512)
  $title = $sb.ToString()
  if ([TrayWin32]::IsWindowVisible($hWnd) -and $title -like '*AI*内容工厂*') {
    [void]$script:appWindows.Add([PSCustomObject]@{ Handle = $hWnd; Title = $title })
  }
  return $true
}

function Get-AppWindows {
  $script:appWindows.Clear()
  [void][TrayWin32]::EnumWindows($script:enumCallback, [IntPtr]::Zero)
  return @($script:appWindows)
}

function Show-App {
  $wins = @(Get-AppWindows)
  if ($wins.Count -gt 0) {
    $hWnd = $wins[0].Handle
    [TrayWin32]::ShowWindow($hWnd, 9) | Out-Null
    [TrayWin32]::SetForegroundWindow($hWnd) | Out-Null
    return
  }
  if ($edge) {
    Start-Process -FilePath $edge -ArgumentList @("--app=http://localhost:$Port", '--window-size=1400,900')
  }
}

function Close-App {
  foreach ($win in @(Get-AppWindows)) {
    # WM_CLOSE，只关闭标题匹配的应用窗口
    [void][TrayWin32]::PostMessage($win.Handle, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero)
  }
}

# 画一个 64x64 的橙红渐变 AI 图标
$bmp = New-Object System.Drawing.Bitmap 64, 64
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$rect = New-Object System.Drawing.Rectangle 0, 0, 64, 64
$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, ([System.Drawing.Color]::FromArgb(255, 255, 106, 0)), ([System.Drawing.Color]::FromArgb(255, 214, 31, 61)), 45
$g.FillRectangle($brush, $rect)
$font = New-Object System.Drawing.Font 'Microsoft YaHei', 24, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
$fmt = New-Object System.Drawing.StringFormat
$fmt.Alignment = [System.Drawing.StringAlignment]::Center
$fmt.LineAlignment = [System.Drawing.StringAlignment]::Center
$g.DrawString('AI', $font, [System.Drawing.Brushes]::White, (New-Object System.Drawing.RectangleF 0, 0, 64, 64), $fmt)
$icon = [System.Drawing.Icon]::FromHandle($bmp.GetHicon())

$notify = New-Object System.Windows.Forms.NotifyIcon
$notify.Icon = $icon
$notify.Text = 'AI 内容工厂'
$notify.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip

$openItem = New-Object System.Windows.Forms.ToolStripMenuItem '打开 AI 内容工厂'
$openItem.add_Click({ Show-App })
[void]$menu.Items.Add($openItem)

$hideItem = New-Object System.Windows.Forms.ToolStripMenuItem '关闭窗口（后台继续运行）'
$hideItem.add_Click({ Close-App })
[void]$menu.Items.Add($hideItem)

[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))

$exitItem = New-Object System.Windows.Forms.ToolStripMenuItem '退出'
$exitItem.add_Click({
  $notify.Visible = $false
  Close-App
  if ($ParentPid -gt 0) { Stop-Process -Id $ParentPid -Force -ErrorAction SilentlyContinue }
  [System.Windows.Forms.Application]::Exit()
})
[void]$menu.Items.Add($exitItem)

$notify.ContextMenuStrip = $menu
$notify.add_MouseDoubleClick({ Show-App })
$notify.add_BalloonTipClicked({ Show-App })

# 父进程（Node 服务）退出后自动清理托盘
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 2000
$timer.add_Tick({
  if (-not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) {
    $notify.Visible = $false
    [System.Windows.Forms.Application]::Exit()
  }
})
$timer.Start()

$notify.ShowBalloonTip(3000, 'AI 内容工厂', '已挂到任务栏托盘，双击图标打开。', [System.Windows.Forms.ToolTipIcon]::Info)

# 启动时自动打开（或聚焦已有的）应用窗口，避免重复开窗
$script:startupTimer = New-Object System.Windows.Forms.Timer
$script:startupTimer.Interval = 800
$script:startupTimer.add_Tick({
  $script:startupTimer.Stop()
  Show-App
})
$script:startupTimer.Start()

[System.Windows.Forms.Application]::Run()

$timer.Stop()
$notify.Visible = $false
$notify.Dispose()
$menu.Dispose()
$icon.Dispose()
$bmp.Dispose()
$g.Dispose()
$font.Dispose()