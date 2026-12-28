"""Turning a chain round: every link must point to the one before it."""
ORDER = ["1", "2", "3", "4"]


def chain(order):
    return {a: b for a, b in zip(order, order[1:] + [None])}


START = {"items": ORDER, "value": {c: int(c) for c in ORDER}, "link": chain(ORDER)}
DATA = {"first": "1", "next": chain(ORDER)}


def shuffled(seed):
    left, out = list(ORDER), []
    while left:
        out.append(left.pop(seed % len(left)))
        seed = seed * 7 + 3
    return out


CASES = [{"first": shuffled(s)[0], "next": chain(shuffled(s))} for s in range(20)]


def fast(data, rec):
    link, at, prev = data["next"], data["first"], None
    while at:
        after = link[at]
        link[at] = prev
        rec(look=[at], link={at: prev}, done=[at])
        prev, at = at, after
    return [prev, link]


def plain(data, rec):
    link, first, end, last = data["next"], data["first"], None, None
    while end != first:
        at = first
        while link[at] != end:
            rec(look=[at])
            at = link[at]
        before = first
        while before != at and link[before] != at:
            before = link[before]
        new = None if at == first else before
        rec(look=[at], link={at: new}, done=[at])
        last = last or at
        end = at
        turned = data.setdefault("turned", {})
        turned[at] = new
        if at == first:
            break
    return [last, data["turned"]]
