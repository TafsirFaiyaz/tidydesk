# Generates build/icon.ico (256x256, PNG-compressed) without extra dependencies.
# Windows-only convenience script; the generated icon is committed to the repo.

Add-Type -AssemblyName System.Drawing

$size = 256
$root = Split-Path -Parent $PSScriptRoot
$buildDir = Join-Path $root 'build'
New-Item -ItemType Directory -Force -Path $buildDir | Out-Null
$pngPath = Join-Path $env:TEMP 'tidydesk-icon.png'
$icoPath = Join-Path $buildDir 'icon.ico'

$bmp = New-Object System.Drawing.Bitmap($size, $size)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::Transparent)

$rect = New-Object System.Drawing.RectangleF(10, 10, 236, 236)
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$radius = 58
$d = $radius * 2
$path.AddArc($rect.X, $rect.Y, $d, $d, 180, 90)
$path.AddArc($rect.Right - $d, $rect.Y, $d, $d, 270, 90)
$path.AddArc($rect.Right - $d, $rect.Bottom - $d, $d, $d, 0, 90)
$path.AddArc($rect.X, $rect.Bottom - $d, $d, $d, 90, 90)
$path.CloseFigure()

$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  $rect,
  [System.Drawing.Color]::FromArgb(255, 94, 234, 212),
  [System.Drawing.Color]::FromArgb(255, 165, 180, 252),
  45.0
)
$g.FillPath($brush, $path)

$glow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(38, 255, 255, 255))
$g.FillEllipse($glow, 38, 26, 180, 140)

$star = [System.Drawing.PointF[]]@(
  (New-Object System.Drawing.PointF(128, 48)),
  (New-Object System.Drawing.PointF(150, 103)),
  (New-Object System.Drawing.PointF(208, 126)),
  (New-Object System.Drawing.PointF(150, 148)),
  (New-Object System.Drawing.PointF(128, 206)),
  (New-Object System.Drawing.PointF(106, 148)),
  (New-Object System.Drawing.PointF(48, 126)),
  (New-Object System.Drawing.PointF(106, 103))
)
$white = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(245, 6, 22, 20))
$g.FillPolygon($white, $star)

$spark = [System.Drawing.PointF[]]@(
  (New-Object System.Drawing.PointF(190, 52)),
  (New-Object System.Drawing.PointF(197, 72)),
  (New-Object System.Drawing.PointF(217, 79)),
  (New-Object System.Drawing.PointF(197, 86)),
  (New-Object System.Drawing.PointF(190, 106)),
  (New-Object System.Drawing.PointF(183, 86)),
  (New-Object System.Drawing.PointF(163, 79)),
  (New-Object System.Drawing.PointF(183, 72))
)
$g.FillPolygon($white, $spark)

$bmp.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()
$brush.Dispose()
$white.Dispose()
$glow.Dispose()
$path.Dispose()

$png = [System.IO.File]::ReadAllBytes($pngPath)
$fs = [System.IO.File]::Create($icoPath)
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([UInt16]0)      # reserved
$bw.Write([UInt16]1)      # type: icon
$bw.Write([UInt16]1)      # image count
$bw.Write([Byte]0)        # width 256
$bw.Write([Byte]0)        # height 256
$bw.Write([Byte]0)        # palette
$bw.Write([Byte]0)        # reserved
$bw.Write([UInt16]1)      # color planes
$bw.Write([UInt16]32)     # bits per pixel
$bw.Write([UInt32]$png.Length)
$bw.Write([UInt32]22)     # data offset
$bw.Write($png)
$bw.Dispose()
$fs.Dispose()

Write-Host "Wrote $icoPath ($((Get-Item $icoPath).Length) bytes)"
