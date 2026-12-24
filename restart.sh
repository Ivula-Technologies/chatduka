here=$(cd "$(dirname "$0")" && pwd -P)
for p in /proc/[0-9]*; do
  case "$(readlink "$p/cwd" 2>/dev/null)" in
    "$here"/site/*) kill "${p#/proc/}" && echo "Stopped ${p#/proc/}" ;;
  esac
done
exit 0
