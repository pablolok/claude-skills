---
name: generated-motion
description: Turn generated motion (text-to-motion or key-pose models such as NVIDIA ARDY and Kimodo) into a finished game clip — when it is a good first pass and when hand keys are better, prompts and takes, formats and axes, retargeting to a rig of other proportions, one still pose at both ends, timing to the hit frame, props and ropes laid by curves, and the checks by number and by eye. Use when a clip starts from a motion model or a motion file made for another body.
---

# Generated motion — a first pass, never the clip

A motion model learnt from motion capture gives what is hardest to key by hand: how the weight travels, how pelvis,
trunk and head stand to one another, how low the hips go. It does not give a finished clip. Take those relations from
it, and author the rest.

This skill covers the way from a take to a clip. What makes a clip good, and how each check is computed, is in the
`character-animation` skill (`../character-animation/SKILL.md`): read it first.

- `references/tools.md`: the tools as last read and measured (limits, hardware, formats, licences, with the date).
  Read it before generating, and read the licence again at its source before shipping.
- `references/retarget.md`: putting a take on a rig of other proportions, and what broke.

"(check this)" marks a number from one rig or one trial. Every number here is a starting point, not a standard.

## 1. Decide whether to generate

| the clip | start from |
|---|---|
| a whole-body action a person does: a heave, a swing, a stagger, a tired walk | a generated take |
| the stretch between two known poses: a step, a recovery, coming to rest | a plain curve through the poses. A key-pose model is worth a try, with its clean-up on, if it beats the curve (§2): supposed, not shown here |
| a pose, a start and an end the game fixes | hand keys; the take only shows how the body gets there |
| a blow whose hit frame, reach and direction are given | hand keys over the body relations of a take |
| a prop, a rope, two hands on one object | hand keys or curves (§6); the take is only the body's reference |
| a body that is not a person's: other limbs, no neck, very short legs | hand keys. Retargeting was tried here only on a biped |

What the models do not know, whatever the prompt says:
- **Objects.** They are not aware of a prop, a weight in the hand or the scene. A prompt about a heavy object can still
  give a body that moves as if loaded; that is what to take from it. The hands are not on anything: with poses alone,
  a hand that should drag something low rose as if empty.
- **Exact times and places.** A key pose pulls the motion; it is not hit exactly unless a clean-up step enforces it.
- **Another body's size and mass.** The take has a person's proportions and a person's timing.
- **Exaggeration.** They give realistic human motion, so a stylised or impossible pose is yours to push.

Generated video is a different source, and a weaker one: in one trial, run in a fast low-step mode, its bodies had no
inertia. Do not read poses or timing from a video take without that check.

## 2. Generate and choose

1. **Write the poses and beats of the clip first** (`character-animation` §10, step 1). The take is judged against
   that plan, not on its own charm.
2. **Prompt the body, not the story.** Start with "A person…"; one action, two at most; the load, the height, the leg
   work, the order ("bending the knees, turning the hips first"). Do not ask for a frame, a distance or a contact: a
   full turn on the spot was asked for in several prompts and no take made one.
3. **Log prompt, seed, duration and model version beside each take**, so that any of them can be made again.
4. **Make several takes and choose by eye on the generator's own plain body**, before any retargeting: from the front
   quarter and from the game camera's height. Ask, in this order: does the weight go over the feet, do the hips lead,
   does the trunk answer the load, is the stretch you need whole? Ignore hands, small slides and the wrong side
   leading: a take can be mirrored.
5. **Take pieces.** The gather of one take and the swing of another can serve one clip (§5 for the joins).
6. **Compare a take made from key poses with a plain curve through the same poses.** If the curve is as near to the
   plan, the model added nothing, and a wrong order of the body may come from your poses. In one trial without text and
   without clean-up, the curve was nearer to a known motion than the model, and in a strike hips, trunk and hand
   peaked together. That says nothing about the same model with text.
7. **Few key poses.** A dense guide is obeyed, mistakes included: a hand pinned every few frames kept its height, but
   the pivot foot slid more.

A public demo is enough to find out whether the action exists in the model at all. A local install is worth its setup
when you need many seeds, constraints, or no daily limit.

## 3. Read the file before using it

Write down, for each source, and check with one rendered frame: up axis, facing axis, units, frame rate, which rest
pose the rotations are measured from, whether they are local or global, and where the travel lives (root or hips). The
known cases are in `references/tools.md`. Three traps:
- The same tool can write one format from a T-pose and another from a different rest pose.
- One format can be in metres and another in centimetres.
- Left and right swap silently when an axis is flipped instead of rotated. Raise the left arm in a test pose.

## 4. Retarget — carry relations, not angles

`references/retarget.md` has the order and the faults. In short:
- Smooth away tremor shorter than about 0.05 s (check this), and nothing slower.
- Carry over the pelvis, trunk and head's turns off the rest, the centre of mass over the feet, where and when each
  foot stands, and each arm as a direction, a share of its full length and an elbow direction.
- Solve on the target: feet pinned, its own centre of mass where the actor's falls, joints inside its own ranges, arms
  clear of its own trunk and headgear.
- Stretch the time by its size, unevenly.

## 5. From take to clip

1. **One still pose, first and last frame of every clip.** Make it before the clips, and re-solve each clip from it.
   Do not lay an offset layer over finished clips. Copy the pose in, then **measure** both ends against it, root,
   feet and props included: a clip built to end on the pose was still found 4 cm off it.
2. **Timing to the game's hit frame.** Fix the hit frame and the minimum warning first, then fit the pieces between
   them. Key the hit itself by hand. Moving the hit frame moves the game's table with it.
3. **An ending that must close exactly** (a prop back in its place) is easier solved backwards from the still pose and
   played forwards. A loose tail then looks played in reverse: let it fall forwards in time, and lead it into the pose.
4. **Write by hand what no take has**: the heading, the steps, where the weight is, the working arm, the hands.
   Keep all of it in one table that rebuilds the clip.
5. **Join pieces over enough time**, in position and in speed. On a heavy body a 0.3 s hand-over into a braced stance
   threw the chest; 0.65 s did not (check this). An elbow keyed by hand before the join and solved after it hops:
   carry its direction over too.
6. **Decide where the travel goes.** Ending away from the start with a still root is a jump in the game. Put the
   travel in the root, or bring the last step home inside the clip.

## 6. A rope, chain or strap that is seen

When the shape of a secondary object is part of the pose, **lay it, do not steer it**. A simulation driven from the
hand goes where it likes: several rounds of steering one missed the wanted path, and laid curves got it.

1. Agree the path with the staging first: which side it passes, how long it is. If it crosses the body in the plan, no
   solver will repair it.
2. Finish the body, then lay the object from where the hand really is, not from where it was keyed.
3. Key a few smooth curves: the hand's path, the angle, the distance out, the height. Put the physics in the shape:
   it slows as it is let out, its bend trails the turn, its droop grows as it slows. Keep its length constant.
4. Simulate only what hangs or drags, with the laid part held, the body and fingers as colliders.
5. If the body should feel its pull, key the lean. Read the force the path would need as a sanity check.
6. After any change to the body, lay it again and measure it again.

## 7. Checks by number

Formulas are in `../character-animation/references/checks.md`. Run them on the retargeted take, to see what to mend, and
again on the finished clip.

| check | starting point | what it caught or missed here |
|---|---|---|
| planted foot's slip | ≤ 1 cm a stance | the pivot foot slid 16 cm or more. The generator's own contact labels leave a skidding foot out: find contacts from height and speed yourself |
| sole under the ground | none deeper than 5 mm | |
| balance (XCoM) | inside the feet + 2 cm, steps and pulls declared | weight over the balls of the feet pushed knees and ankles out of range; over the middle of the soles they came back |
| order of the body | hips ≤ trunk ≤ arm ≤ hand | the retargeted trunk peaked before the hips; a laid hand path can also run ahead of them. Read it before polishing |
| joint speed | no jump over ~24° a frame at 48 fps, about 1150°/s (check this) | a knee snapped 32° in one frame |
| push on the body | centre's level acceleration ≤ ~0.7 g for a heavy body, more only at an impact (check this) | |
| ranges | the target body's own, with margin | a wrist or forearm at its limit flips the hand at the next key |
| twist | the forearm's total turn, not only each frame's step | a fist following a rope wound twice round the forearm, and the per-joint check passed |
| contact | palm to object ≤ 3 cm (check this) | |
| penetration | ≤ 1 cm on the body, ≤ 2 cm arm to headgear, ≤ 3 cm inside the holding hand (check this) | the solver's rods are not the skin: measure on the skin after every make |
| seams | place **and** speed at each join; both ends against the still pose | |
| deformation | `character-animation` §11, check 6 | |

Scripts: `../character-animation/scripts/foot_slip.py` and `../character-animation/scripts/edge_strain.py`. They are
untested (see the bundle README), so try them on a known clip first.

## 8. Look, then look again

Numbers never replace looking. A clip that passes can still be wrong, and a sheet of a few stills hides faults: an
object passing through the body was missed on a sheet and seen at once in motion.

1. **The take and the character side by side**, at the same moment of the action, right after retargeting. Is the
   weight still there?
2. **Stills from three cameras near the body** (front quarter, side, behind) over the whole clip, a few a second.
3. **Frame by frame through the risky stretches**: the hit, each join, every crossing of arm, prop and body. At least
   every 0.05 s.
4. **The film**, at real speed and slowed, from the start. Stills cannot show rhythm, a hop or a dead stop: do not
   call a clip finished on stills alone.
5. **The game's own camera decides.** A fault seen only from near is noted; one seen in the game is mended. A body that
   reads well near can hide its face or lose its prop from the game's height.

Name what is wrong by moment and body part, mend the first cause, and look again at the whole clip: a mend in one
place moves another.

## Open

- Text and key poses together, and the generators' own foot clean-up, have not been compared with the raw output.
- Takes on a non-human skeleton, and on more than one biped rig.
- The whole way through an engine's retargeter instead of an own solver.
- The thresholds marked "check this" on other bodies and sizes.
