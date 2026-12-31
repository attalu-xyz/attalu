"""Does lying pay when the honest side is a crowd of ordinary people?

Truth is NO. The attacker owns every YES ticket and opens the dispute himself.
He knows all the numbers below and picks the plan with the highest mean profit:
how many stakes to make, and how many of the NO rounds to fill himself first, so
that honest people face a high stake at once. Honest people see a round with some
chance per day, and those who see it and dare put in all the cash they have left.

A pair costs 1 and somebody has to hold both halves, so whatever the ticket price
is, a round of n tickets needs n of cash from the honest side as a whole.
"""
import sys
import numpy as np

PAIRS = 1000
RUNS = 1500


def rounds(rule, base, count=30):
    """Stakes in order: YES, NO, YES, NO ..."""
    need, out = base, []
    for k in range(count):
        out.append(need)
        answered_by_no = k % 2 == 0
        if rule == 'double': need *= 2
        elif rule == 'lean': need *= 1 if answered_by_no else 2       # the book believed the truth
        elif rule == 'lean-wrong': need *= 2 if answered_by_no else 1  # the book believed the lie
        elif rule == 'triple': need *= 1 if answered_by_no else 3
    return out


def days(rule, k):
    """Days the honest side has to answer stake k."""
    return 3 if rule in ('lean', 'triple') or k >= 5 else 2 if k >= 3 else 1


def crowd(rng, people, cash):
    """Spare cash per person: most have little, a few have a lot."""
    w = rng.lognormal(0, 1, (RUNS, people))
    return w * (cash / np.exp(.5))


def play(rng, rule, base, people, cash, see, dare, stakes, own, budget, unsure, burn):
    """Mean profit of one plan and how often the lie wins."""
    s = rounds(rule, base)
    yes = s[0::2][:stakes]
    if sum(yes) + sum(s[1::2][:own]) > budget:
        return None
    purse = crowd(rng, people, cash) * rng.lognormal(0, unsure, (RUNS, 1))
    brave = rng.random((RUNS, people)) < dare
    alive = np.ones(RUNS, bool)          # dispute still running
    lie = np.zeros(RUNS, bool)
    honest = np.zeros(RUNS); paid = np.zeros(RUNS); profit = np.zeros(RUNS)
    mine = 0
    for i in range(stakes):
        paid[alive] += yes[i]
        need = s[2 * i + 1]
        if i < own:
            mine += need
            continue
        seen = rng.random((RUNS, people)) < 1 - (1 - see) ** days(rule, 2 * i)
        can = purse * (seen & brave)
        total = can.sum(1)
        ok = total >= need
        lost = alive & ~ok
        lie |= lost
        profit[lost] = PAIRS + (1 - burn) * honest[lost] - burn * paid[lost]
        alive &= ok
        used = np.where(ok, need / np.maximum(total, 1e-9), 0)
        purse = purse - can * (used * alive)[:, None]
        honest[alive] += need
    # The attacker stops: NO is final and his stakes go to those who staked NO.
    share = honest / np.maximum(honest + mine, 1e-9)
    profit[alive] = -(paid * share)[alive]
    return profit.mean(), lie.mean(), stakes, own


def best(rule, base, people, cash, see, dare=.7, budget=20000, unsure=0, burn=0):
    rng = np.random.default_rng(7)
    plans = [play(rng, rule, base, people, cash, see, dare, k, own, budget, unsure, burn)
             for k in range(1, 12) for own in {0, k // 2, k - 1}]
    return max(p for p in plans if p)


def safe(rule, budget, unsure, burn, see=.5, people=100):
    """Smallest crowd, in total cash, at which no plan pays."""
    for crowd_cash in (500, 1000, 2000, 3000, 5000, 8000, 12000, 20000, 35000, 60000, 100000):
        p = best(rule, 50, people, crowd_cash / people, see, budget=budget, unsure=unsure, burn=burn)
        if p[0] <= 0:
            return crowd_cash
    return None


def table(rule, base):
    print(f'\n{rule}, first stake {base}: best plan for the attacker, mean profit (how often the lie wins)')
    print(f'{"people x cash":>16}{"= crowd":>9}' + ''.join(f'{f"see {s:.0%}/day":>18}' for s in (.2, .5, .8)))
    for people, cash in ((20, 20), (20, 100), (100, 20), (100, 50), (300, 20), (300, 50), (1000, 20)):
        row = [best(rule, base, people, cash, s) for s in (.2, .5, .8)]
        print(f'{f"{people} x {cash}":>16}{people * cash:>9}' + ''.join(f'{f"{p:+.0f} ({w:.0%}) {k}/{o}":>18}' for p, w, k, o in row))


if __name__ == '__main__':
    assert rounds('double', 50, 4) == [50, 100, 200, 400] and rounds('lean', 50, 5) == [50, 50, 100, 100, 200]
    assert best('double', 50, 1000, 1000, .99, 1)[0] < 0 < best('double', 50, 5, 1, .1)[0]
    rule = sys.argv[1]
    RUNS = 600
    print(f'{rule}: crowd cash at which lying about a 1000-pair market stops paying')
    print(f'{"attacker cash":>15}{"knows the crowd":>17}{"has to guess it":>17}{"guess, 20% burnt":>18}')
    for budget in (500, 1000, 2500, 5000, 10000, 30000):
        print(f'{budget:>15}' + ''.join(f'{str(safe(rule, budget, u, b)):>{w}}' for u, b, w in ((0, 0, 17), (1, 0, 17), (1, .2, 18))))
