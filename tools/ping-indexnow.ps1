# Tell IndexNow (Bing, and the engines that use Bing's index such as DuckDuckGo
# and ChatGPT Search; also Yandex, Seznam, Naver) that the site's pages changed.
# Run AFTER the website is live:   powershell -ExecutionPolicy Bypass -File tools\ping-indexnow.ps1
# Google does not use IndexNow; it reads sitemap.xml on its own.

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$site = 'https://www.aaryaplastopet.com'
$key  = '5f016e4d55ee480239cdf55084e65cd4'
$keyLocation = "$site/$key.txt"

# 1. Make sure the key file is live, or IndexNow will reject the ping.
$live = (Invoke-WebRequest -Uri $keyLocation -UseBasicParsing).Content.Trim()
if ($live -ne $key) { throw "Key file at $keyLocation does not match. Deploy the site first." }

# 2. Read every page address from the live sitemap.
[xml]$sitemap = (Invoke-WebRequest -Uri "$site/sitemap.xml" -UseBasicParsing).Content
$urls = @($sitemap.urlset.url | ForEach-Object { $_.loc.Trim() })
if ($urls.Count -eq 0) { throw 'No addresses found in sitemap.xml' }
Write-Host "Sending $($urls.Count) pages to IndexNow..."

# 3. Send them all in one request.
$body = @{
  host        = 'www.aaryaplastopet.com'
  key         = $key
  keyLocation = $keyLocation
  urlList     = $urls
} | ConvertTo-Json

$resp = Invoke-WebRequest -Uri 'https://api.indexnow.org/indexnow' -Method Post `
  -ContentType 'application/json; charset=utf-8' -Body $body -UseBasicParsing
Write-Host "IndexNow answered $($resp.StatusCode) (200 or 202 means accepted)."
