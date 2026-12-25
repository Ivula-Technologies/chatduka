/** Small path matcher: ** crosses folders, * stays inside one, {a,b} is either. Case-insensitive. */
export function globToRegExp(glob) {
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        i++;
        if (glob[i + 1] === "/") { i++; out += "(?:.*/)?"; } else out += ".*";
      } else out += "[^/]*";
    } else if (c === "{") {
      const end = glob.indexOf("}", i);
      if (end < 0) { out += "\\{"; continue; }
      out += "(?:" + glob.slice(i + 1, end).split(",").map(escape).join("|") + ")";
      i = end;
    } else out += escape(c);
  }
  return new RegExp("^" + out + "$", "i");
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const matchesAny = (path, globs = []) => globs.some((g) => globToRegExp(g).test(path));
