"""Verify localized documentation coverage, links, UTF-8 and preserved examples."""
from pathlib import Path
import json
import re
import subprocess
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
FILES = set(subprocess.check_output(
    ["git", "-C", str(ROOT), "ls-files", "-z"]
).decode("utf-8").split("\0")) - {""}


def read(name):
    return (ROOT / name).read_text(encoding="utf-8")


def fenced(text):
    return re.findall(r"(?ms)^\x60\x60\x60[^\n]*\n.*?^\x60\x60\x60[ \t]*$", text)


def verify():
    md = sorted(name for name in FILES if name.endswith(".md"))
    translations = [name for name in md if name.endswith(".de.md") or name.endswith("_de.md")]
    assert "README.de.md" in translations
    clients = [name for name in md if name.startswith("docs/clients/")
               and not name.endswith(".de.md") and not name.endswith(".ru.md")]
    assert clients
    for name in md:
        if name.endswith((".de.md", ".ru.md", "_de.md")):
            continue
        if name == ".github/ISSUE_TEMPLATE/bug_report.md":
            assert ".github/ISSUE_TEMPLATE/bug_report_de.md" in FILES
            continue
        translated = name[:-3] + ".de.md"
        assert translated in FILES, f"Missing German version: {name}"
        assert f"]({Path(translated).name})" in read(name), f"Missing German link: {name}"
    for name in clients:
        translated = name[:-3] + ".de.md"
        assert fenced(read(name)) == fenced(read(translated)), f"Configuration examples differ: {name}"
        assert f"]({Path(translated).name})" in read("docs/clients/README.de.md"), f"Unlisted client: {translated}"
    assert fenced(read("docs/configuration.md")) == fenced(read("docs/configuration.de.md")), "Profile example differs"
    server = read("tools/omoi-dev-host-mcp/server.mjs")
    tools = set(re.findall(r"registerTool\('([^']+)'", server))
    for name in ("README.md", "README.de.md", "README.ru.md"):
        documented = set(re.findall(r"(?m)^\| \x60([a-z_]+)\x60 \|", read(name)))
        assert tools <= documented, f"Missing tool names in {name}: {sorted(tools - documented)}"
    for name in md + ['llms.txt']:
        s = read(name)
        assert s.count("\x60\x60\x60") % 2 == 0, f"Unbalanced fences: {name}"
        assert "\ufffd" not in s and "@@BLOCK" not in s, f"Encoding or placeholder error: {name}"
        for url in re.findall(r"\]\(([^) \t\n]+)\)", s):
            if re.match(r"^(?:[a-z][a-z0-9+.-]*:|#|//)", url, re.I):
                continue
            path = unquote(url.split("#")[0])
            if not path:
                continue
            target = (ROOT / name).parent / path
            try:
                relative = target.resolve().relative_to(ROOT).as_posix()
            except ValueError:
                raise AssertionError(f"Link outside repository: {name}: {url}")
            assert relative in FILES or any(f.startswith(relative.rstrip("/") + "/") for f in FILES), f"Broken relative link: {name}: {url}"
        for block in re.findall(r"(?ms)^\x60\x60\x60json[ \t]*\n(.*?)^\x60\x60\x60[ \t]*$", s):
            if block.strip():
                json.loads(block)
    print(f"PASS: {len(translations)} German documents, {len(clients)} client guide pairs, "
          f"{len(tools)} tools in all README variants, relative links and JSON examples.")


if __name__ == "__main__":
    verify()
