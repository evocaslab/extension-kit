#!/usr/bin/env bash
# Put a built extension, unpacked, into the folder the browser loads it from, replacing what an earlier run put there.
#
# Usage: replace-folder.sh --to DIR --marker NAME [--former-marker NAME] (--from BUILD_DIR | --check)
#   --to             the folder. It must be new, empty, or hold one of the markers: its content is replaced.
#   --marker         name of the file that marks the folder as this extension's.
#   --former-marker  a marker the folder may still carry from an earlier name of the app.
#   --from           the built extension (holds manifest.json).
#   --check          only say whether the folder may be used, before a long build.
set -euo pipefail

usage() {
    sed -n '2,9s/^# \{0,1\}//p' "${BASH_SOURCE[0]}"
}

fail() {
    echo "${1}" >&2
    exit "${2:-1}"
}

from=""
to=""
marker=""
former_marker=""
check=false
while [[ $# -gt 0 ]]; do
    case "${1}" in
    -h | --help) usage && exit 0 ;;
    --check) check=true && shift ;;
    --from | --to | --marker | --former-marker)
        [[ $# -ge 2 && -n ${2} ]] || fail "${1} needs a value." 2
        case "${1}" in
        --from) from=${2} ;;
        --to) to=${2} ;;
        --marker) marker=${2} ;;
        --former-marker) former_marker=${2} ;;
        esac
        shift 2
        ;;
    *) fail "Unknown argument: ${1}" 2 ;;
    esac
done

[[ -n ${to} && -n ${marker} ]] || fail "--to and --marker are required." 2
[[ ${marker} != */* && ${former_marker} != */* ]] || fail "A marker is a file name, not a path." 2
# `.` and `..` are in every folder, and a pattern would spare other files than the marker when the old ones go.
for name in "${marker}" "${former_marker}"; do
    [[ ${name} != . && ${name} != .. && ${name} != *[\*\?\[\\]* ]] || fail "A marker is a plain file name." 2
done
[[ ${check} == true || -n ${from} ]] || fail "Give --from or --check." 2
[[ ${to} == /* ]] || to=${PWD}/${to}

marked=false
[[ ! -e ${to}/${marker} ]] || marked=true
[[ -z ${former_marker} || ! -e ${to}/${former_marker} ]] || marked=true
if [[ -e ${to} && ${marked} == false ]]; then
    content=""
    [[ ! -d ${to} ]] || content=$(ls -A "${to}")
    if [[ ! -d ${to} || -n ${content} ]]; then
        fail "${to} exists and was not made by this script: give an empty or new folder."
    fi
fi
[[ ${check} == false ]] || exit 0

# Before anything is deleted: a failed or missing build must leave the installed copy as it is.
[[ -f ${from}/manifest.json ]] || fail "${from} holds no manifest.json: build the extension first."

first=true
[[ ! -e ${to}/manifest.json ]] || first=false
mkdir -p "${to}"
: >"${to}/${marker}"
find "${to}/" -mindepth 1 -maxdepth 1 ! -name "${marker}" -exec rm -rf {} +
cp -R "${from}/." "${to}/"

echo
if [[ ${first} == true ]]; then
    echo "Installed in ${to}"
    echo "Once: chrome://extensions (Edge: edge://extensions) -> Developer mode on -> Load unpacked -> that folder."
else
    echo "Updated ${to}"
    echo "Now: \"Update now\" at the top of the app (reopen it first), or the reload arrow on the extension's card."
fi
