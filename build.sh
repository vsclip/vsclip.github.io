#!/bin/bash
# Đóng gói thành phone-clip.vsix (file .vsix thực chất là file zip)
set -e
cd "$(dirname "$0")"
V=$(node -p "require('./package.json').version")
T=$(mktemp -d); mkdir -p "$T/extension/media"
cp package.json extension.js receiver.js setup-page.js "$T/extension/"
cp media/qrcode.js "$T/extension/media/"
cat > "$T/[Content_Types].xml" <<X
<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension=".json" ContentType="application/json"/><Default Extension=".js" ContentType="application/javascript"/><Default Extension=".vsixmanifest" ContentType="text/xml"/></Types>
X
cat > "$T/extension.vsixmanifest" <<X
<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
<Metadata><Identity Language="en-US" Id="phone-clip" Version="$V" Publisher="local"/><DisplayName>Phone Clip</DisplayName><Description xml:space="preserve">Beta</Description><Categories>Other</Categories><Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="^1.80.0"/><Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="ui"/></Properties></Metadata>
<Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation><Dependencies/>
<Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/></Assets>
</PackageManifest>
X
rm -f phone-clip.vsix
(cd "$T" && zip -qr -X out.vsix . ) && mv "$T/out.vsix" phone-clip.vsix
echo "Xong: phone-clip.vsix ($V)"
