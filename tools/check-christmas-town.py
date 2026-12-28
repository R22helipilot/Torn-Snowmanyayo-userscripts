"""Check the public userscript, identity, update channels and version bump."""
import argparse
import hashlib
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
FILE = 'christmas-town-helper.user.js'
URL = 'https://raw.githubusercontent.com/R22helipilot/Torn-Snowmanyayo-userscripts/main/' + FILE
DOC = ROOT / 'docs' / 'christmas-town-helper'
BASELINE = '5aa35089daca8fdb6867bd755f3e980916d45ce3dacd213627bc76ccf3fa644a'

def require(ok, why):
    if not ok:
        raise SystemExit('Release check failed: ' + why)

def get_meta(text):
    head, sep, body = text.partition('// ==/UserScript==')
    require(text.startswith('// ==UserScript==\n') and sep and body.strip(), 'missing metadata or script')
    entries = {}
    for line in head.splitlines()[1:]:
        hit = re.fullmatch(r'//\s+@(\S+)(?:\s+(.*))?', line)
        require(hit is not None, 'unrecognised header line')
        key, value = hit.groups()
        require(key not in entries, 'duplicate @' + key)
        entries[key] = (value or '').strip()
    return entries

def version(text):
    require(re.fullmatch(r'(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)', text), 'use major.minor.patch')
    return tuple(map(int, text.split('.')))

raw = (ROOT / FILE).read_bytes()
text = raw.decode('utf-8')
meta = get_meta(text)
expected = {
    'name':'Christmas Town Helper — iPad & PC', 'namespace':'steve.ct.helper.ipad',
    'license':'MIT','match':'https://www.torn.com/christmas_town.php*',
    'run-at':'document-start','grant':'unsafeWindow','inject-into':'page',
    'sandbox':'raw','noframes':'','updateURL':URL,'downloadURL':URL,
}
for key, value in expected.items():
    require(meta.get(key) == value,'wrong @' + key)
require(set(meta) == set(expected) | {'version','author','description'}, 'unexpected metadata or permission change')
require(meta['description'] and 'Snowmanyayo [4465060]' in meta['author'], 'author or description missing')
ver = meta['version']
current = version(ver)
require(current >= (4,0,4), 'version predates the public release')
require(re.findall(r"const CT_VERSION = '([^']+)';",text) == [ver], 'toolbar version does not match')
require("const CT_PREFIX = 'ctip:v4:';" in text, 'storage migration requires review')
require((DOC / 'LICENSE.txt').read_text(encoding='utf-8').strip() in text, 'licence or credits changed')
require(len(raw) < 2000000, 'review file size')
desc = (DOC / 'GREASYFORK-DESCRIPTION.html').read_text(encoding='utf-8')
require('559603' in desc and 'Snowmanyayo' in desc and 'Hardy' in desc and 'St_Evil' in desc and 'zstorm' in desc, 'description credits missing')
require(not re.search(r'<script|<iframe|javascript:|raw\.githubusercontent\.com',desc,re.I),'review listing markup or off-site install link')
digest=hashlib.sha256(raw).hexdigest()
if current == (4,0,4):
    require(digest==BASELINE,'4.0.4 is frozen. Bump both version fields before changing code')
parser=argparse.ArgumentParser()
parser.add_argument('--base',default='')
base=parser.parse_args().base
if base and base != '0'*40:
    require(re.fullmatch(r'[a-f0-9]{40}',base),'invalid comparison commit')
    def git(*args):
        return subprocess.check_output(['git',*args],cwd=ROOT)
    if git('ls-tree', base, '--', FILE).strip():
        prior=git('show',base+':'+FILE)
        old=version(get_meta(prior.decode('utf-8'))['version'])
        require(prior==raw or current > old, 'changed script must have a higher version than its base')
print('Verified',FILE,'v'+ver,digest)
