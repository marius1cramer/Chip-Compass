# Study-Modul (study.js) in die Oberfläche einsetzen
p='/mnt/user-data/outputs/chip-compass.html'; s=open(p).read()
i=s.index('/*STUDY-START*/'); j=s.index('/*STUDY-END*/',i)+len('/*STUDY-END*/')
s=s[:i]+open('/home/claude/src/study.js').read().strip()+s[j:]
open(p,'w').write(s)
