#!/usr/bin/env python3
"""List style={{...}} literals in a file and say which are static.

A literal is static when its body references no identifier other than the theme
tokens that the style factory closes over. Those are safe to move into the
stylesheet; anything reading a prop, a state value or a conditional is not.

Usage: python3 scripts/inline-audit.py <file> [--show]
"""
import re
import sys

TOKEN_RE = re.compile(r"^(Spacing|Radius|Motion|Shadows|Typography|colors|LightColors|DarkColors|Platform|fontFamily)\b")
IDENT_RE = re.compile(r"(?<![.\w$'\"])([A-Za-z_$][\w$]*)")
# property keys and string values are not references
KEY_RE = re.compile(r"([A-Za-z_$][\w$]*)\s*:")
STRING_RE = re.compile(r"'[^']*'|\"[^\"]*\"|`[^`]*`")


def literals(source):
    out = []
    for match in re.finditer(r"style=\{\{", source):
        depth, i = 0, match.end() - 2
        while i < len(source):
            if source[i] == "{":
                depth += 1
            elif source[i] == "}":
                depth -= 1
                if depth == 0:
                    break
            i += 1
        out.append((match.start(), source[match.start():i + 1]))
    return out


def classify(body):
    inner = body[len("style={"):-1]
    inner = KEY_RE.sub(":", STRING_RE.sub("", inner))
    idents = {
        name for name in IDENT_RE.findall(inner)
        if not TOKEN_RE.match(name) and name not in {"true", "false", "null", "undefined"}
    }
    return not idents, sorted(idents)


def main():
    path = sys.argv[1]
    show = "--show" in sys.argv
    source = open(path).read()
    static = 0
    for offset, body in literals(source):
        ok, idents = classify(body)
        line = source.count("\n", 0, offset) + 1
        if ok:
            static += 1
            if show:
                print(f"STATIC  {line:5}  {' '.join(body.split())[:110]}")
        elif show:
            print(f"dynamic {line:5}  uses {idents}  {' '.join(body.split())[:80]}")
    print(f"{static} static of {len(literals(source))} literals in {path}")


if __name__ == "__main__":
    main()
