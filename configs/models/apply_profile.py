#!/usr/bin/env python3
"""nq.fleet model-profile switcher.

Applies one of the three model profiles (configs/models/profiles.json) to the
five things that actually consume a model id or budget envelope:

  1. ~/.config/opencode/opencode.jsonc        — `model` + `small_model` lines
  2. ~/.config/opencode/pstack-models.json     — the 9 pstack roles
  3. ~/.config/opencode/profile.json           — active profile record
  4. <repo>/fleet/fleet.yaml                    — 11 fleet role `model:` lines
  5. <repo>/fleet/fleet.yaml `budget:` block    — fleet budget envelope
                                                   (pangu-free / usd / hybrid)

It does NOT hand-edit provider definitions (the H provider is injected at
runtime by plugins), and it never touches generated trees (skills/, agents/,
commands/, manifest.json, vendor/pstack/). Only the id strings change.

Usage:
  python3 configs/models/apply_profile.py all-pangu      # switch now
  python3 configs/models/apply_profile.py pangu-priority
  python3 configs/models/apply_profile.py all-go
  python3 configs/models/apply_profile.py --list       # show profiles
  python3 configs/models/apply_profile.py --dry-run all-pangu   # preview only

Run: python3 configs/models/apply_profile.py --list
"""

import json
import os
import re
import sys
import pathlib

HERE = pathlib.Path(__file__).resolve().parent
REPO = HERE.parent.parent
PROFILES_PATH = HERE / 'profiles.json'
OPENCODE_HOME = pathlib.Path(
    os.environ.get('OPENCODE_HOME')
    or (pathlib.Path(os.environ.get('XDG_CONFIG_HOME', str(pathlib.Path.home() / '.config'))) / 'opencode'))
FLEET_YAML = REPO / 'fleet' / 'fleet.yaml'


def load_profiles():
    if not PROFILES_PATH.exists():
        die('profile definitions not found: %s' % PROFILES_PATH)
    return json.loads(PROFILES_PATH.read_text(encoding='utf-8'))


def die(msg):
    sys.stderr.write('model-profile: %s\n' % msg)
    sys.exit(1)


def parse_args(argv):
    if '--list' in argv:
        return {'list': True, 'name': None, 'dry_run': False}
    dry = '--dry-run' in argv
    argv = [a for a in argv if a != '--dry-run']
    if len(argv) != 1:
        die('usage: apply_profile.py [--list|--dry-run] <profile-id>')
    return {'list': False, 'name': argv[0], 'dry_run': dry}


def main(argv):
    args = parse_args(argv)
    profiles = load_profiles()
    if args['list']:
        print('available profiles (configs/models/profiles.json):')
        for pid, p in profiles.items():
            print('  %-16s %s' % (pid, p.get('label', '')))
        return 0
    if args['name'] not in profiles:
        die('unknown profile %r; available: %s' % (args['name'], ', '.join(profiles)))
    apply_profile(profiles[args['name']], dry_run=args['dry_run'])
    return 0


def apply_profile(p, dry_run=False):
    apply_openencode_jsonc(p, dry_run)
    apply_pstack_models(p, dry_run)
    apply_profile_json(p, dry_run)
    apply_fleet_yaml(p, dry_run)
    apply_fleet_yaml_budget(p, dry_run)
    print(('DRY-RUN ' if dry_run else 'APPLIED ') + p['id'] + ' — restart opencode to register pstack roles')


def rewrite_json(path, transform, dry_run):
    if not path.exists():
        die('missing file: %s' % path)
    data = json.loads(path.read_text(encoding='utf-8'))
    out = transform(data)
    if dry_run:
        print('would rewrite %s' % path)
        return
    path.write_text(json.dumps(out, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')


def apply_openencode_jsonc(p, dry_run):
    path = OPENCODE_HOME / 'opencode.jsonc'
    if not path.exists():
        die('missing %s' % path)
    text = path.read_text(encoding='utf-8')
    m_model = p.get('main', '')
    m_small = p.get('small', '')
    new, n1 = re.subn(r'(?m)^(\s*)"model"\s*:\s*"[^"]+"', lambda m: m.group(1) + '"model": "%s"' % m_model, text)
    new, n2 = re.subn(r'(?m)^(\s*)"small_model"\s*:\s*"[^"]+"', lambda m: m.group(1) + '"small_model": "%s"' % m_small, new)
    if n1 == 0 or n2 == 0:
        die('opencode.jsonc: matched model=%d small_model=%d — check shape' % (n1, n2))
    print('  opencode.jsonc: model=%s small_model=%s' % (m_model, m_small))
    if not dry_run:
        path.write_text(new, encoding='utf-8')


def apply_pstack_models(p, dry_run):
    path = OPENCODE_HOME / 'pstack-models.json'
    if not path.exists():
        die('missing %s' % path)
    data = json.loads(path.read_text(encoding='utf-8'))
    roles = data.get('roles', {})
    want = p.get('pstackRoles', {})
    for key, val in want.items():
        roles[key] = val
    data['roles'] = roles
    if dry_run:
        print('would rewrite pstack-models.json roles')
        return
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')


def apply_profile_json(p, dry_run):
    path = OPENCODE_HOME / 'profile.json'
    now = __import__('datetime').datetime.now().astimezone().isoformat(timespec='seconds')
    rec = {'profile': p['id'], 'model': p.get('main'), 'switched_at': now}
    if dry_run:
        print('would rewrite profile.json -> %s' % p['id'])
        return
    path.write_text(json.dumps(rec, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')


def apply_fleet_yaml(p, dry_run):
    if not FLEET_YAML.exists():
        die('missing %s' % FLEET_YAML)
    text = FLEET_YAML.read_text(encoding='utf-8')
    want = p.get('fleetRoles', {})
    for role_id, model in want.items():
        # match the `model: "..."` line only inside the `- id: <role_id>` block
        pat = re.compile(
            r'(-\s+id:\s*' + re.escape(role_id) + r'\b.*?\n\s*model:\s*")[^"]+(")',
            re.S)
        new, n = pat.subn(lambda m: m.group(1) + model + m.group(2), text, count=1)
        if n == 0:
            die('fleet.yaml: no model line found under role %s' % role_id)
        text = new
    if dry_run:
        print('would rewrite fleet.yaml model lines (%d roles)' % len(want))
        return
    FLEET_YAML.write_text(text, encoding='utf-8')


BUDGET_KEYS = (
    'cost_model',
    'cost_usd_per_token',
    'fleet_daily_usd',
    'standing_daily_usd',
    'fleet_daily_tokens',
    'standing_daily_tokens',
    'verification_share_min',
)


def format_budget_value(key, val):
    if key == 'cost_model':
        return '"%s"' % str(val)
    if key in ('fleet_daily_tokens', 'standing_daily_tokens'):
        return str(int(val))
    if key in ('fleet_daily_usd', 'standing_daily_usd'):
        return '%.1f' % float(val)
    if key == 'verification_share_min':
        return '%.2f' % float(val)
    return str(float(val))


# Rewrite only the `budget:` block (between `^budget:` and the next top-level
# key, i.e. `roles:`). The seven keys are re-substituted in place; comment lines
# and the rest of the file are left untouched. die() if any key line is missing,
# matching the per-role writer's strictness.
def apply_fleet_yaml_budget(p, dry_run):
    want = p.get('budget') or {}
    missing = [k for k in BUDGET_KEYS if k not in want]
    if missing:
        die('profile %s: budget block missing keys: %s' % (p.get('id'), ', '.join(missing)))
    if not FLEET_YAML.exists():
        die('missing %s' % FLEET_YAML)
    text = FLEET_YAML.read_text(encoding='utf-8')
    block = re.search(r'(?ms)^budget:[^\n]*\n(.*?)(?=^\S|\Z)', text)
    if not block:
        die('fleet.yaml: no budget block found')
    body = block.group(1)
    new_body = body
    for key in BUDGET_KEYS:
        val = format_budget_value(key, want[key])
        pattern = re.compile(r'(?m)^(\s*' + re.escape(key) + r'\s*:\s*)[^\n]*$')
        new_body, n = pattern.subn(lambda m: m.group(1) + val, new_body, count=1)
        if n == 0:
            die('fleet.yaml: budget key not found: %s' % key)
    if new_body == body:
        return
    new_text = text[:block.start(1)] + new_body + text[block.end(1):]
    if dry_run:
        print('would rewrite fleet.yaml budget: %s' % p.get('id'))
        return
    FLEET_YAML.write_text(new_text, encoding='utf-8')


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
