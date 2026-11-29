#!/usr/bin/env python3
"""Ελέγχει τα αρχεία των κεφαλαίων. Τρέξε:  python3 tools/check.py"""
import json, pathlib, re, sys

root = pathlib.Path(__file__).resolve().parent.parent / 'content'
book = json.loads((root / 'book.json').read_text(encoding='utf-8'))
errors = []
for n in book['ready']:
    path = root / f'{n:02d}.txt'
    if not path.exists():
        errors.append(f'{path.name}: λείπει το αρχείο'); continue
    sec = None; count = {}; quiz = []; reading = 0
    for i, line in enumerate(path.read_text(encoding='utf-8').splitlines(), 1):
        line = line.strip()
        where = f'{path.name}:{i}'
        if line.startswith('@'):
            sec = line[1:].split()[0]; count[sec] = count.get(sec, 0) + 1; continue
        if not line: continue
        if line.count('[[') != line.count(']]') or line.count('==') % 2 or line.count('**') % 2:
            errors.append(f'{where}: σημάδι [[ ]], == ή ** που δεν κλείνει')
        if re.search(r'\[\[(?![^|\]]+\|[^\]]+\]\])', line):
            errors.append(f'{where}: το [[λέξη|εξήγηση]] είναι λάθος')
        if re.search(r'[A-Za-z][Α-Ωα-ωά-ώ]|[Α-Ωα-ωά-ώ][A-Za-z]', line):
            errors.append(f'{where}: λατινικό γράμμα μέσα σε ελληνική λέξη')
        if sec in ('keywords', 'dates') and '::' not in line:
            errors.append(f'{where}: λείπει το ::')
        if sec == 'map' and len(line.split('|')) != 3:
            errors.append(f'{where}: ο χάρτης θέλει Όνομα | πλάτος | μήκος')
        if sec in ('story', 'glance', 'point', 'test'):
            reading += len(re.sub(r'\[\[([^|\]]+)\|[^\]]+\]\]', r'\1', line).split())
        if sec == 'quiz':
            if line[0] == '?': quiz.append({'*': 0, '-': 0, '!': 0})
            elif line[0] in '*-!' and quiz: quiz[-1][line[0]] += 1
            else: errors.append(f'{where}: άγνωστη γραμμή στο κουίζ')
    for s in ('meta', 'story', 'glance', 'point', 'keywords', 'dates', 'quiz'):
        if s not in count: errors.append(f'{path.name}: λείπει το @{s}')
    if not 4 <= count.get('point', 0) <= 6: errors.append(f'{path.name}: {count.get("point",0)} σημεία (θέλουμε 4-6)')
    if not 3 <= len(quiz) <= 6: errors.append(f'{path.name}: {len(quiz)} ερωτήσεις')
    for j, q in enumerate(quiz, 1):
        if q['*'] != 1 or q['-'] < 2 or q['!'] != 1:
            errors.append(f'{path.name}: ερώτηση {j} θέλει 1 σωστή (*), 2+ λάθος (-), 1 εξήγηση (!)')
    if reading > 750: errors.append(f'{path.name}: {reading} λέξεις, πάνω από 5 λεπτά')
    print(f'{path.name}: {reading} λέξεις, {count.get("point",0)} σημεία, {len(quiz)} ερωτήσεις')
ready = set(book['ready'])
for it in book['test']['terms'] + book['test']['dates']:
    if it['ch'] not in ready: errors.append(f'test: το κεφάλαιο {it["ch"]} δεν είναι έτοιμο')
print('\n'.join(errors) if errors else '✅ Όλα καλά')
sys.exit(1 if errors else 0)
