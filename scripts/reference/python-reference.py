"""Génère les valeurs de référence Python/Flask utilisées par les tests (tests/fixtures/python-reference.json).

Lancer avec un Python qui a Flask : python scripts/reference/python-reference.py
"""
import json, random, types, os
from flask import Flask, jsonify
import werkzeug.utils as wu

# Comportement Linux (production), même lancé sous Windows.
wu.os = types.SimpleNamespace(sep="/", name="posix", path=types.SimpleNamespace(altsep=None))

random.seed(42)
app = Flask(__name__)

json_inputs = [
    r'{"b":1,"a":[1.0,2.50,-0,1e5,1E-7,0.0001,1e16,123456789012345678901234567890,-0.0,6.94]}',
    r'{"é":"crème brûlée","emoji":"🍎🍏","ctrl":"a\u0001b\n\t\"\\/","del":"\u007f","z":null,"t":true,"f":false}',
    r'[{"Z":1,"a":2,"_":3,"É":4,"e":5,"😀":6,"￿":7}]',
    '"seul"', '42', '3.14159', '[]', '{}',
    '[1e308, 1e-308, 5e-324, 0.1, 0.30000000000000004, 1e21, 1e-6, 1e-5, 123e-2, 1.5e300]',
]
for _ in range(300):
    x = random.choice([random.random() * 10 ** random.randint(-12, 22), random.randint(-10**20, 10**20), random.uniform(-1, 1)])
    json_inputs.append(json.dumps({"v": x, "neg": -x}))

out = {"jsonify": [], "secure_filename": []}
with app.app_context():
    for s in json_inputs:
        out["jsonify"].append({"input": s, "output": jsonify(json.loads(s)).get_data(as_text=True)})

names = ["Test nonreg été (1).txt", "../../etc/passwd", "  espaces   multiples .zip", "日本.txt", "日本",
         "Ça_marche!.PDF", ".bashrc", "archive.tar.gz", "__init__.py", "a/b\\c.zip", "con.txt", "fichier.",
         "Œuvre ﬁnale—v2.docx", "tab\there.md", "émoji 🍎.png", "...", "x.y.z", " nbsp .zip",
         "mon projet (final) [v2].7z", "-tiret-.zip", "a..b", "_.zip"]
for n in names:
    s = wu.secure_filename(n)
    out["secure_filename"].append({"input": n, "output": s, "ext": os.path.splitext(s)[1]})

path = os.path.join(os.path.dirname(__file__), "..", "..", "tests", "fixtures", "python-reference.json")
with open(path, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
print(len(out["jsonify"]), "jsonify,", len(out["secure_filename"]), "noms")
