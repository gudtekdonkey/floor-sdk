# Security

Please report a vulnerability privately, through GitHub's private vulnerability reporting on this repository
(**Security** → **Report a vulnerability**), not in a public issue. Include what is affected (package and version, or
commit), how to reproduce it, and its impact.

You will get an acknowledgement within three working days. Please give us reasonable time to fix the issue before
disclosing it.

The SDK packages are libraries that read on-chain state, quote trades and build unsigned transactions. A quote or a
transaction built with them is checked again by the programs and contracts it targets, and by the wallet that signs it.

The MCP server (`packages/mcp`) is different: it runs on your computer, can hold a wallet key and can sign and send
transactions. Report anything that could expose a key, send a trade nobody asked for, or get past a cap or the minimum
out. Never put a real key in a report.
