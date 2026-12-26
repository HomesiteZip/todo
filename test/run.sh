adb wait-for-device; adb install -r app/build/outputs/apk/debug/app-debug.apk
python3 test/mock.py > out/server.txt 2>&1 &
sleep 2; set -o pipefail
python3 test/e2e.py 2>&1 | tee out/test.txt
