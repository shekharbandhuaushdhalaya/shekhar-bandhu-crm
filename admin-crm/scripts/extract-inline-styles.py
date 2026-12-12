#!/usr/bin/env python3
"""Move static `style={{...}}` literals into a file's style module.

Only literals whose body references nothing but theme tokens are touched; a
literal that reads a prop, a state value or a ternary stays inline. The style
entry is appended to the module's StyleSheet.create object and the call site
becomes `style={styles.<name>}`.

Usage: python3 scripts/extract-inline-styles.py <component> <style-module> [--dry-run]
       [--list] [--names map.json] [--ref styles]
"""
import re
import sys

TOKEN_RE = re.compile(r"^(Spacing|Radius|Motion|Shadows|Typography|colors|LightColors|DarkColors|Platform)$")
IDENT_RE = re.compile(r"(?<![.\w$'\"])([A-Za-z_$][\w$]*)")
KEY_RE = re.compile(r"([A-Za-z_$][\w$]*)\s*:")
STRING_RE = re.compile(r"'[^']*'|\"[^\"]*\"|`[^`]*`")
VALUE_TOKENS = {
    "flexDirection": {"row": "row", "column": "col"},
    "alignItems": {"center": "center", "flex-start": "start", "flex-end": "end", "stretch": "stretch"},
    "justifyContent": {"center": "center", "space-between": "between", "flex-end": "end", "flex-start": "start"},
}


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
        out.append((match.start(), i + 1, source[match.start():i + 1]))
    return out


def is_static(body):
    inner = body[len("style={"):-1]
    inner = KEY_RE.sub(":", STRING_RE.sub("", inner))
    return not {n for n in IDENT_RE.findall(inner) if not TOKEN_RE.match(n)}


def name_for(body):
    inner = body[len("style={"):-1].strip()
    tokens = []
    for spread in re.findall(r"\.\.\.(\w+)\.(\w+)", inner):
        tokens.append(spread[1])
    for key, value in re.findall(r"(\w+)\s*:\s*([^,}]+)", inner):
        if key in ("flexDirection", "alignItems", "justifyContent"):
            raw = value.strip().strip("'\"")
            tokens.append(VALUE_TOKENS.get(key, {}).get(raw, raw.replace("-", "")))
        elif key == "flex":
            tokens.append("fill" if value.strip() == "1" else f"flex{value.strip()}")
        elif key == "color":
            tail = value.strip().split(".")[-1]
            tokens.append(f"color{tail[:1].upper()}{tail[1:]}")
        else:
            tail = value.strip().split(".")[-1]
            tail = re.sub(r"[^A-Za-z0-9]", "", tail)
            tokens.append(f"{key}{tail[:1].upper()}{tail[1:]}" if tail else key)
    name = tokens[0] if tokens else "style"
    for token in tokens[1:]:
        name += token[:1].upper() + token[1:]
    return re.sub(r"[^A-Za-z0-9]", "", name)


def body_key(body):
    inner = re.sub(r"\s+", "", body[len("style={"):-1])
    return re.sub(r",\}$", "}", inner)


def existing_names(module):
    return set(re.findall(r"^\s+([A-Za-z0-9_]+):\s*\{", module, re.M))


def main():
    component_path, module_path = sys.argv[1], sys.argv[2]
    dry = "--dry-run" in sys.argv
    listing = "--list" in sys.argv
    names_path = None
    ref = "styles"
    for i, arg in enumerate(sys.argv):
        if arg == "--names":
            names_path = sys.argv[i + 1]
        if arg == "--ref":
            ref = sys.argv[i + 1]
    component = open(component_path).read()
    module = open(module_path).read()

    if listing:
        import json
        source = component
        for start, end, body in literals(source):
            if not is_static(body):
                continue
            line = source.count("\n", 0, start) + 1
            after = source[end:end + 70].replace("\n", " ")
            context = source[source.rfind("\n", 0, start) + 1:start].strip()[-60:] + " >> " + after
            print(json.dumps({"line": line, "context": context, "body": body[len("style={"):-1].strip()}))
        return

    names = {}
    if names_path:
        import json
        names = {re.sub(r",\}$", "}", re.sub(r"\s+", "", k)): v
                 for k, v in json.load(open(names_path)).items()}

    taken = existing_names(module)
    seen = {}
    entries = []
    pieces = []
    last = 0
    for start, end, body in literals(component):
        if not is_static(body):
            continue
        key = body_key(body)
        if key in names and not names[key]:
            continue
        if key in seen:
            name = seen[key]
        else:
            base = names.get(key) or name_for(body)
            name = base
            counter = 2
            while name in taken:
                name = f"{base}{counter}"
                counter += 1
            taken.add(name)
            seen[key] = name
            entries.append((name, body[len("style={"):-1].strip()))
        pieces.append(component[last:start])
        pieces.append(f"style={{{ref}.{name}}}")
        last = end
    pieces.append(component[last:])
    updated = "".join(pieces)

    if names_path and not any(key in names for key in seen):
        print(
            "warning: none of the names in %s matched an inline style - keys must be "
            "the literal body, e.g. \"{ flex: 1 }\", whitespace-insensitive" % names_path,
            file=sys.stderr,
        )

    base = updated if component_path == module_path else module
    closing = base.rfind("});")
    block = ",\n".join(f"  {name}: {body}" for name, body in entries)
    head = base[:closing].rstrip()
    if head.endswith(","):
        head = head[:-1]
    module_updated = f"{head},\n{block}\n{base[closing:]}" if entries else base

    print(f"{len(entries)} literals extracted from {component_path} into {module_path}")
    if dry:
        for name, body in entries[:10]:
            print(f"  {name}: {body[:70]}")
        return
    open(component_path, "w").write(updated)
    open(module_path, "w").write(module_updated)


if __name__ == "__main__":
    main()
