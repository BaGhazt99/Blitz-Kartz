param(
  [int]$Port = 5175,
  [switch]$BindAll
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootFull = [System.IO.Path]::GetFullPath($Root)

$MimeTypes = @{
  '.html' = 'text/html; charset=utf-8'
  '.htm'  = 'text/html; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'
  '.mjs'  = 'text/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.svg'  = 'image/svg+xml'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.webp' = 'image/webp'
  '.ico'  = 'image/x-icon'
  '.woff' = 'font/woff'
  '.woff2'= 'font/woff2'
}

function Resolve-StaticFile([string]$RawPath) {
  $PathOnly = ($RawPath -split '\?', 2)[0]
  $RelPath = [System.Uri]::UnescapeDataString($PathOnly.TrimStart('/'))
  if ([string]::IsNullOrWhiteSpace($RelPath)) {
    $RelPath = 'index.html'
  }
  $Candidate = [System.IO.Path]::GetFullPath((Join-Path $Root ($RelPath -replace '/', '\')))
  if (-not $Candidate.StartsWith($RootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
    return @{ Status = 403; Reason = 'Forbidden'; ContentType = 'text/plain; charset=utf-8'; Bytes = [System.Text.Encoding]::UTF8.GetBytes('Forbidden') }
  }
  if (Test-Path $Candidate -PathType Leaf) {
    $Ext = [System.IO.Path]::GetExtension($Candidate).ToLowerInvariant()
    $ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { 'application/octet-stream' }
    return @{ Status = 200; Reason = 'OK'; ContentType = $ContentType; Bytes = [System.IO.File]::ReadAllBytes($Candidate) }
  }
  return @{ Status = 404; Reason = 'Not Found'; ContentType = 'text/plain; charset=utf-8'; Bytes = [System.Text.Encoding]::UTF8.GetBytes("Not found: $RelPath") }
}

if ($BindAll) {
  $TcpListener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, $Port)
  $TcpListener.Start()

  Write-Host "BLITZ KARTZ running at http://0.0.0.0:$Port/ (TcpListener)"
  Write-Host "Serving: $Root"
  Write-Host "LAN access enabled. Open http://<your-pc-ip>:$Port/ on your iPad or phone."
  Write-Host "Press Ctrl+C to stop."

  try {
    while ($true) {
      $Client = $TcpListener.AcceptTcpClient()
      try {
        $Client.ReceiveTimeout = 5000
        $Client.SendTimeout = 5000
        $Stream = $Client.GetStream()
        $Reader = New-Object System.IO.StreamReader($Stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
        $RequestLine = $Reader.ReadLine()
        if ([string]::IsNullOrWhiteSpace($RequestLine)) { continue }

        while ($true) {
          $Line = $Reader.ReadLine()
          if ([string]::IsNullOrEmpty($Line)) { break }
        }

        $Parts = $RequestLine -split ' '
        $Method = if ($Parts.Length -ge 1) { $Parts[0].ToUpperInvariant() } else { 'GET' }
        $Target = if ($Parts.Length -ge 2) { $Parts[1] } else { '/' }

        $Res = Resolve-StaticFile $Target
        $Header = "HTTP/1.1 $($Res.Status) $($Res.Reason)`r`n" +
                  "Content-Type: $($Res.ContentType)`r`n" +
                  "Content-Length: $($Res.Bytes.Length)`r`n" +
                  "Cache-Control: no-cache`r`n" +
                  "Connection: close`r`n`r`n"
        $HeaderBytes = [System.Text.Encoding]::ASCII.GetBytes($Header)
        $Stream.Write($HeaderBytes, 0, $HeaderBytes.Length)
        if ($Method -ne 'HEAD' -and $Res.Bytes.Length -gt 0) {
          $Stream.Write($Res.Bytes, 0, $Res.Bytes.Length)
        }
        $Stream.Flush()
      } catch {
        # Ignore transient client disconnect
      } finally {
        $Client.Close()
      }
    }
  } finally {
    $TcpListener.Stop()
  }
} else {
  $Listener = New-Object System.Net.HttpListener
  $Prefix = "http://localhost:$Port/"
  $Listener.Prefixes.Add($Prefix)
  $Listener.Start()

  Write-Host "BLITZ KARTZ running at $Prefix"
  Write-Host "Serving: $Root"
  Write-Host "Press Ctrl+C to stop."

  try {
    while ($Listener.IsListening) {
      $Context = $Listener.GetContext()
      $Request = $Context.Request
      $Response = $Context.Response

      try {
        $Res = Resolve-StaticFile $Request.Url.AbsolutePath
        $Response.StatusCode = $Res.Status
        $Response.ContentType = $Res.ContentType
        $Response.Headers.Add('Cache-Control', 'no-cache')
        $Response.ContentLength64 = $Res.Bytes.Length
        if ($Request.HttpMethod -ne 'HEAD') {
          $Response.OutputStream.Write($Res.Bytes, 0, $Res.Bytes.Length)
        }
      } catch {
        $Response.StatusCode = 500
        $Bytes = [System.Text.Encoding]::UTF8.GetBytes($_.Exception.Message)
        $Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
      } finally {
        $Response.OutputStream.Close()
      }
    }
  } finally {
    $Listener.Stop()
    $Listener.Close()
  }
}
