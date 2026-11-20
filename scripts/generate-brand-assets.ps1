$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$assetDir = Join-Path $PSScriptRoot '..\apps\mobile\assets'
$assetDir = [System.IO.Path]::GetFullPath($assetDir)

function New-Canvas {
    param([int]$Size, [bool]$Transparent = $false)
    $bitmap = New-Object System.Drawing.Bitmap($Size, $Size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    if ($Transparent) {
        $graphics.Clear([System.Drawing.Color]::Transparent)
    }
    return @($bitmap, $graphics)
}

function Add-Background {
    param($Graphics, [int]$Size)
    $rect = New-Object System.Drawing.Rectangle(0, 0, $Size, $Size)
    $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        $rect,
        [System.Drawing.ColorTranslator]::FromHtml('#F4F0FF'),
        [System.Drawing.ColorTranslator]::FromHtml('#FFF8E8'),
        45
    )
    $Graphics.FillRectangle($brush, $rect)
    $brush.Dispose()

    $haloBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(90, 190, 187, 255))
    $haloBrush.Dispose()
    $halo = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(70, 196, 192, 255))
    $Graphics.FillEllipse($halo, [int]($Size * 0.05), [int]($Size * 0.04), [int]($Size * 0.54), [int]($Size * 0.54))
    $halo.Dispose()
    $warm = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(65, 255, 211, 128))
    $Graphics.FillEllipse($warm, [int]($Size * 0.56), [int]($Size * 0.56), [int]($Size * 0.42), [int]($Size * 0.42))
    $warm.Dispose()
}

function Add-Heart {
    param($Graphics, [float]$Scale = 1, [float]$OffsetY = 0, [bool]$Monochrome = $false)
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $path.AddBezier(512, 790, 420, 710, 180, 540, 180, 340)
    $path.AddBezier(180, 340, 180, 220, 300, 160, 400, 220)
    $path.AddBezier(400, 220, 450, 250, 490, 300, 512, 350)
    $path.AddBezier(512, 350, 534, 300, 574, 250, 624, 220)
    $path.AddBezier(624, 220, 724, 160, 844, 220, 844, 340)
    $path.AddBezier(844, 340, 844, 540, 604, 710, 512, 790)
    $path.CloseFigure()

    $matrix = New-Object System.Drawing.Drawing2D.Matrix
    $matrix.Translate(512, 512)
    $matrix.Scale($Scale, $Scale)
    $matrix.Translate(-512, -512 + $OffsetY)
    $path.Transform($matrix)
    $matrix.Dispose()

    if ($Monochrome) {
        $fill = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
        $Graphics.FillPath($fill, $path)
        $fill.Dispose()
    } else {
        $outline = New-Object System.Drawing.Pen([System.Drawing.Color]::White, 64)
        $outline.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
        $Graphics.DrawPath($outline, $path)
        $outline.Dispose()
        $fill = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#E85468'))
        $Graphics.FillPath($fill, $path)
        $fill.Dispose()
    }
    $path.Dispose()
}

function Add-AccentDots {
    param($Graphics, [float]$Scale, [float]$OffsetY)
    $brush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#F0C64C'))
    $dots = @(
        @(790, 230, 25),
        @(858, 360, 17),
        @(760, 108, 13),
        @(205, 655, 18),
        @(300, 760, 11)
    )
    foreach ($dot in $dots) {
        $x = (($dot[0] - 512) * $Scale) + 512
        $y = (($dot[1] - 512) * $Scale) + 512 + $OffsetY
        $r = $dot[2] * $Scale
        $Graphics.FillEllipse($brush, $x - $r, $y - $r, $r * 2, $r * 2)
    }
    $brush.Dispose()
}

function Save-Icon {
    param([string]$Name, [int]$Size, [string]$Mode)
    $pair = New-Canvas -Size $Size -Transparent ($Mode -ne 'full')
    $bitmap = $pair[0]
    $graphics = $pair[1]
    try {
        if ($Mode -eq 'full' -or $Mode -eq 'background') {
            Add-Background -Graphics $graphics -Size $Size
        }
        if ($Mode -ne 'background') {
            $scale = if ($Size -eq 1024) { 0.86 } else { 0.86 }
            Add-Heart -Graphics $graphics -Scale $scale -Monochrome ($Mode -eq 'monochrome')
            if ($Mode -ne 'monochrome') {
                Add-AccentDots -Graphics $graphics -Scale $scale -OffsetY 0
            }
        }
        $path = Join-Path $assetDir $Name
        $bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    }
    finally {
        $graphics.Dispose()
        $bitmap.Dispose()
    }
}

Save-Icon -Name 'icon.png' -Size 1024 -Mode 'full'
Save-Icon -Name 'android-icon-background.png' -Size 1024 -Mode 'background'
Save-Icon -Name 'android-icon-foreground.png' -Size 1024 -Mode 'foreground'
Save-Icon -Name 'android-icon-monochrome.png' -Size 1024 -Mode 'monochrome'
Save-Icon -Name 'splash-icon.png' -Size 512 -Mode 'foreground'
Save-Icon -Name 'favicon.png' -Size 64 -Mode 'full'
