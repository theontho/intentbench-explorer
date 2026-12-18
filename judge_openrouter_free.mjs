// Read one public benchmark audit prompt on stdin. No OpenRouter key needed.
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const modulePath = process.env.PI_CODING_AGENT_PATH || path.join(os.homedir(), '.bun/install/global/node_modules/@earendil-works/pi-coding-agent/dist/index.js');
const { ModelRuntime } = await import(pathToFileURL(modulePath).href);
const rt = await ModelRuntime.create();
const m = rt.getModel('github-copilot', 'gpt-6.2-sol');
const content = await Bun.stdin.text();
const msg = await rt.streamSimple(m, {messages: [{role: 'user', content, timestamp: Date.now()}]}, {maxTokens: 1500}).result();
if (msg.stopReason !== 'stop') process.exit(1);
process.stdout.write(msg.content.filter(c => c.type === 'text').map(c => c.text).join(''));
