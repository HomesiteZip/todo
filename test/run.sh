# 배포된 설치 파일이 실제로 설치되고 열리는지 확인
adb wait-for-device; curl -fsSL -o /tmp/w.apk https://homesitezip.github.io/todo/haruzip-widget.apk; mkdir -p out
(sha256sum /tmp/w.apk; adb install /tmp/w.apk; adb shell am start -W -n app.haruzip.widget/.MainActivity; sleep 4; adb shell uiautomator dump /sdcard/r.xml; adb shell cat /sdcard/r.xml | grep -o 'text="[^"]\+"'; adb shell dumpsys package app.haruzip.widget | grep -E "versionName|targetSdk") > out/release.txt 2>&1
adb uninstall app.haruzip.widget
adb wait-for-device; adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell appwidget grantbind --package app.haruzip.widget --user 0
python3 test/mock.py > out/server.txt 2>&1 &
sleep 2; set -o pipefail
python3 test/e2e.py 2>&1 | tee out/test.txt

adb logcat -d > /tmp/lc.txt; grep -E "haru|AndroidRuntime|RemoteViews|AppWidget" /tmp/lc.txt | tail -80 > out/log.txt; true
