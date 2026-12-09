# Pump.fun Replay Paper Bot

[![Competition](https://img.shields.io/badge/make.fun-Pump.fun%206H%20Paper%20Bot%20Sprint-blue)](https://make.fun/competitions/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A deterministic paper-trading strategy for the make.fun `pumpfun-replay` protocol. It tracks recent per-curve trade flow, enters rising curves with sustained buy participation, manages positions with momentum and risk exits, and uses small round-trip probes to maintain minimum trading coverage.

Run with Node 22.18 or later:

```sh
node main.ts
```
