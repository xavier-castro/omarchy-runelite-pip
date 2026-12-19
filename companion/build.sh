#!/usr/bin/env bash
# Compile, test and package the companion against a locally cached RuneLite.
#   ./build.sh       compile, run tests, write build/pip-companion.jar
#   ./build.sh dev   also start a development RuneLite with the plugin built in,
#                    using a dedicated home outside the plugin checkout
set -euo pipefail

cd "$(dirname "$0")"
RUNELITE_REPO=${RUNELITE_REPO:-$HOME/.local/share/bolt-launcher/.runelite/repository2}
RUNELITE_VERSION=${RUNELITE_VERSION:-1.13.10}

for jar in "client-$RUNELITE_VERSION.jar" "runelite-api-$RUNELITE_VERSION-runtime.jar"; do
  [[ -f $RUNELITE_REPO/$jar ]] || { echo "missing $RUNELITE_REPO/$jar" >&2; exit 1; }
done
classpath="$RUNELITE_REPO/*"

rm -rf build/classes build/test-classes
javac --release 11 -Xlint:all -Werror -d build/classes -cp "$classpath" \
  $(find src/main/java -name '*.java')
cp -r src/main/resources/. build/classes/
javac --release 11 -d build/test-classes -cp "build/classes:$classpath" \
  $(find src/test/java -name '*.java')

test_runtime=$(mktemp -d)
trap 'rm -rf "$test_runtime"' EXIT
chmod 700 "$test_runtime"
XDG_RUNTIME_DIR=$test_runtime java -ea -cp "build/classes:build/test-classes:$classpath" \
  com.runelitepip.companion.PipCompanionPluginTest

jar --create --file build/pip-companion.jar -C build/classes .
echo "built build/pip-companion.jar"

if [[ ${1:-} == dev ]]; then
  dev_home="${XDG_DATA_HOME:-$HOME/.local/share}/runelite-pip/dev-home"
  mkdir -p -m 700 "$dev_home"
  rm -rf "$test_runtime"
  exec java -ea -Duser.home="$dev_home" \
    -cp "build/classes:build/test-classes:$classpath" \
    com.runelitepip.companion.PipCompanionDev --disable-telemetry
fi
