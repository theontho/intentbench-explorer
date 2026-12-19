"""Direct Anthropic Opus targets with OpenRouter judging. Run: uv run python -m bench.run_anthropic"""

from __future__ import annotations

import asyncio
import fcntl
import json
import os
import random
from pathlib import Path

import httpx

from .run_router import DATA, EXCLUDE, ROOT, SOL, Row, Runner, Stop, append, records

DIRECT = "claude-opus-5-5"
OUT = ROOT / "results/anthropic"
LIMIT = 4_700_000  # microdollars at standard $4/$20 per million, no tools or caching


def get_key() -> str:
    key = os.environ.get('ANTHROPIC_API_KEY', '').strip()
    if not key:
        raise Stop('Set ANTHROPIC_API_KEY in the process environment')
    return key


class Direct(Runner):
    def __init__(self, client: httpx.AsyncClient, directory: Path) -> None:
        super().__init__(client, directory)
        self.secret = get_key()
        self.ceiling = 0.85  # separate judge cap
        self.spent = sum(r["cost"] for r in self.cache.values() if r["model"] == SOL)
        self.ledger = directory / "reservations.jsonl"
        self.charges = {r["tag"]: r["reserve"] for r in records(self.ledger)}
        self.blocked = False
        for tag, r in self.cache.items():
            if r["model"] == DIRECT:
                self.charges[tag] = r["microdollars"]

    async def call(
        self,
        tag: str,
        model: str,
        messages: list[dict[str, str]],
        tokens: int,
        *,
        retry_limit: bool = True,
    ) -> Row:
        if tag in self.cache:
            return self.cache[tag]
        if self.blocked or self.paid_stopped:
            raise Stop("provider paused")
        if model == SOL:
            return await super().call(
                tag, model, messages, tokens, retry_limit=retry_limit
            )
        if model != DIRECT or self.charges.get(tag, 0):
            raise Stop("unresolved request or unexpected model")
        reserve = (
            4 * (sum(len(m["content"].encode()) for m in messages) + 512) + 20 * tokens
        )
        if sum(self.charges.values()) + reserve > LIMIT:
            raise Stop("Anthropic reserve limit")
        self.charges[tag] = reserve
        append(self.ledger, dict(tag=tag, reserve=reserve))
        res = await self.client.post(
            "https://api.anthropic.com/v1/messages",
            headers={"x-api-key": self.secret, "anthropic-version": "2023-06-01"},
            json={"model": DIRECT, "max_tokens": tokens, "messages": messages},
            timeout=240,
        )
        if res.status_code != 200:
            if res.status_code in (400, 401, 402, 403, 404):
                self.blocked = True
            if res.status_code == 429:
                self.charges.pop(tag)
                append(self.ledger, dict(tag=tag, reserve=0))
                if retry_limit:
                    delay = res.headers.get("retry-after", "")
                    await asyncio.sleep(max(60, int(delay) if delay.isdigit() else 60))
                    return await self.call(
                        tag, model, messages, tokens, retry_limit=False
                    )
            print("Direct response status", res.status_code, flush=True)
            res.raise_for_status()
        raw = res.json()
        usage = raw["usage"]
        amount = (
            usage["input_tokens"] * 4
            + usage["output_tokens"] * 20
            + usage.get("cache_creation_input_tokens", 0) * 8
            + usage.get("cache_read_input_tokens", 0) * 4
        )
        self.charges[tag] = amount
        if amount > reserve:
            self.blocked = True
        text = "".join(b["text"] for b in raw["content"] if b["type"] == "text").strip()
        row = dict(
            tag=tag,
            model=model,
            provider="Anthropic direct",
            served=raw["model"],
            receipt=raw["id"],
            text=text,
            trace="",
            finish=raw["stop_reason"],
            usage=usage,
            microdollars=amount,
            cost=amount / 1e6,
        )
        append(self.journal, row)
        self.cache[tag] = row
        print(
            "Direct",
            tag,
            row["finish"],
            len(text),
            "USD incl reservations",
            sum(self.charges.values()) / 1e6,
            flush=True,
        )
        return row


async def main() -> None:
    os.umask(0o077)
    OUT.mkdir(exist_ok=True)
    with (OUT / "lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        tasks = [
            s
            for s in json.loads((DATA / "scenarios_145.json").read_text())
            if s["id"] not in EXCLUDE
        ]
        # Shuffle deterministically so a budget stop does not drop a whole vertical.
        random.Random(143).shuffle(tasks)
        async with httpx.AsyncClient(timeout=30, trust_env=False) as client:
            r = Direct(client, OUT)
            await r.balance()
            await r.phase((DIRECT,), tasks)
            print(
                "Total direct USD including unresolved requests",
                sum(r.charges.values()) / 1e6,
                "OpenRouter judge USD",
                r.spent,
            )


if __name__ == "__main__":
    asyncio.run(main())
