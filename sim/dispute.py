"""Attack simulation of the dispute ladder. Truth is always NO; the attacker says YES.

Whoever makes a claim stakes tickets of the opposite side. A pair costs 1 and
always redeems for 1, so a staker keeps the other half and can sell it while the
market still has buyers. Three rules are compared:

  double  every answer stakes twice the previous stake
  lean    the claim the market believed before the dispute only has to match the
          previous stake; the other claim has to double it
  cap     like double, but after ROUNDS answers the market pays at the price it
          had before the dispute
"""
import random

PAIRS = 1000   # open interest
BASE = 50      # first stake, 5% of the pairs
ROUNDS = 5


def stake_cost(n, price_kept, depth):
    """Cash tied up to stake n tickets, and what is left of the buyers' cash."""
    sold = min(n, depth / price_kept)
    return n - sold * price_kept, depth - sold * price_kept


def ladder(attacker, honest, price, depth, rule='double', notice=1.0, rng=random):
    """(final answer, attacker profit). The attacker owns every YES ticket, bought at 1 - price."""
    profit, need, k, yes_stake, no_stake = -PAIRS * (1 - price), BASE, 0, 0, 0
    while True:
        if rule == 'cap' and k == ROUNDS:
            # NO stakes are YES tickets and the reverse; all are paid at the old price.
            return 'PRICE', profit + PAIRS * (1 - price) - yes_stake * (1 - price)
        if k % 2 == 0:
            cost, left = stake_cost(need, price, depth)
            # The first claim has no deadline, so somebody always makes it.
            if cost > honest or (k and rng.random() > notice):
                return 'YES', profit + PAIRS + no_stake
            honest, depth, no_stake = honest - cost, left, no_stake + need
            need *= 2
        else:
            if need > attacker:
                return 'NO', profit - yes_stake
            attacker, yes_stake = attacker - need, yes_stake + need
            need *= 1 if rule == 'lean' else 2
        k += 1


def honest_needed(attacker, depth, rule, price=.98):
    """Smallest honest purse that stops YES."""
    lo, hi = 0, 1 << 20
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if ladder(attacker, mid, price, depth, rule)[0] == 'YES': lo = mid
        else: hi = mid
    return hi


def odds(notice, runs=20000, **kw):
    rng = random.Random(1)
    rs = [ladder(notice=notice, rng=rng, **kw) for _ in range(runs)]
    return sum(r[0] == 'YES' for r in rs) / runs, sum(r[1] for r in rs) / runs


def check():
    assert ladder(2500, 5000, .98, 0)[0] == 'NO' and ladder(2500, 5000, .98, 0)[1] < 0
    assert ladder(500, 60, .98, 0) == ('YES', PAIRS * .98 + BASE)
    assert stake_cost(3200, .98, 1e9)[0] < 65
    assert honest_needed(2500, 0, 'lean') < honest_needed(2500, 0, 'double')


if __name__ == '__main__':
    check()
    print('honest cash needed to stop an attacker, 1000-pair market, NO at 0.98')
    print(f'{"rule":>7}{"attacker":>9}{"no buyers":>11}{"5000 of buyers":>16}')
    for rule in ('double', 'lean', 'cap'):
        for a in (500, 2500, 10000):
            print(f'{rule:>7}{a:>9}{honest_needed(a, 0, rule):>11}{honest_needed(a, 5000, rule):>16}')
    print('\nloser stalls while the price is still 0.60 (honest cash is plenty): attacker profit')
    for rule in ('double', 'lean', 'cap'):
        print(f'{rule:>7}', *('%s %.0f' % ladder(a, 1e9, .6, 0, rule) for a in (500, 2500)), sep='  ')
    print('\nchance each answer comes in time -> how often YES wins, attacker mean profit (attacker 2500, honest plenty)')
    for rule in ('double', 'lean', 'cap'):
        print(f'{rule:>7}', *('%.2f: %4.1f%% %+.0f' % (n, 100 * w, p) for n in (.99, .95, .9, .8)
              for w, p in [odds(n, attacker=2500, honest=1e9, price=.98, depth=0, rule=rule)]), sep='   ')
