"""Move the public site to another host name in one pass.

Written 2026-12-02 for the day the trailer site goes from marvellabs.shop to a .com host. Every public address in
the site is absolute in a handful of places a search engine reads (canonical link, share tags, structured data,
sitemap, robots.txt, llms.txt), and three places in code check the host by name (site-analytics.js: analytics only
runs on the listed hosts; tools/build-pages.py: which links count as our own; the tests). Missing one of them is how
a move silently loses its search standing or its analytics, so this does them together and proves nothing is left.

usage:  python3 tools/set-site-host.py NEW_HOST            report only: what would change
        python3 tools/set-site-host.py NEW_HOST --apply    change the files
        options: --from OLD_HOST (default: what the CNAME file says)   --root DIR (default: this repository)

It does not touch DNS, GitHub Pages settings or Search Console: the checklist it prints at the end is the part
people have to do. It never writes through a hard link (new file, then rename).
"""
from pathlib import Path
import argparse, os, re, subprocess, sys, tempfile, shutil

parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument('new_host')
parser.add_argument('--from', dest='old_host')
parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
parser.add_argument('--apply', action='store_true')
args = parser.parse_args()
root = args.root.resolve()
new = args.new_host.strip().lower().removeprefix('https://').strip('/')
old = (args.old_host or (root / 'CNAME').read_text().strip()).lower()
assert re.fullmatch(r'[a-z0-9-]+(\.[a-z0-9-]+)+', new), f'not a host name: {new}'
assert not new.startswith('www.'), 'give the bare host; the www form is handled as a second name'
if new == old:
    raise SystemExit(f'The site already uses {old}.')

TEXT = ('.html', '.xml', '.txt', '.json', '.js', '.mjs', '.cjs', '.py', '.md', '.css', '.webmanifest', '.yml', '.yaml')
SKIP_TOP = ('yesterday', 'LOCKED', 'variants', 'test', 'render-proofs', 'work', 'render-work', 'node_modules', '.git')
try:
    # tracked files AND new files not yet committed (a page added the same day must move host with the rest)
    names = [n for n in subprocess.check_output(['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], cwd=root, stderr=subprocess.DEVNULL).decode().split('\0') if n and (root / n).is_file()]
except (subprocess.CalledProcessError, FileNotFoundError):
    names = [str(p.relative_to(root)) for p in root.rglob('*') if p.is_file()]
names = [n for n in names if not n.split('/')[0].startswith(SKIP_TOP) and (n.endswith(TEXT) or n == 'CNAME') and n != 'tools/set-site-host.py']

# The host as a whole name only: not inside a longer name, and not the part of an e-mail address after the @.
pattern = re.compile(r'(?<![A-Za-z0-9.@-])(www\.)?' + re.escape(old) + r'(?![A-Za-z0-9-])')
changed, total = [], 0
for name in sorted(names):
    path = root / name
    try:
        text = path.read_text(encoding='utf8')
    except (UnicodeDecodeError, FileNotFoundError):
        continue
    moved, count = pattern.subn(lambda m: (m.group(1) or '') + new, text)
    if not count:
        continue
    changed.append((name, count)); total += count
    if args.apply:
        handle, temp = tempfile.mkstemp(dir=path.parent, prefix='.host-'); os.close(handle)
        Path(temp).write_text(moved, encoding='utf8'); shutil.copymode(path, temp); os.replace(temp, path)

print(f'{"CHANGED" if args.apply else "WOULD CHANGE"}: {old} -> {new}: {total} places in {len(changed)} files')
for name, count in changed:
    print(f'  {count:3d}  {name}')
if args.apply:
    left = [n for n, _ in changed if pattern.search((root / n).read_text(encoding='utf8'))]
    assert not left, f'still names {old}: {left}'
    assert (root / 'CNAME').read_text().strip() == new, 'CNAME was not moved'
    print(f'Checked: none of those files names {old} any more; CNAME says {new}.')

# Sentences a person has to reread: they describe how this site relates to the company site.
company = 'marvellabs.com'
notes = []
for name in ('about.html', 'llms.txt', 'analytics-privacy.html', 'index.html'):
    path = root / name
    if path.is_file():
        for line in re.findall(r'[^.<>]*corporate (?:web)?site[^.<>]*\.', path.read_text(encoding='utf8')):
            notes.append(f'  {name}: "{" ".join(line.split())[:150]}"')
if notes:
    print('\nREREAD BY HAND (wording about "the corporate site"; wrong if the new host IS the company site):')
    print('\n'.join(dict.fromkeys(notes)))

apex = new.count('.') == 1
print(f'''
WHAT PEOPLE STILL HAVE TO DO (in this order):
 1. DNS for {new}, by whoever manages that domain:
    {"four A records to GitHub Pages: 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153, and www as a CNAME to sourcgi-code.github.io" if apex else f"one CNAME record: {new} -> sourcgi-code.github.io"}
    {"WARNING: " + new + " serves the company's own Shopify site today. Pointing it here takes that site and every address it has in Google offline. A subdomain keeps both." if new == company else ""}
 2. Publish this change (the CNAME file sets the custom domain on GitHub Pages), then in the repository's
    Settings > Pages wait for the certificate and tick "Enforce HTTPS".
 3. Keep {old} answering with a permanent redirect to the same path on {new} for at least a year
    (GitHub Pages does not redirect an old custom domain by itself: use the registrar's forwarding with
    "forward path", or a redirect rule at the DNS provider).
 4. Google Search Console: add {new}, submit https://{new}/sitemap.xml, and use Change of Address from {old}.
    Bing Webmaster Tools: the same.
 5. Shopify (the checkout store): update the return/"continue shopping" links and any policy text naming {old}.
 6. Ads, LinkedIn, QR codes, e-mail signatures and the affiliate links: they keep working through step 3, but
    change them where it is cheap.
''')
