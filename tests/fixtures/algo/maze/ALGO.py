"""The shortest way through joints that are open to their neighbours."""
WALL = [
    ".....",
    ".##..",
    "##...",
    "#.##.",
    "..##.",
    ".....",
]
OPEN = {f"{r}{c}": (r, c) for r, row in enumerate(WALL) for c, x in enumerate(row) if x == "."}


def ways(cell):
    r, c = int(cell[0]), int(cell[1])
    near = [f"{r + a}{c + b}" for a, b in ((-1, 0), (0, 1), (1, 0), (0, -1)) if 0 <= r + a < 9 and 0 <= c + b < 9]
    return [x for x in near if x in OPEN]


NEXT = {cell: ways(cell) for cell in OPEN}
START = {"items": list(OPEN), "at": {k: f"{r},{c}" for k, (r, c) in OPEN.items()}, "value": {"50": 0}}
DATA = {"next": NEXT, "from": "50", "to": "04"}
ENDS = ["00", "02", "03", "04", "10", "13", "14", "22", "23", "24", "31", "34", "40", "41", "44", "51", "52", "53", "54", "01"]
CASES = [{"next": NEXT, "from": "50", "to": e} for e in ENDS]


def fast(data, rec):
    ways, goal = data["next"], data["to"]
    far, came = {data["from"]: 0}, {}
    line = [data["from"]]
    while line:
        at = line.pop(0)
        for n in ways[at]:
            if n not in far:
                far[n] = far[at] + 1
                came[n] = at
                line.append(n)
        rec(look=[at], value={n: far[n] for n in line if came[n] == at})
        if goal in far:
            way = [goal]
            while way[-1] in came:
                way.append(came[way[-1]])
            rec(done=way, count=0)
            return far[goal]
    return None


def plain(data, rec):
    ways, goal, best = data["next"], data["to"], []

    def go(at, seen):
        rec(look=[at])
        if at == goal:
            if not best or len(seen) < len(best[0]):
                best[:] = [seen]
            return
        for n in ways[at]:
            if n not in seen:
                go(n, seen + [n])

    go(data["from"], [data["from"]])
    rec(done=best[0], count=0)
    return len(best[0]) - 1
