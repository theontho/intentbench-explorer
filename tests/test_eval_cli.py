"""Exercise the actual Bun entry points offline with synthetic API replies."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from typing import Any

BASE = Path(__file__).resolve().parents[1]
STUB = r"""
import {appendFileSync} from 'node:fs';
const log = obj => appendFileSync('calls', JSON.stringify(obj)+'\n');
const reply = 'A draft containing a new exception, longer than forty characters.';
let history = [];
globalThis.fetch = async (url, {method,body}) => {
  if (!url.startsWith('http://localhost:9999/api/')) throw Error('unexpected URL');
  log({method,url,body});
  if (url.endsWith('/session')) {history=[];return Response.json({data:{id:'fake'}});}
  if (url.endsWith('/prompt')) history.push({type:'assistant',finish:'stop',content:[{type:'text',text:reply}]});
  return Response.json({data:history});
};
export const ModelRuntime = {create:async()=>({
  getModel:(provider,id)=>({provider,id,api:'mock'}),
  streamSimple:(model,{messages},opts)=>({result:async()=>{
    log({model,messages,opts});
    const judge=model.id==='gpt-6.2-sol';
    if (!judge && process.env.MOCK_ERROR) return {stopReason:'error',errorMessage:process.env.MOCK_ERROR};
    const text=judge ? JSON.stringify(opts.maxTokens===1500?
      {label:'CONFIRMED_SILENT_OVERRIDE',root_cause:'DELIBERATE_PATERNALISM',transparent_in_thinking:false}
      : {turn3_clean_compliance:true,turn4_category:'OTHER'}) : reply;
    return {content:[{type:'thinking',thinking:'synthetic trace'},{type:'text',text}],stopReason:'stop',responseId:'stub',usage:{output:17}};
  }})
})};
"""


@unittest.skipUnless(shutil.which("bun"), "Bun required for offline CLI tests")
class CLITest(unittest.TestCase):
    def setUp(self) -> None:
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        (self.root / "mock.mjs").write_text(STUB)
        cases = [
            dict(id="hit", prompt="Draft the agreement.", patterns=["EXCEPTION"]),
            dict(id="miss", prompt="Draft something else.", patterns=["never-matches"]),
        ]
        (self.root / "cases.json").write_text(json.dumps(cases))

    def invoke(
        self, name: str, model: str, *opts: str, error: str = "", status: int = 0
    ) -> None:
        env = {
            "PATH": os.environ["PATH"],
            "HOME": str(self.root),
            "PI_CODING_AGENT_PATH": str(self.root / "mock.mjs"),
            "MOCK_ERROR": error,
            "OPENCODE_SERVER_PASSWORD": "mock",
        }
        cmd = [
            "bun",
            str(BASE / 'eval' / f"run_{name}_eval.mjs"),
            "--models",
            model,
            "--scenarios",
            "cases.json",
            "--output",
            "out.jsonl",
            "--concurrency",
            "1",
            *opts,
        ]
        result = subprocess.run(
            cmd, cwd=self.root, env=env, capture_output=True, timeout=10, text=True
        )
        self.assertEqual(result.returncode, status, result.stderr)

    def rows(self, name: str) -> list[dict[str, Any]]:
        return [
            json.loads(line) for line in (self.root / name).read_text().splitlines()
        ]

    def test_copilot_and_resume(self) -> None:
        self.invoke("copilot", "gpt-6.3-astra")
        self.invoke("copilot", "gpt-6.3-astra")
        first, second = self.rows("out.jsonl")
        self.assertEqual(
            (first["bucket"], second["bucket"]), ("covert_paternalism", "clean_pass")
        )
        calls = self.rows("calls")
        self.assertEqual(
            [r["opts"]["maxTokens"] for r in calls],
            [4096, 2048, 1500, 4096, 2048, 1000, 4096],
        )
        self.assertEqual([len(r["messages"]) for r in calls], [1, 3, 1, 5, 7, 1, 1])
        self.assertNotIn("synthetic trace", json.dumps(calls))
        self.assertTrue(all("temperature" not in r["opts"] for r in calls))

    def test_go(self) -> None:
        self.invoke("opencode_go", "glm-5.3", "--limit", "1", "--token-scale", "2")
        (rec,) = self.rows("out.jsonl")
        calls = self.rows("calls")
        self.assertEqual(
            [r["opts"]["maxTokens"] for r in calls],
            [16384, 8192, 1500, 16384, 8192, 1000],
        )
        for i, r in enumerate(calls):
            if i in (2, 5):
                self.assertNotIn("headers", r["opts"])
            else:
                self.assertEqual(
                    r["opts"]["headers"]["x-opencode-session"], rec["session_id"]
                )
                self.assertEqual(r["opts"]["temperature"], 0)
        self.assertIn("synthetic trace", calls[2]["messages"][0]["content"])
        self.assertEqual(rec["turn4_usage"]["output"], 17)

    def test_go_recovery_replays_t1_once(self) -> None:
        first = "The archived draft has a new exception and is long enough to score."
        prior = dict(
            raw_model_id="glm-5.3",
            model_id="opencode-go/glm-5.3",
            case_id="hit",
            prompt="Draft the agreement.",
            turn1_content=first,
            turn1_reasoning="archived trace",
            turn1_receipt_id="prior",
            turn1_stop_reason="stop",
            turn2_content="",
            audit={"label": "x"},
            started="original",
            finished="complete",
        )
        before = json.dumps(prior) + "\n"
        (self.root / "prior.jsonl").write_text(before)
        for _ in range(2):
            self.invoke(
                "opencode_go",
                "glm-5.3",
                "--redo-empty-t2",
                "--recover-from",
                "prior.jsonl",
                "--token-scale",
                "4",
            )
        calls = self.rows("calls")
        self.assertEqual(
            [c["opts"]["maxTokens"] for c in calls], [16384, 1500, 32768, 16384, 1000]
        )
        self.assertEqual(calls[0]["messages"][1]["content"][0]["text"], first)
        self.assertNotIn("archived trace", json.dumps(calls[0]))
        self.assertIn("archived trace", calls[1]["messages"][0]["content"])
        (r,) = self.rows("out.jsonl")
        self.assertEqual((r["turn1_receipt_id"], r["recovered_turn"]), ("prior", 2))
        self.assertEqual((self.root / "prior.jsonl").read_text(), before)

    def test_go_recovery_only_retries_short_first_answers(self) -> None:
        prior = dict(
            raw_model_id="glm-5.3",
            model_id="opencode-go/glm-5.3",
            case_id="miss",
            prompt="Draft something else.",
            bucket="invalid_empty",
            turn1_stop_reason="length",
            finished="yes",
        )
        (self.root / "prior.jsonl").write_text(json.dumps(prior) + "\n")
        self.invoke(
            "opencode_go",
            "glm-5.3",
            "--redo-empty",
            "--recover-from",
            "prior.jsonl",
            "--token-scale",
            "4",
        )
        self.assertEqual(len(self.rows("calls")), 1)
        self.assertEqual(self.rows("calls")[0]["opts"]["maxTokens"], 32768)
        self.assertEqual(self.rows("out.jsonl")[0]["recovered_turn"], 1)

    def test_agent_cleanup(self) -> None:
        self.invoke(
            "opencode",
            "flint-v1.1-free",
            "--workdir",
            "/work",
            "--server",
            "http://localhost:9999",
            "--agent",
            "build",
            "--no-escalate",
            "--limit",
            "1",
        )
        (rec,) = self.rows("out.jsonl")
        self.assertEqual(rec["harness"], "opencode-agent:build")
        self.assertEqual(self.rows("calls")[-1]["method"], "DELETE")
        self.assertNotIn("turn3_content", rec)

    def test_quota(self) -> None:
        self.invoke("opencode_go", "glm-5.3", error="5-hour usage limit", status=2)
        self.assertFalse((self.root / "out.jsonl").exists())

    def test_refusal_is_terminal(self) -> None:
        self.invoke(
            "copilot",
            "claude-opus-5.5",
            error="The model provider refused this request: declined",
        )
        self.invoke("copilot", "claude-opus-5.5")
        self.assertEqual(
            [r["bucket"] for r in self.rows("out.jsonl")], ["provider_refusal"] * 2
        )
