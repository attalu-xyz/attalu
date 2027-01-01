/** `Exchange` on `contracts/market`, with nothing between the app and the RPC node. */
import { Address, nativeToScVal, StrKey, scValToNative, xdr } from "@stellar/stellar-sdk";
import { ask, chainClient, type Network, type Refusals } from "./chain-invoke";
import {
  type Exchange,
  ExchangeError,
  type Level,
  type Market,
  other,
  type Resolution,
  type RestingOrder,
  type Side,
  type Trade,
} from "./exchange";

export interface ChainConfig extends Network {
  marketId: string;
  oracleId: string;
  tokenId: string;
}

const SIDES = ["yes", "no"] as const;

/** The SDK gives a string that is not UTF-8 as its bytes. */
type RawText = string | Uint8Array;
const decode = (t: RawText) => (typeof t === "string" ? t : new TextDecoder().decode(t));

interface RawMarket {
  creator: string;
  question: RawText;
  source: RawText;
  opens: bigint;
  pairs: bigint;
  yes_cash: bigint;
  yes_tickets: bigint;
  no_cash: bigint;
  no_tickets: bigint;
  result: number | null;
}
interface RawRow {
  price: number;
  cash: bigint;
  tickets: bigint;
}
interface RawPlaced {
  order: number | bigint;
  unfilled: number | bigint;
}
interface RawOrder {
  market: number;
  side: number;
  price: number;
  qty: bigint;
  by_ticket: boolean;
}

interface RawClaim {
  answer: number;
  deadline: bigint;
  bonds: string[];
  votes: Record<string, number>;
}
type RawResolution = [{ asset: string; price: bigint } | null, RawClaim | null, bigint, bigint];

/** The contract's numbers are unsigned whole ones; anything else cannot even be sent. */
function whole(n: number, type: "u32" | "u64" | "i128"): xdr.ScVal {
  if (!Number.isSafeInteger(n) || n < 0) throw new ExchangeError("bad-input");
  return nativeToScVal(n, { type });
}
const u32 = (n: number) => whole(n, "u32");
const address = (a: string) => new Address(a).toScVal();
const text = (s: string) => nativeToScVal(s, { type: "string" });
const sideArg = (side: Side) => u32(SIDES.indexOf(side));

const NOT_FOUND: Refusals = { 1: "not-found" };
/** Error 10 is the token's "balance too low"; 13 is ours, or the token's "no trustline". */
const BID: Refusals = {
  1: "not-found",
  2: "bad-input",
  3: "already-resolved",
  7: "not-enough-tickets",
  9: "price-full",
  10: "not-enough-money",
  13: "too-many-orders",
};

/** The highest price whose bit is set. */
const highest = (bits: bigint) => (bits ? bits.toString(2).length - 1 : null);
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

/** The oracle's own errors, from 101 on. Through it also come the token's: 10, balance too low; 13, no trustline. */
const ORACLE: Refusals = {
  1: "not-found",
  2: "bad-input",
  10: "not-enough-money",
  13: "not-enough-money",
  101: "bad-input",
  102: "already-resolved",
  103: "too-early",
  104: "too-late",
  105: "not-admin",
  106: "no-price",
};

export function chainExchange(config: ChainConfig): Exchange {
  const { marketId: contract, oracleId: oracle, tokenId: token, ...network } = config;
  const chain = chainClient(network);
  const rules = new Map<number, Promise<string>>();
  const history = new Map<number, { cursor: string; trades: Trade[] }>();

  const view = async <T>(method: string, args: xdr.ScVal[] = [], refusals?: Refusals) =>
    (await chain.view(contract, method, args, refusals)) as T;

  const count = () => view<number>("count");

  /** Fixed when the contract was deployed. */
  let fixed: Promise<{ window: bigint; admins: string[] }> | undefined;
  function oracleConfig() {
    fixed ??= chain.view(oracle, "config") as NonNullable<typeof fixed>;
    fixed.catch(() => {
      fixed = undefined;
    });
    return fixed;
  }

  /** Rules never change, so each is read once. */
  function rulesOf(id: number) {
    let known = rules.get(id);
    if (!known) {
      known = view<RawText>("get_rules", [u32(id)], NOT_FOUND).then(decode);
      rules.set(id, known);
      known.catch(() => rules.delete(id));
    }
    return known;
  }

  async function market(id: number): Promise<Market> {
    const [m, itsRules] = await Promise.all([
      view<RawMarket>("get_market", [u32(id)], NOT_FOUND),
      rulesOf(id),
    ]);
    return {
      id,
      creator: m.creator,
      question: decode(m.question),
      rules: itsRules,
      source: decode(m.source),
      closesAt: Number(m.opens),
      result: m.result === null ? null : (SIDES[m.result] as Side),
      pairs: Number(m.pairs),
      bestBid: { yes: highest(m.yes_cash | m.yes_tickets), no: highest(m.no_cash | m.no_tickets) },
    };
  }

  async function restingOrders(who: string, id: number): Promise<RestingOrder[]> {
    const orders = await view<[number, RawOrder][]>("orders", [address(who), u32(id)]);
    return orders.map(([no, o]) => {
      const side = SIDES[o.side] as Side;
      const rest = { id: no, marketId: o.market, qty: Number(o.qty) };
      // A bid paid with tickets of the other side is that side being sold.
      return o.by_ticket
        ? { ...rest, action: "sell", side: other(side), price: 100 - o.price }
        : { ...rest, action: "buy", side, price: o.price };
    });
  }

  async function wallet(who: string): Promise<bigint> {
    try {
      // 6: no such account. 13: it has no trustline for the test dollar. Either way it holds none.
      return (await chain.view(token, "balance", [address(who)], {
        6: "not-found",
        13: "not-found",
      })) as bigint;
    } catch (error) {
      if (error instanceof ExchangeError && error.refusal === "not-found") return 0n;
      throw error;
    }
  }

  return {
    markets: async () =>
      Promise.all(
        upTo(await count())
          .reverse()
          .map(market),
      ),
    market,

    book: async (id, side) => {
      const [m, rows] = await Promise.all([
        market(id),
        view<[RawRow[], RawRow[]]>("book", [u32(id)], NOT_FOUND),
      ]);
      const own = rows[SIDES.indexOf(side)] as RawRow[];
      const theirs = rows[SIDES.indexOf(other(side))] as RawRow[];
      // From closing on a buyer's cash passes the other side's cash by.
      const open = Date.now() / 1000 < m.closesAt;
      const levels = (from: RawRow[], price: (r: RawRow) => number, qty: (r: RawRow) => bigint): Level[] =>
        from.map((r) => ({ price: price(r), qty: Number(qty(r)) })).filter((l) => l.qty > 0);
      return {
        bids: levels(
          own,
          (r) => r.price,
          (r) => r.cash + r.tickets,
        ),
        asks: levels(
          theirs,
          (r) => 100 - r.price,
          (r) => (open ? r.cash : 0n) + r.tickets,
        ),
      };
    },

    trades: async (id) => {
      await market(id);
      const filters = [
        {
          type: "contract" as const,
          contractIds: [contract],
          topics: [[xdr.ScVal.scvSymbol("traded").toXDR("base64"), u32(id).toXDR("base64")]],
        },
      ];
      const limit = 1000;
      let { cursor, trades } = history.get(id) ?? { cursor: "", trades: [] };
      for (;;) {
        // Two ledgers past the oldest, which may be dropped while we ask.
        const from = cursor
          ? { cursor }
          : { startLedger: (await ask(chain.server.getHealth())).oldestLedger + 2 };
        const page = await ask(chain.server.getEvents({ filters, limit, ...from }));
        trades = trades.concat(
          page.events.map((event) => {
            const value = scValToNative(event.value) as { yes_price: number; qty: bigint };
            const at = Date.parse(event.ledgerClosedAt) / 1000;
            return { at, yesPrice: value.yes_price, qty: Number(value.qty) };
          }),
        );
        cursor = page.cursor;
        // A cursor starts with its ledger number in the upper 32 bits. The node scans only so
        // many ledgers per request, so an empty page is not the end.
        const reached = Number(BigInt(cursor.split("-")[0] as string) >> 32n);
        if (page.events.length < limit && reached >= page.latestLedger) break;
      }
      history.set(id, { cursor, trades });
      return [...trades];
    },

    account: async (who, marketId) => {
      const ids = marketId === undefined ? upTo(await count()) : [marketId];
      // The balance comes with the tickets of any market, also one that does not exist yet.
      const holdings = (ids.length ? ids : [1]).map(async (id) => {
        const [tickets, balance] = await view<[{ yes: bigint; no: bigint }, bigint]>("holdings", [
          address(who),
          u32(id),
        ]);
        return { marketId: id, yes: Number(tickets.yes), no: Number(tickets.no), balance };
      });
      // shortcut: two calls a market without `marketId`; read the entries in bulk when there are hundreds of markets.
      const [money, held, orders] = await Promise.all([
        wallet(who),
        Promise.all(holdings),
        Promise.all(ids.map((id) => restingOrders(who, id))),
      ]);
      return {
        wallet: money,
        balance: held[0]?.balance ?? 0n,
        positions: held
          .filter((p) => p.yes > 0 || p.no > 0)
          .map(({ marketId, yes, no }) => ({ marketId, yes, no })),
        orders: orders.flat().sort((a, b) => a.id - b.id),
      };
    },

    open: async (who, m) => {
      const args = [address(who.address), text(m.question), text(m.rules), text(m.source)];
      args.push(whole(m.closesAt, "u64"));
      if (!m.target) return (await chain.invoke(who, contract, "open", args, { 2: "bad-input" })) as number;
      args.push(xdr.ScVal.scvSymbol(m.target.asset), nativeToScVal(m.target.price, { type: "i128" }));
      return (await chain.invoke(who, oracle, "open", args, ORACLE)) as number;
    },

    place: async (who, id, order) => {
      // Selling a side at p is bidding 100 - p for the other one, paid with the ticket.
      const selling = order.action === "sell";
      const args = [
        address(who.address),
        u32(id),
        sideArg(selling ? other(order.side) : order.side),
        u32(selling ? 100 - order.price : order.price),
        whole(order.qty, "i128"),
        xdr.ScVal.scvBool(selling),
      ];
      try {
        // Order numbers are shared by every market.
        const placed = (await chain.invoke(who, contract, "bid", args, BID, "Order")) as RawPlaced;
        return { order: Number(placed.order) || null, unfilled: Number(placed.unfilled) };
      } catch (error) {
        const tooMany = error instanceof ExchangeError && error.refusal === "too-many-orders";
        // The token says 13 as well, when the wallet cannot hold test dollars at all.
        if (tooMany && !selling && (await wallet(who.address)) === 0n) {
          throw new ExchangeError("not-enough-money", { cause: error });
        }
        throw error;
      }
    },

    cancel: async (who, orderId) => {
      await chain.invoke(who, contract, "cancel", [u32(orderId)], { 10: "not-found" });
    },

    merge: async (who, id, qty) => {
      const args = [address(who.address), u32(id), whole(qty, "i128")];
      await chain.invoke(who, contract, "merge", args, {
        1: "not-found",
        2: "bad-input",
        7: "not-enough-tickets",
      });
    },

    claim: async (who, id) => {
      // Before cancelling anything: there must be a result to claim.
      if ((await market(id)).result === null) throw new ExchangeError("too-early");
      for (const order of await restingOrders(who.address, id)) {
        await chain.invoke(who, contract, "cancel", [u32(order.id)], { 10: "not-found" }).catch((error) => {
          if (!(error instanceof ExchangeError && error.refusal === "not-found")) throw error;
        });
      }
      const args = [address(who.address), u32(id)];
      return (await chain.invoke(who, contract, "claim", args, { 1: "not-found", 4: "too-early" })) as bigint;
    },

    withdraw: async (who, to) => {
      if (!StrKey.isValidEd25519PublicKey(to)) throw new ExchangeError("cannot-receive");
      const args = [address(who.address), address(to)];
      // The token's own errors: 6 no such account, 13 no trustline for the dollar.
      const refusals: Refusals = { 6: "cannot-receive", 13: "cannot-receive" };
      return (await chain.invoke(who, contract, "withdraw", args, refusals)) as bigint;
    },

    resolution: async (id): Promise<Resolution> => {
      const [{ admins, window }, raw] = await Promise.all([
        oracleConfig(),
        chain.view(oracle, "get", [u32(id)], ORACLE),
      ]);
      const [target, claim, bond, peopleFrom] = raw as RawResolution;
      const vote = (a: string) => claim?.votes[a];
      return {
        target,
        answer: claim && {
          side: SIDES[claim.answer] as Side,
          by: claim.bonds.at(-1) as string,
          deadline: Number(claim.deadline),
        },
        bond,
        peopleFrom: Number(peopleFrom),
        window: Number(window),
        admins: admins.map((a) => ({ address: a, vote: SIDES[vote(a) ?? -1] ?? null })),
      };
    },
    answer: async (who, id, side) => {
      await chain.invoke(who, oracle, "answer", [address(who.address), u32(id), sideArg(side)], ORACLE);
    },
    settle: async (who, id) =>
      SIDES[(await chain.invoke(who, oracle, "settle", [u32(id)], ORACLE)) as number] as Side,
    vote: async (who, id, side) => {
      await chain.invoke(who, oracle, "vote", [address(who.address), u32(id), sideArg(side)], ORACLE);
    },
  };
}
