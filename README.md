# Momo’s Nook

**▶ [Live demo: play with Momo](https://malcolm-simkk.github.io/momo-companion/)**

Momo is a little 3D cat with round glasses and a plum scarf. He lives in a cozy room and you can play with him like a Talking Tom-style pet:

- **Talk**: turn on the mic and speak. Momo listens, then repeats you back in a squeaky voice while his mouth moves.
- **Stroke** his head to make him purr. **Poke** his head, belly, ears, paw (high five) or tail.
- **Feed** him salmon, milk, a cookie or a chili. **Play** yarn. Turn the **Lights** off for a nap.
- He blinks, breathes, twitches his ears, swishes his tail, follows your cursor, yawns, grooms, and dozes off if you ignore him.
- His Tummy, Joy and Energy needs and your friendship level are saved in the browser.

Plain HTML, CSS, JS and WebGL, with no build step and no libraries. Open `index.html` directly, or serve the folder.
Your voice stays on your device: recordings are played back once and then discarded.

`source/build_model.py` rebuilds `momo.glb` and `model-data.js` from the expression art.
