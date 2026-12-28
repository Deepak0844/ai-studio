"""Runs a film's ALGO.py in the sealed box and writes down every step it takes.

python3 -I run_algo.py ALGO.py RUN.json

ALGO.py holds START, DATA, CASES, fast(data, rec) and plain(data, rec). Both ways get their own copy of the data and must give
the same answer. A fault in ALGO.py is written as {"problem": "..."}: the app gives it to the AI that wrote the file.
"""
import importlib.util
import json
import sys
import traceback

MAX_STEPS = 400
CASES = 20


class Problem(Exception):
    pass


def copy(value):
    return json.loads(json.dumps(value))


def where(error):
    """The line of ALGO.py an error came from, in one sentence."""
    line = getattr(error, "lineno", None) if isinstance(error, SyntaxError) else None
    if line is None:
        lines = [f.lineno for f in traceback.extract_tb(error.__traceback__) if f.filename.endswith("ALGO.py")]
        line = lines[-1] if lines else None
    return f"film/ALGO.py{f', line {line}' if line else ''}: {type(error).__name__}: {str(error)[:300]}"


def start_of(module):
    start = getattr(module, "START", None)
    if not isinstance(start, dict) or not isinstance(start.get("items"), list) or not start["items"]:
        raise Problem('film/ALGO.py needs START = {"items": [...]}: the name of every item, as text.')
    items = [str(i) for i in start["items"]]
    if len(set(items)) != len(items):
        raise Problem("Two items in START have the same name.")
    out = {"items": items}
    for key in ("link", "value", "at"):
        given = start.get(key) or {}
        out[key] = {str(k): (v if key == "value" or v is None else str(v)) for k, v in given.items()}
    return out


def run(way, name, data, items=None):
    """One way on one input: its steps, how many count, and its answer. items: the names a step may use (None: not checked)."""
    steps = []

    def rec(look=(), out=(), done=(), link=None, value=None, at=None, count=1):
        if len(steps) >= MAX_STEPS:
            raise Problem(f"{name}() takes more than {MAX_STEPS} steps: use smaller data, so a viewer can follow it.")
        step = {}
        for key, names in (("look", look), ("out", out), ("done", done)):
            names = [names] if isinstance(names, (str, int)) else names
            if len(names):
                step[key] = [str(n) for n in names]
        for key, change in (("link", link), ("value", value), ("at", at)):
            if change:
                step[key] = {str(k): (v if key == "value" or v is None else str(v)) for k, v in change.items()}
        if items is not None:
            used = [n for k in ("look", "out", "done") for n in step.get(k, [])] + [n for k in ("link", "value", "at") for n in step.get(k, {})] + [n for n in step.get("link", {}).values() if n is not None]
            for n in used:
                if n not in items:
                    raise Problem(f'{name}(): a step names the item "{n}", but "{n}" is not in START.')
        step["count"] = 1 if count else 0
        steps.append(step)

    answer = way(copy(data), rec)
    return {"steps": steps, "count": sum(s["count"] for s in steps), "answer": copy(answer)}


def film(path):
    spec = importlib.util.spec_from_file_location("ALGO", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    start = start_of(module)
    for name in ("fast", "plain"):
        if not callable(getattr(module, name, None)):
            raise Problem(f"film/ALGO.py needs a function {name}(data, rec).")
    if not hasattr(module, "DATA"):
        raise Problem("film/ALGO.py needs DATA, what both ways are given.")
    cases = getattr(module, "CASES", None)
    if not isinstance(cases, list) or len(cases) != CASES:
        raise Problem(f"film/ALGO.py needs CASES, a list of exactly {CASES} cases (other inputs like DATA).")
    items, out = set(start["items"]), {"start": start}
    for name in ("fast", "plain"):
        way = getattr(module, name)
        out[name] = run(way, name, module.DATA, items)
        if run(way, name, module.DATA, items) != out[name]:
            raise Problem(f"{name}() takes different steps each time it runs: use no random numbers, time or set order.")
        if not out[name]["steps"]:
            raise Problem(f"{name}() never calls rec(...), so there is no step to show.")
    wrong, counts = [], {"fast": 0, "plain": 0}
    for i, case in enumerate(cases):
        both = {name: run(getattr(module, name), name, case) for name in counts}
        for name in counts:
            counts[name] += both[name]["count"]
        if both["fast"]["answer"] != both["plain"]["answer"]:
            wrong.append(i)
    if out["fast"]["answer"] != out["plain"]["answer"]:
        wrong.insert(0, -1)  # -1: the film's own data
    out["cases"] = {"n": CASES, "wrong": wrong, "fastAvg": round(counts["fast"] / CASES, 1), "plainAvg": round(counts["plain"] / CASES, 1)}
    return out


def main(code, result):
    try:
        out = film(code)
        text = json.dumps(out)
    except Problem as e:
        text = json.dumps({"problem": str(e)})
    except BaseException as e:  # a sys.exit() in ALGO.py too
        text = json.dumps({"problem": where(e)})
    with open(result, "w", encoding="utf-8") as f:
        f.write(text)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
