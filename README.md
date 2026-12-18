# MemoryCraft results site

The static site for MemoryCraft: an evaluation platform and study of agent memory systems
(5 memory systems, 2 agent frameworks, 4 models, 2 retrieval regimes, 5 benchmarks, always the
same 1,209 questions).

This repository holds only the generated site. Do not edit it by hand: every file except this
README and the LICENSE is replaced on each build.

- Code, harness and reproduction guide: <https://github.com/MemoryCraft-Team/OpenMemorycraft>
- Question set: <https://huggingface.co/datasets/daven3/memorycraft-bench>

## What is in here

- `index.html`, `results.html`, `method.html`, `submit.html`: public pages. Every score is public.
- `questions.html` and the `.enc` files under `data/`: the per-question answers, for contributors.
  They are encrypted; the page asks for an access key.
- `data/cells.json`: every number on the results page, one entry per run.

## Licences

The site's own code (HTML, CSS, JavaScript) is under the MIT licence (see `LICENSE`).
Benchmark questions, answers and histories belong to their authors and keep their own licences
(LoCoMo: CC BY-NC 4.0; LongMemEval and AMA-Bench: MIT; see the site's "Method and caveats" page).
This site is non-commercial.
