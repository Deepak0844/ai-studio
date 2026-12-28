"""Finding one number behind doors that stand in order."""
N = 64


def numbers(seed):
    out, x = [], 40 + seed % 9
    for i in range(N):
        x += 7 + (i * 5 + seed * 3) % 11
        out.append(x)
    return out


BOX = numbers(2)
START = {"items": [str(i) for i in range(N)], "value": {str(i): v for i, v in enumerate(BOX)}}
DATA = {"box": BOX, "want": BOX[46]}
SPOTS = [0, 2, 5, 9, 13, 17, 21, 24, 28, 31, 33, 37, 41, 44, 48, 52, 57, 60, 63, None]
CASES = [{"box": numbers(s), "want": numbers(s)[p] if p is not None else 1} for s, p in enumerate(SPOTS)]


def fast(data, rec):
    box, want = data["box"], data["want"]
    rec(look=range(8), count=0)  # the first row, so that its order is seen
    lo, hi = 0, len(box) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if box[mid] == want:
            rec(look=[mid], out=[i for i in range(lo, hi + 1) if i != mid], done=[mid])
            return mid
        if box[mid] < want:
            rec(look=[mid], out=range(lo, mid + 1))
            lo = mid + 1
        else:
            rec(look=[mid], out=range(mid, hi + 1))
            hi = mid - 1
    return None


def plain(data, rec):
    for i, number in enumerate(data["box"]):
        if number == data["want"]:
            rec(look=[i], done=[i])
            return i
        rec(look=[i], out=[i])
    return None
