#!/bin/bash
# A stand-in for an installed web app (WebAPK), for testing «قفل» on the emulator: a real one needs a Google
# account on the emulator to be minted. Chrome opens it like a real one only with WebAPK checks off:
#   adb shell "echo '_ --skip-webapk-verification' > /data/local/tmp/chrome-command-line"   (+ chrome://flags
#   «Enable command line on non-rooted devices»), then am force-stop com.android.chrome. Remove the file afterwards.
# usage: tests/android/fake-webapk.sh <suffix> <name> <https host> [same|own]   → installs org.chromium.webapk.<suffix>
#   same: Chrome's page in the web app's own task (how Chrome opens them now); own: in a task of its own (the older way)
set -euo pipefail
suffix=$1; name=$2; host=$3; mode=${4:-same}
sdk="${ANDROID_HOME:-$HOME/Library/Android/sdk}"; bt=$(ls -d "$sdk"/build-tools/* | tail -1); jar=$(ls -d "$sdk"/platforms/android-* | tail -1)/android.jar
w=$(mktemp -d); cd "$w"; mkdir -p src/f res/values res/xml res/drawable-xxxhdpi res/mipmap-anydpi-v26
m=org.chromium.webapk.shell_apk.
cat > AndroidManifest.xml <<X
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="org.chromium.webapk.$suffix" android:versionCode="1" android:versionName="1">
  <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="35"/>
  <application android:label="@string/short_name" android:icon="@mipmap/ic">
    <meta-data android:name="${m}shellApkVersion" android:value="1000"/>
    <meta-data android:name="${m}runtimeHost" android:value="com.android.chrome"/>
    <meta-data android:name="${m}runtimeHostApplicationName" android:value="Chrome"/>
    <meta-data android:name="${m}startUrl" android:value="https://$host/"/>
    <meta-data android:name="${m}scope" android:value="https://$host/"/>
    <meta-data android:name="${m}name" android:value="$name"/>
    <meta-data android:name="${m}shortName" android:value="$name"/>
    <meta-data android:name="${m}displayMode" android:value="standalone"/>
    <meta-data android:name="${m}orientation" android:value="default"/>
    <meta-data android:name="${m}themeColor" android:value="2147483648L"/>
    <meta-data android:name="${m}backgroundColor" android:value="2147483648L"/>
    <meta-data android:name="${m}webManifestUrl" android:value="https://$host/manifest.json"/>
    <meta-data android:name="${m}iconUrlsAndIconMurmur2Hashes" android:value=""/>
    <meta-data android:name="${m}distributor" android:value="browser"/>
    <meta-data android:name="${m}iconId" android:resource="@mipmap/ic"/>
    <meta-data android:name="${m}splashId" android:resource="@mipmap/ic"/>
    <meta-data android:name="${m}defaultBackgroundColorId" android:resource="@color/bg"/>
    <meta-data android:name="${m}isSplashIconMaskableBooleanId" android:resource="@bool/mask"/>
    <activity android:name="f.Launcher" android:exported="true" android:theme="@android:style/Theme.Translucent.NoTitleBar" android:excludeFromRecents="true" android:relinquishTaskIdentity="true">
      <intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter>
      <intent-filter><action android:name="android.intent.action.VIEW"/><category android:name="android.intent.category.DEFAULT"/><category android:name="android.intent.category.BROWSABLE"/><data android:scheme="https" android:host="$host" android:pathPrefix="/"/></intent-filter>
    </activity>
    <activity android:name="f.Splash" android:exported="false" android:theme="@android:style/Theme.Material.Light.NoActionBar"/>
  </application>
</manifest>
X
echo "<resources><string name=\"short_name\">$name</string><string name=\"name\">$name</string><color name=\"bg\">#ffffffff</color><bool name=\"mask\">false</bool></resources>" > res/values/s.xml
echo '<shortcuts xmlns:android="http://schemas.android.com/apk/res/android"/>' > res/xml/shortcuts.xml
echo '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/bg"/><foreground android:drawable="@drawable/fg"/></adaptive-icon>' > res/mipmap-anydpi-v26/ic.xml
python3 -c "
import zlib,struct
raw=b''.join(b'\x00'+bytes([200,40,90,255])*192 for _ in range(192))
c=lambda t,d: struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
open('res/drawable-xxxhdpi/fg.png','wb').write(b'\x89PNG\r\n\x1a\n'+c(b'IHDR',struct.pack('>IIBBBBB',192,192,8,6,0,0,0))+c(b'IDAT',zlib.compress(raw))+c(b'IEND',b''))"
if [ "$mode" = same ]; then go='i.putExtra("org.chromium.chrome.browser.webapk.splash_provided_by_webapk", true); startActivityForResult(i, 0);'
else go='i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); finish();'; fi
cat > src/f/Launcher.java <<X
package f; import android.app.Activity; import android.content.Intent; import android.os.Bundle;
public class Launcher extends Activity { @Override protected void onCreate(Bundle b) { super.onCreate(b);
  startActivity(new Intent(this, Splash.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); finish(); } }
X
cat > src/f/Splash.java <<X
package f; import android.app.Activity; import android.content.Intent; import android.os.Bundle;
public class Splash extends Activity { @Override protected void onCreate(Bundle b) { super.onCreate(b); if (b != null) return;
  Intent i = new Intent("com.google.android.apps.chrome.webapps.WebappManager.ACTION_START_WEBAPP").setPackage("com.android.chrome");
  i.putExtra("org.chromium.chrome.browser.webapp_url", "https://$host/").putExtra("org.chromium.chrome.browser.webapp_source", 0)
   .putExtra("org.chromium.chrome.browser.webapk_package_name", getPackageName()).putExtra("org.chromium.chrome.browser.webapk_force_navigation", true);
  $go }
  @Override protected void onActivityResult(int r, int c, Intent d) { finish(); } }
X
"$bt/aapt2" compile --no-crunch --dir res -o res.zip; "$bt/aapt2" link -o u.apk -I "$jar" --manifest AndroidManifest.xml res.zip
mkdir cls; javac -nowarn -source 11 -target 11 -classpath "$jar" -d cls src/f/*.java 2>/dev/null; "$bt/d8" --lib "$jar" --output . cls/f/*.class
zip -q u.apk classes.dex; "$bt/zipalign" -f 4 u.apk a.apk
keytool -genkeypair -keystore k.jks -storepass android -keypass android -alias a -keyalg RSA -dname CN=t -validity 100 >/dev/null 2>&1
"$bt/apksigner" sign --ks k.jks --ks-pass pass:android a.apk
adb install -r --no-incremental -i com.android.vending a.apk   # pieces: Chrome refuses; installer: Madar trusts only Play or the browser
rm -rf "$w"
