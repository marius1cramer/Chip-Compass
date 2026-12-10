import re,sys
def load(f):
    out=set()
    for l in open('/tmp/bionic/libc/'+f):
        l=l.split('#')[0].strip()
        if not l or '(' not in l: continue
        head=l[:l.index('(')].split()[-1]; arch=l[l.rindex(')')+1:].strip()
        archs=set(a.strip() for a in arch.split(','))
        if not (archs & {'all','lp64','arm64'}): continue
        name=head.split(':')[1] if ':' in head else head.split('|')[0]
        out.add(name.split('|')[0])
    return out
A=load('SYSCALLS.TXT')|load('SECCOMP_ALLOWLIST_COMMON.TXT')|load('SECCOMP_ALLOWLIST_APP.TXT')
B=load('SECCOMP_BLOCKLIST_COMMON.TXT')|load('SECCOMP_BLOCKLIST_APP.TXT')
ok=A-B
used=set()
for l in open(sys.argv[1],errors='ignore'):
    m=re.match(r'\d+ (\w+)\(',l)
    if m: used.add(m.group(1))
print('benutzt:',sorted(used))
print('NICHT ERLAUBT:',sorted(u for u in used if u not in ok))
