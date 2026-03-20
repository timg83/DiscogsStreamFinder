node build.js
Remove-Item -ErrorAction SilentlyContinue discogs-stream-finder.zip
$items = @('manifest.json','dist','popup','icons','oauth-callback.html')
Compress-Archive -Path $items -DestinationPath discogs-stream-finder.zip -Force
Write-Host "Packaged -> discogs-stream-finder.zip"
