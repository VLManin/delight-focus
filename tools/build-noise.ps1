param(
  [int]$Size = 128,
  [string]$Out = (Join-Path $PSScriptRoot '..\assets\img\noise.png')
)

# Собирает бесшовный тайл мелкозернистого шума для фонового слоя сайта.
# Раньше шум рисовался SVG-фильтром feTurbulence (180x180), который браузер
# растягивал на весь экран: зёрна увеличивались в разы и были видны как пиксели.
# Теперь это PNG 128x128, который выводится 1:1 (background-size: 128px 128px).

Add-Type -AssemblyName System.Drawing

$rng = New-Object System.Random(20260117)
$bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)

for ($y = 0; $y -lt $Size; $y++) {
  for ($x = 0; $x -lt $Size; $x++) {
    # Тёплый белый цвет, меняется только прозрачность: шум не тонирует фон.
    $a = $rng.Next(0, 256)
    $bmp.SetPixel($x, $y, [System.Drawing.Color]::FromArgb($a, 244, 238, 228))
  }
}

$dir = Split-Path -Parent $Out
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
$bmp.Save((Resolve-Path $dir).Path + '\' + (Split-Path -Leaf $Out), [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()

$info = Get-Item (Join-Path $dir (Split-Path -Leaf $Out))
Write-Output ("noise.png: {0}x{0}, {1:N1} KB" -f $Size, ($info.Length / 1KB))
