#!/usr/bin/env python3
"""Static release checks only. Does not execute the userscript or call Torn."""
from hashlib import sha256
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "city-finds-enhanced.user.js"
BASELINE_VERSION = "1.3.2"
BASELINE_SHA256 = "58da284a59c9e02bbcdda469f47374f8e638c721676090e499ccb2f86087796e"
EXPECTED_NAME = "Torn - City Finds Enhanced"
EXPECTED_NAMESPACE = "https://www.torn.com/userscripts/snowmanyayo/city-finds-enhanced"
errors = []

def check(condition, message):
    if not condition:
        errors.append(message)

try:
    data = SOURCE.read_bytes()
    source = data.decode("utf-8")
except (OSError, UnicodeError) as exc:
    sys.exit(f"Cannot read the UTF-8 userscript: {exc}")

check(source.startswith("// ==UserScript==\n"), "Metadata must start at the first byte with LF line endings.")
check(source.count("// ==/UserScript==") == 1, "Exactly one metadata closing marker is required.")
header = source.split("// ==/UserScript==", 1)[0]
metadata = {}
for key, value in re.findall(r"^//\s+@(\S+)(?:[ \t]+([^\n]*))?$", header, re.MULTILINE):
    metadata.setdefault(key, []).append(value.strip())

def single(key):
    values = metadata.get(key, [])
    check(len(values) == 1, f"Expected exactly one @{key} entry.")
    return values[0] if len(values) == 1 else ""

check(single("name") == EXPECTED_NAME, "Keep the script name unchanged for existing installations.")
check(single("namespace") == EXPECTED_NAMESPACE, "Keep the namespace unchanged for existing installations.")
check(single("license") == "MIT", "The existing MIT licence must remain declared.")
version = single("version")
check(bool(re.fullmatch(r"\d+\.\d+\.\d+", version)), "Use a numeric three-part release version, such as 1.3.3.")
instance = re.search(r"document\.documentElement\.setAttribute\(INSTANCE, '([^']+)'\)", source)
check(bool(instance) and instance.group(1) == version, "The internal instance version must match @version.")
check(set(metadata.get("match", [])) == {
    "https://www.torn.com/city.php*", "https://torn.com/city.php*",
    "https://www.torn.com/preferences.php*", "https://torn.com/preferences.php*",
}, "Page access changed: review deliberately before updating this check.")
check(metadata.get("connect") == ["api.torn.com"], "Network permissions changed: review deliberately.")
check(not any(key in metadata for key in ("require", "resource", "inject-into")), "External dependencies or removed injection metadata need review.")
for name in ("highlight", "settings", "api-key"):
    check(f"city-finds-enhanced.{name}.v1" in source, f"Existing {name} storage identifier is missing.")
check(source.rstrip().endswith("})();"), "The complete script must end with })();")
check(not re.search(r"ApiKey\s+[A-Za-z0-9]{16}(?![A-Za-z0-9])", source), "A possible literal Torn API key was found; remove it before publication.")
if version == BASELINE_VERSION:
    check(sha256(data).hexdigest() == BASELINE_SHA256, "v1.3.2 must match the verified release exactly. Increment the version for deliberate code changes.")

if errors:
    for error in errors:
        print(f"FAIL: {error}", file=sys.stderr)
    sys.exit(1)
print(f"PASS: City Finds Enhanced {version}: metadata, identity and static release checks.")
print(f"SHA256: {sha256(data).hexdigest()}")
print("This does not test live Torn, API responses or browser compatibility and is not a complete secret scan.")
