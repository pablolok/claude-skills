# Retargeting a take to a rig of other proportions

Copying joint angles works only between bodies of like proportions. On longer arms, shorter legs or a wide trunk the
same angles put the feet through the floor and the hands in the chest. Carry over what the motion **means**, and solve
the joints again on the target. An engine's or a DCC's retargeter does a part of this; it was not tried here, so check
its result against the same list.

"(check this)" marks a number from one rig.

## The order

1. **Same space.** Rotate the source (never flip an axis) to the target's up and facing; metres; the actor on the
   floor, starting at the origin. Take the floor from the low end of the balls' heights (about the 5th percentile), not
   from the lowest frame.
2. **Same rest.** Read the source's rotations as turns off its rest pose, in global space. Bring the target to the same
   pose (arms out, palms down, feet forward) and note each bone's own rest there: a turn off one rest applied to
   another adds the difference to every frame. Test it with the source in its rest pose: the target must stand in its
   own.
3. **Smooth the tremor**, rotations as rotations. A window of about 0.05 s took the generator's shiver off (check this).
4. **Contacts.** Mark each ball of the foot as standing from its height and speed, with a looser threshold to leave
   than to arrive: arrive under 3 cm and 0.35 m/s, leave over 4 cm or 0.6 m/s, nothing shorter than 0.12 s (check
   this; on the source at a person's size). Correct by eye: a pivoting foot stands too.
5. **Time.** Stretch it to the target's size (below), then sample it at the clip's frame rate.
6. **Trunk.** Pelvis, spine and head take the source's turns, each inside the target's ranges. What a stiff spine
   cannot bend, the pelvis takes, within a limit.
7. **Hips.** Scale heights and floor distances by the ratio of leg lengths, then move the hips until the target's
   **own** centre of mass falls where the actor's did relative to the feet. Masses differ, so the same hip place is not
   the same balance.
8. **Feet.** Pin the ball through each stance, with one heading unless the foot truly pivots. When the leg does not
   reach: heel up first, then tiptoe, then lower the hips. Never let the foot slide to save the knee.
9. **Arms.** Carry the direction from shoulder to wrist, the share of the arm's full length, and where the elbow
   points. When both hands hold one thing, solve the thing first and the hands on it.
10. **Room.** Push wrists and elbows out of trunk, legs and headgear, smoothed over time, and solve again.
11. **Hands and fingers.** Key the hand and the grip by hand (`../../character-animation/references/rig.md`, "The hand
    that holds"); the takes gave nothing usable below the wrist.
12. **Twist.** Spread the forearm's and upper arm's turn over the twist bones in the bake, and keep a running total of
    the turn so that it cannot wind up.
13. **Bake to plain bones**, put the travel where the game reads it, and run the checks.

Then export as `../../character-animation/references/engine-notes.md` says.

## Time for another size

A body `s` times as long falls in `sqrt(s)` times the time (`../../character-animation/references/natural-motion.md`,
item 1). An even stretch by that is a first guess, but a fall and an effort do not scale alike. Relative to it
(check this):
- a foot falling to the floor keeps nearer to the fall's own time: about 0.87;
- the landing after it takes longer: about 1.1;
- each change from one way to the other takes longer: about 1.2.

Example: a character 2.3 times a man's height. `sqrt(2.3)` is about 1.5, so falls take 1.3 times the actor's time,
landings 1.65 and turnarounds 1.8.

Then cap the push: smooth the centre of mass's path only as much as needed for no pull on it to be harder than the body
could give. The take's own pulls belong to a light body.

## What broke, and what to do

"Mended" was done and seen to work on one rig. "Try" is a proposal: the fault was seen, its cause only supposed.

| seen | what to do |
|---|---|
| pivot foot skates: 16 cm on a full turn that no take contained, added on one planted ball | partly mended: author the turn as pushes, pivots and steps, the foot turning about its ball on every frame. About 3 cm was left, so plan the steps early |
| knee snaps straight in one frame | try: raise the heel or lower the hips before the leg is at full length |
| the trunk leads the hips | try: shift the trunk's time against the hips on purpose, and read the peaks again |
| hips a hand's breadth off the still pose at the start | mended: start from the still pose and lead into the take over several frames |
| the clip ends half a metre from its start | mended: bring the last step home inside the clip. Or move the travel to the root |
| elbow flips when the hand goes from low to overhead | mended: give the elbow a path of its own, under the arm |
| the hand snaps over in one frame, the wrist at its limit | mended: keep the thumb on one side of the forearm's line in every key |
| forearm through trunk or headgear | mended: step 10; at the worst frames widen the elbow or move the head by hand |
| the body does not answer the load | mended: key the counter-lean from the object's direction. A simulated pull fed straight into the body threw it about |
