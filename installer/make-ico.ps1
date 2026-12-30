# Builds a classic (bitmap, not PNG) .ico from icons/icon48.png etc. Inno Setup crashes on PNG-compressed icons.
# Usage: powershell -NoProfile -File tools/make-ico.ps1 <iconsDir> <out.ico>
param([string]$IconsDir, [string]$Out)
Add-Type -AssemblyName System.Drawing
$sizes = 16, 32, 48
$imgs = foreach ($n in $sizes) {
  $src = [Drawing.Bitmap]::FromFile((Join-Path $IconsDir "icon$n.png"))
  $bmp = New-Object Drawing.Bitmap $src, $n, $n
  $ms = New-Object IO.MemoryStream
  $w = New-Object IO.BinaryWriter $ms
  # BITMAPINFOHEADER (height doubled: XOR + AND mask), 32 bpp BGRA, bottom-up
  $w.Write([int]40); $w.Write([int]$n); $w.Write([int]($n * 2)); $w.Write([int16]1); $w.Write([int16]32)
  $w.Write([int]0); $w.Write([int]0); $w.Write([int]0); $w.Write([int]0); $w.Write([int]0); $w.Write([int]0)
  for ($y = $n - 1; $y -ge 0; $y--) { for ($x = 0; $x -lt $n; $x++) { $c = $bmp.GetPixel($x, $y); $w.Write([byte]$c.B); $w.Write([byte]$c.G); $w.Write([byte]$c.R); $w.Write([byte]$c.A) } }
  $maskRow = [Math]::Ceiling($n / 32) * 4
  $w.Write((New-Object byte[] ($maskRow * $n)))
  $w.Flush(); $src.Dispose(); $bmp.Dispose()
  , $ms.ToArray()
}
$fs = [IO.File]::Create($Out)
$w = New-Object IO.BinaryWriter $fs
$w.Write([int16]0); $w.Write([int16]1); $w.Write([int16]$sizes.Count)
$off = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $w.Write([byte]$sizes[$i]); $w.Write([byte]$sizes[$i]); $w.Write([byte]0); $w.Write([byte]0)
  $w.Write([int16]1); $w.Write([int16]32); $w.Write([int]$imgs[$i].Length); $w.Write([int]$off)
  $off += $imgs[$i].Length
}
foreach ($b in $imgs) { $w.Write($b) }
$w.Close()
