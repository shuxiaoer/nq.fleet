"""CLI for the nq.fleet ontology pipeline.

    python3 fleet/ontology.py --all
    python3 fleet/ontology.py --load --query --verify
"""

from __future__ import annotations

import argparse
import json

import deck as K
import ontology_load as L
import ontology_query as Q
import verify_ontology as V
from domains.public_safety.oldk import OLDK


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--load", action="store_true")
    ap.add_argument("--query", action="store_true")
    ap.add_argument("--verify", action="store_true")
    ap.add_argument("--deck", action="store_true")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--find", metavar="TYPE")
    ap.add_argument("--where", action="append", default=[], metavar="KEY=VALUE")
    ap.add_argument("--get", nargs=2, metavar=("TYPE", "ID"))
    ap.add_argument("--links", nargs=2, metavar=("TYPE", "ID"))
    ap.add_argument("--traverse", nargs=2, metavar=("TYPE", "ID"))
    ap.add_argument("--rel", default="")
    ap.add_argument("--depth", type=int, default=1)
    ap.add_argument("--limit", type=int, default=20)
    args = ap.parse_args()

    query_mode = any([args.find, args.get, args.links, args.traverse])
    if not query_mode and not any([args.load, args.query, args.verify, args.deck, args.all]):
        args.all = True

    if query_mode:
        kit = OLDK(Q.FleetTransport())
        if args.find:
            filters = {}
            for w in args.where or []:
                if "=" in w:
                    k, v = w.split("=", 1)
                    filters[k] = v
            rows = kit.search(args.find, limit=args.limit, **filters)
            print(json.dumps(rows, ensure_ascii=False, indent=2))
        elif args.get:
            print(json.dumps(kit.get(args.get[0], args.get[1]), ensure_ascii=False, indent=2))
        elif args.links:
            print(json.dumps(kit.links(args.links[0], args.links[1], args.rel), ensure_ascii=False, indent=2))
        elif args.traverse:
            print(json.dumps(kit.traverse(args.traverse[0], args.traverse[1], args.rel, args.depth), ensure_ascii=False, indent=2))
        return 0

    rc = 0
    load_result = None
    queries = None
    if args.all or args.load:
        load_result = L.load(replace=True)
        print(json.dumps(load_result, ensure_ascii=False, indent=2))
    if args.all or args.query:
        queries = Q.run_queries() if queries is None else queries
        print(json.dumps(Q.write_artifacts(queries=queries), ensure_ascii=False, indent=2))
    if args.all or args.verify:
        queries = queries if queries is not None else Q.run_queries()
        rc = V.main(queries=queries, counts=(load_result or {}).get("counts"))
    if args.all or args.deck:
        print(json.dumps({"ok": True, "path": K.write_deck()}, ensure_ascii=False))
    return rc


if __name__ == "__main__":
    raise SystemExit(main())
