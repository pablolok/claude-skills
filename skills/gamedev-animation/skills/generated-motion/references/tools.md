# The tools — limits, hardware, formats, licences

Read at their sources on **2026-12-29**. Models, demos and terms change: read the linked page again before relying on a
line, and before shipping. "Measured" is one machine; "documented" is the maker's page. Kimodo's formats and
constraint limits were read in the documentation of the commit named below, not of its latest version.

## Two ways in

| | ARDY | Kimodo |
|---|---|---|
| what | text to motion, window after window; key poses and paths through its own code | text, key poses, hand and foot targets, root paths |
| quickest use | a public web demo, [hugging-apps/ardy](https://huggingface.co/spaces/hugging-apps/ardy) ("ARDY Motion Playground"), run by a third party, not by NVIDIA | local install; NVIDIA's own web demo is [nvidia/Kimodo](https://huggingface.co/spaces/nvidia/Kimodo) (its page lists the v1 models) |
| length | the model card says 8 s at most; the demo's slider goes to 10 s | 10 s a prompt |
| body | 27 joints at 20 fps (the demo's human) | 30 joints at 30 fps, written out as 77 by its command line |
| video memory, documented | about 14 GB for the text encoder by default; it can run on the CPU | about 17 GB with the text encoder, under 3 GB with the encoder on the CPU |
| tried here | the demo, over its API | v1.1 locally, key poses only: no text, no clean-up |

Not tried here: ARDY locally, Kimodo with text, Kimodo's later versions. The two were never compared on equal terms.

## The ARDY demo

- Inputs: prompt, rig (human or robot), seconds, denoising steps, text guidance, seed. It can continue a take from its
  last pose with a new prompt. It takes no key poses, no props and no target places.
- **Foot-skate clean-up is off in the demo**, its README says. Slides in its takes are raw output.
- It shows the motion and has no export button for a file. Its API answers with JSON: the prompt, the seed, the frame
  rate, the root's track and one 3x4 matrix a joint and frame, as base64 of 32-bit floats. The matrix carries the
  **rest position** of a joint to its posed place, so `place = R · rest + t`, and `R` is the turn off the rest in global
  space. Metres, Y up, starting toward +Z.
- **Quota.** Counted in GPU time a day, not in runs:
  [2 minutes without an account, 5 with a free one, more with a paid one](https://huggingface.co/docs/hub/spaces-zerogpu),
  reset 24 hours after the first use. Without an account three runs were seen to use it up. Write all prompts before
  the first run, and do not try to get round the limit.

## Kimodo, locally

- **Memory.** `TEXT_ENCODER_DEVICE=cpu` puts the encoder on the CPU. Measured with no encoder at all, on a 10 GB card:
  1.1 GB for the model, 2.6 GB on the whole card with the desktop, 2.8 GB of RAM, about 5 GB of committed memory; under
  1 s to load, 2 to 3 s for a take of 3 to 6 s.
- **The text encoder is gated**, for ARDY's own code too: it needs Meta's Llama 3 8B, with an account that has been
  granted access.
- **Without text.** At commit `e1c219c` the code takes zeros for an empty prompt, so key poses alone run without the
  encoder: hand the generator zero text features with an empty mask, and make the encoder raise if it is called, to prove
  it. It is a finding in the code, not a documented mode: test it again on another version.
- **Clean-up.** The command line cleans foot skate and enforces constraints by default. That step is a C++ extension: it
  needs CMake and a compiler. Without it feet slide (3 to 9 cm in a stance, 12 to 20 cm for a pivot foot) and key poses
  are missed by 3 to 7 cm on average (measured, text off). **Build it before judging the model.**
- **Constraints.** Documented: fewer than 20 frames of each kind, the root path excepted. The pull is a guidance weight,
  2 by default. Raising it to 3 brought two of four motions nearer to their poses and two farther.
- **Install traps.** Pin the code's commit and the weights' revision. A virtual environment can borrow a PyTorch already
  installed; check that the lender's packages are unchanged after. Run offline once the weights are there.

## Formats

| source | axes, units | rotations | notes |
|---|---|---|---|
| Kimodo `.npz` | Y up, metres, starting toward +Z, the body's left at +X | local and global matrices, off a T-pose | posed joints, root, foot contacts |
| Kimodo `.bvh` (SOMA models) | Y up, **centimetres** | local, off **another rest pose** by default; `--bvh_standard_tpose` for the T-pose | 77 joints |
| ARDY code `.npz` | not verified here | local and global | posed joints, root, foot contacts, `fps`, the prompt |
| ARDY demo JSON | Y up, metres, starting toward +Z | global, off the rest | above |

20 or 30 fps is coarser than a fast blow. Interpolate rotations as rotations to the clip's rate, and key the frames
round the hit by hand. Never take a hit time from the take. Contact labels in the file are the model's own opinion
(`../SKILL.md` §7).

## Licences

This is a reading, not legal advice.

| part | licence | commercial use of the motion |
|---|---|---|
| code of both: [Kimodo](https://github.com/nv-tlabs/kimodo), [ARDY](https://github.com/nv-tlabs/ardy) | Apache-2.0; third-party parts keep their own | does not concern the output |
| Kimodo SOMA weights ([v1.1](https://huggingface.co/nvidia/Kimodo-SOMA-RP-v1.1), [v1.2](https://huggingface.co/nvidia/Kimodo-SOMA-RP-v1.2)) | [NVIDIA Open Model **License**](https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/), 24 October 2025 | the card says ready for commercial use; the licence says "NVIDIA claims no ownership rights in outputs" and leaves the user responsible for them |
| ARDY Core weights ([card](https://huggingface.co/nvidia/ARDY-Core-RP-20FPS-Horizon40)) | [NVIDIA Open Model **Agreement**](https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-agreement/), released 2 April 2026: another text, not the same licence | the card allows commercial and non-commercial use; the agreement claims no ownership of outputs |
| Kimodo SMPL-X weights | an NVIDIA research and development licence | **not verified**: not read. The rows above say nothing about it |

- Both NVIDIA texts put notice duties on whoever passes on **the model** or a derivative of it. No duty to credit a
  shipped animation was found in them.
- Both end the grant for whoever sues claiming that the model infringes; the ARDY text adds its outputs. NVIDIA may
  update the Kimodo licence for legal reasons, and the user then complies or stops: keep a copy of the text in force
  when a take was made. It also ends the grant for whoever bypasses a guardrail of the model without a like one in its
  place; whether these weights carry any is not verified.
- **Not verified**: whether the terms of the Llama 3 text encoder reach the motion made from a prompt; the terms of the
  third-party demo, whose page states no licence; what Hugging Face's own terms say of a demo's output (no clause on it
  was found). Where that matters, make the shipped takes locally, from weights whose licence you have read.

Keep, with each shipped clip: the model and version, the way it was run, the prompt or poses, the seed and the date.
