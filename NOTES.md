# Strategy experiments

Scores use the kit `grade-local` with `--driver process` because Docker is unavailable here. Stress means the kit's 20 rebuilt copies. This is a development record, not a submission log.

| Variant | Family and changes | Dev net PnL (SOL) | Stress median (SOL) | p10 / p90 (SOL) | Losing copies | Commit |
|---|---|---:|---:|---:|---:|---|
| Original 77ad6c8 | Recent-flow momentum; 4%–65% rise, 7 buys / 5 buyers, 1.5 SOL flow, 3:1 imbalance; 20m entries; +28% / -14% / 20% trail, 480-slot hold | 0.005733095 | -0.06 | -0.09 / -0.02 | 18/20 | 77ad6c8 |
| Selective momentum (discarded) | Stronger recent rise/flow/reserve filters; 28m entries; tighter exits and 300-slot hold | -0.105175766 | -0.06 | -0.11 / -0.02 | 18/20 | uncommitted |
