# Сжимает сгенерированные PNG в лёгкие JPEG для веба.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

function Convert-ToJpeg {
  param([string]$Src, [string]$Dst, [int]$MaxWidth, [long]$Quality = 86)

  $srcPath = (Resolve-Path -LiteralPath $Src).Path
  $dstPath = [System.IO.Path]::GetFullPath((Join-Path (Get-Location) $Dst))
  $img = [System.Drawing.Image]::FromFile($srcPath)
  try {
    $w = $img.Width
    $h = $img.Height
    if ($w -gt $MaxWidth) {
      $h = [int][Math]::Round($h * $MaxWidth / $w)
      $w = $MaxWidth
    }
    $bmp = New-Object System.Drawing.Bitmap($w, $h)
    try {
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      try {
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
        $g.DrawImage($img, 0, 0, $w, $h)
      } finally { $g.Dispose() }

      $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
      $params = New-Object System.Drawing.Imaging.EncoderParameters(1)
      $params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, $Quality)
      $bmp.Save($dstPath, $codec, $params)
      $params.Dispose()
    } finally { $bmp.Dispose() }
    $sizeKb = [Math]::Round((Get-Item -LiteralPath $dstPath).Length / 1KB)
    Write-Host ("{0} -> {1} ({2}x{3}, {4} KB)" -f (Split-Path $Src -Leaf), (Split-Path $Dst -Leaf), $w, $h, $sizeKb)
  } finally { $img.Dispose() }
}

Convert-ToJpeg 'assets/img/hero.png' 'assets/img/hero.jpg' 1920 88
Convert-ToJpeg 'assets/img/engineering.png' 'assets/img/engineering.jpg' 1400 85

Get-ChildItem 'assets/img/projects' -Filter '*.png' | ForEach-Object {
  Convert-ToJpeg $_.FullName ("assets/img/projects/{0}.jpg" -f $_.BaseName) 1280 84
}

Get-ChildItem 'assets/img/products' -Filter '*.png' | ForEach-Object {
  Convert-ToJpeg $_.FullName ("assets/img/products/{0}.jpg" -f $_.BaseName) 1100 86
}
