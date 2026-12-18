# Dibuja la portada del README (assets/cover.png, 1600x1000), el icono (assets/icon.png, 256x256,
# el que Orca enseña como icono del proyecto), la vista previa de GitHub
# (assets/social-preview.png, 1280x640, que se sube a mano en Settings si el repo es público) y la
# galería (assets/screenshots/<vista>-<tema>.png, 1600x1000): las tres pestañas del panel, cada una
# en claro y en oscuro. La portada y la galería llevan capturas del panel de verdad
# (assets/screenshots/cover.png y assets/screenshots/panel/<vista>-<tema>.png), hechas con
# `orca plugin shot local.notes` sobre el vault de demostración src/panel/fixtures/demo-vault, con
# Orca minimizado y en el tema de la captura (sin --theme, que no lo cambia de verdad); el icono
# sale de formas. Cómo se repiten las capturas: CLAUDE.md, *Gallery captures*.
# Desde la raíz del repo: powershell -NoProfile -File assets/draw-images.ps1
Add-Type -AssemblyName System.Drawing

$assets = Split-Path -Parent $MyInvocation.MyCommand.Path

function Get-Color([string]$hex, [int]$alpha = 255) {
  $c = [System.Drawing.ColorTranslator]::FromHtml($hex)
  return [System.Drawing.Color]::FromArgb($alpha, $c.R, $c.G, $c.B)
}

$ground = Get-Color '#1E222A'
$frame = Get-Color '#181B22'
$sheet = Get-Color '#2C313C'
$line = Get-Color '#565E6E'

function New-RoundedPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function Fill-Rounded($g, $color, [float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $brush = New-Object System.Drawing.SolidBrush $color
  $path = New-RoundedPath $x $y $w $h $r
  $g.FillPath($brush, $path)
  $brush.Dispose(); $path.Dispose()
}

function Fill-Gradient($g, $from, $to, [float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush((New-Object System.Drawing.PointF $x, $y), (New-Object System.Drawing.PointF ($x + $w), ($y + $h)), $from, $to)
  $path = New-RoundedPath $x $y $w $h $r
  $g.FillPath($brush, $path)
  $brush.Dispose(); $path.Dispose()
}

function Write-Text($g, [string]$text, [string]$font, [float]$size, $color, [float]$x, [float]$y) {
  $f = New-Object System.Drawing.Font($font, $size)
  $b = New-Object System.Drawing.SolidBrush $color
  $g.DrawString($text, $f, $b, $x, $y)
  $f.Dispose(); $b.Dispose()
}

function Draw-Lines($g, [float]$x, [float]$y, [float]$w, [float[]]$fractions, [float]$gap) {
  foreach ($fraction in $fractions) {
    Fill-Rounded $g $line $x $y ($w * $fraction) 8 4
    $y += $gap
  }
}

function New-Canvas([int]$w, [int]$h) {
  $bitmap = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($bitmap)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  return @($bitmap, $g)
}

# The icon: the accent's gradient square with the repo's symbol, drawn where the cover puts it
# (120,250, 120 px). $glyph draws the symbol in those coordinates.
function Draw-Icon($g, $cover, [scriptblock]$glyph) {
  Fill-Gradient $g (Get-Color $cover.Accent) (Get-Color $cover.AccentDark) 120 250 120 120 26
  & $glyph $g
}

# The cover, 1600 px wide plus $extra on each side: the ground and the glow fill it all, the
# content stays in the middle 1600x1000.
function Draw-Cover($g, $cover, [int]$extra) {
  $width = 1600 + 2 * $extra
  $g.Clear($ground)
  $glow = New-Object System.Drawing.Drawing2D.LinearGradientBrush((New-Object System.Drawing.Point 0, 0), (New-Object System.Drawing.Point $width, 1000), (Get-Color $cover.Accent 70), (Get-Color $cover.Accent 0))
  $g.FillRectangle($glow, 0, 0, $width, 1000)
  $glow.Dispose()
  $g.TranslateTransform($extra, 0)
  Draw-Icon $g $cover $cover.Glyph
  Write-Text $g $cover.Title 'Segoe UI Semibold' 60 (Get-Color '#ECEFF4') 112 400
  for ($i = 0; $i -lt $cover.Text.Count; $i++) {
    Write-Text $g $cover.Text[$i] 'Segoe UI' 28 (Get-Color '#A0A8B6') 120 (520 + $i * 46)
  }
  Fill-Rounded $g $frame 900 90 580 820 28
  for ($i = 0; $i -lt 3; $i++) { Fill-Rounded $g $line (936 + $i * 40) 122 22 22 11 }
  & $cover.Picture $g
  $g.ResetTransform()
}

# A capture of the interface inside the window's hollow (930,176, 520x700, as the cover leaves it):
# fitted to the hollow's width, what overflows at the bottom cut off, the corners rounded. $file is
# relative to screenshots/ next to this script. A shorter capture leaves the sheet's colour below.
function Draw-Screenshot($g, [string]$file = 'cover.png', [float]$x = 930, [float]$y = 176, [float]$w = 520, [float]$h = 700, [float]$r = 14) {
  $path = Join-Path (Join-Path $assets 'screenshots') $file
  if (-not (Test-Path $path)) { throw "Missing capture: $path" }
  $bytes = [System.IO.File]::ReadAllBytes($path)
  $stream = New-Object System.IO.MemoryStream (, $bytes)
  $image = [System.Drawing.Image]::FromStream($stream)
  $scale = $w / $image.Width
  $shown = [Math]::Min($h, $image.Height * $scale)
  $attributes = New-Object System.Drawing.Imaging.ImageAttributes
  $attributes.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)
  $clip = New-RoundedPath $x $y $w $h $r
  $state = $g.Save()
  $g.SetClip($clip)
  Fill-Rounded $g $sheet $x $y $w $h $r
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $destination = New-Object System.Drawing.RectangleF $x, $y, $w, $shown
  $g.DrawImage($image, [System.Drawing.Rectangle]::Round($destination), 0, 0, $image.Width, [int][Math]::Round($shown / $scale), [System.Drawing.GraphicsUnit]::Pixel, $attributes)
  $g.Restore($state)
  $attributes.Dispose(); $clip.Dispose(); $image.Dispose(); $stream.Dispose()
}

# The gallery of a plugin: one image per view, composed as the cover. On the left the view's title
# and text, on the right the window with the panel's capture (screenshots/panel/<Name>.png), 1600x1000,
# in screenshots/<Name>.png. $views: one @{ Name; Title; Text = @('...') } per view, where Name is the
# file name without extension (the manifest's screenshots[].path names the same file).
function Save-Gallery($cover, $views) {
  $folder = Join-Path $assets 'screenshots'
  foreach ($view in $views) {
    $script:galleryPanel = "panel/$($view.Name).png"
    $page = @{ Accent = $cover.Accent; AccentDark = $cover.AccentDark; Glyph = $cover.Glyph; Title = $view.Title; Text = $view.Text }
    $page.Picture = { param($g) Draw-Screenshot $g $script:galleryPanel }
    $canvas = New-Canvas 1600 1000
    Draw-Cover $canvas[1] $page 0
    $canvas[1].Dispose()
    $canvas[0].Save((Join-Path $folder "$($view.Name).png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $canvas[0].Dispose()
    Write-Output "screenshots/$($view.Name).png written"
  }
}

function Save-Images($cover) {
  $canvas = New-Canvas 1600 1000
  Draw-Cover $canvas[1] $cover 0
  $canvas[1].Dispose()
  $canvas[0].Save((Join-Path $assets 'cover.png'), [System.Drawing.Imaging.ImageFormat]::Png)
  $canvas[0].Dispose()

  # GitHub's preview is 2:1: the cover widened to 2000x1000, then scaled to 1280x640.
  $wide = New-Canvas 2000 1000
  Draw-Cover $wide[1] $cover 200
  $wide[1].Dispose()
  $social = New-Canvas 1280 640
  $social[1].DrawImage($wide[0], 0, 0, 1280, 640)
  $social[1].Dispose(); $wide[0].Dispose()
  $social[0].Save((Join-Path $assets 'social-preview.png'), [System.Drawing.Imaging.ImageFormat]::Png)
  $social[0].Dispose()

  # The icon, the cover's 120 px square drawn at 240 px on a transparent 256x256.
  $icon = New-Canvas 256 256
  $icon[1].Clear([System.Drawing.Color]::Transparent)
  $icon[1].Transform = New-Object System.Drawing.Drawing2D.Matrix(2, 0, 0, 2, -232, -492)
  Draw-Icon $icon[1] $cover $cover.Glyph
  $icon[1].Dispose()
  $icon[0].Save((Join-Path $assets 'icon.png'), [System.Drawing.Imaging.ImageFormat]::Png)
  $icon[0].Dispose()

  Write-Output 'cover.png, icon.png and social-preview.png written'
}

# The section colors the panel uses, in order (accent, success, warning, danger).
$bands = @((Get-Color '#7AA2F7'), (Get-Color '#78C88C'), (Get-Color '#E6B95A'), (Get-Color '#EB6E6E'))

# A note sheet: colored section bands, each followed by gray text lines.
function Draw-Note($g, [float]$x, [float]$y, [float]$w, [float]$h, [float]$scale) {
  Fill-Rounded $g $sheet $x $y $w $h (14 * $scale)
  $pad = 16 * $scale
  $cursor = $y + $pad
  $bandH = 16 * $scale
  $lineH = 6 * $scale
  for ($i = 0; $i -lt $bands.Count; $i++) {
    if ($cursor + $bandH -gt $y + $h - $pad) { break }
    Fill-Rounded $g $bands[$i] ($x + $pad) $cursor ($w - 2 * $pad) $bandH (5 * $scale)
    $cursor += $bandH + 9 * $scale
    foreach ($fraction in @(0.85, 0.62)) {
      if ($cursor + $lineH -gt $y + $h - $pad) { break }
      Fill-Rounded $g $line ($x + $pad) $cursor (($w - 2 * $pad) * $fraction) $lineH (3 * $scale)
      $cursor += $lineH + 7 * $scale
    }
    $cursor += 6 * $scale
  }
}

# The cover is also the plugin's in Orca's catalog, which is in English: its text stays in English.
$cover = @{
  Accent = '#7C5CDC'
  AccentDark = '#483496'
  Title = 'Obsidian Notes'
  Text = @("Your Obsidian vault in Orca's sidebar:", 'images, backlinks, callouts and links,', 'with the open note filling the panel.')
}

$cover.Glyph = {
  param($g)
  # El símbolo: una nota con sus bandas de sección.
  Draw-Note $g 145 266 70 88 0.55
}

$cover.Picture = {
  param($g)
  # La captura del panel con el vault de demostración, dentro de la ventana (assets/screenshots/cover.png).
  Draw-Screenshot $g
}

Save-Images $cover

# La galería del manifiesto: una imagen por vista, con la captura de assets/screenshots/panel/<Name>.png.
Save-Gallery $cover @(
  @{ Name = 'tree-light'; Title = 'Notes in a tree'; Text = @('Folders and notes of the vault,', 'with the count of each folder,', 'filtered as you type.') },
  @{ Name = 'search-light'; Title = 'Search the vault'; Text = @('Results grouped by folder,', 'with the line that', 'matched in each note.') },
  @{ Name = 'note-light'; Title = 'A note as written'; Text = @('Tags, a color for each section,', 'an image, a callout', 'and links that open notes.') },
  @{ Name = 'tree-dark'; Title = 'Notes in a tree'; Text = @('Folders and notes of the vault,', 'with the count of each folder,', 'filtered as you type.') },
  @{ Name = 'search-dark'; Title = 'Search the vault'; Text = @('Results grouped by folder,', 'with the line that', 'matched in each note.') },
  @{ Name = 'note-dark'; Title = 'A note as written'; Text = @('Tags, a color for each section,', 'an image, a callout', 'and links that open notes.') }
)
